import json
import subprocess
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class AgentResult:
    success: bool
    message: str
    files_changed: list[str] = field(default_factory=list)
    raw_output: str = ""


SYSTEM_PROMPT_TEMPLATE = """You are a code generator for a dynamic API engine.
You work inside the `workspace/` directory which is a git repository.

Current routes.json:
```json
{routes_json}
```

{spec}

Follow the rules in CLAUDE.md strictly.
After making changes, ensure:
- Handler file exists in handlers/<name>.py with a `handle(request: dict) -> dict` function
- routes.json is updated with the correct mapping
- Test file exists in tests/test_<name>.py
- All code passes ruff check and pytest
"""


def run_agent(spec: str, workspace_dir: Path, prompt_file: Path | None = None) -> AgentResult:
    routes_json = (workspace_dir / "routes.json").read_text()

    if prompt_file and prompt_file.exists():
        prompt = prompt_file.read_text().replace("{routes_json}", routes_json).replace("{spec}", spec)
    else:
        prompt = SYSTEM_PROMPT_TEMPLATE.replace("{routes_json}", routes_json).replace("{spec}", spec)

    cmd = [
        "claude",
        "-p", prompt,
        "--output-format", "json",
        "--add-dir", str(workspace_dir),
        "--permission-mode", "acceptEdits",
    ]

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=180,
            cwd=workspace_dir,
        )
    except subprocess.TimeoutExpired:
        return AgentResult(success=False, message="Agent timed out after 180 seconds")
    except FileNotFoundError:
        return AgentResult(
            success=False,
            message="Claude CLI not found. Install with: npm install -g @anthropic-ai/claude-code",
        )

    if result.returncode != 0:
        return AgentResult(
            success=False,
            message=f"Agent exited with code {result.returncode}",
            raw_output=result.stderr or result.stdout,
        )

    raw = result.stdout
    try:
        data = json.loads(raw)
        text = data.get("result", raw) if isinstance(data, dict) else raw
    except json.JSONDecodeError:
        text = raw

    changed = _detect_changed_files(workspace_dir)

    return AgentResult(
        success=True,
        message=text[:500],
        files_changed=changed,
        raw_output=raw,
    )


def run_agent_with_feedback(spec: str, workspace_dir: Path, feedback: str) -> AgentResult:
    augmented_spec = f"{spec}\n\n--- PREVIOUS ATTEMPT FAILED ---\nFix the following errors:\n{feedback}"
    return run_agent(augmented_spec, workspace_dir)


def _detect_changed_files(workspace_dir: Path) -> list[str]:
    try:
        result = subprocess.run(
            ["git", "diff", "--name-only", "HEAD"],
            cwd=workspace_dir,
            capture_output=True,
            text=True,
        )
        if result.stdout.strip():
            return result.stdout.strip().splitlines()

        result = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=workspace_dir,
            capture_output=True,
            text=True,
        )
        return [line[3:] for line in result.stdout.strip().splitlines() if line.strip()]
    except Exception:
        return []
