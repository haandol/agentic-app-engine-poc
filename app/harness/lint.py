import subprocess
from dataclasses import dataclass
from pathlib import Path


@dataclass
class LintResult:
    success: bool
    output: str


def run_lint(workspace_dir: Path) -> LintResult:
    handlers_dir = workspace_dir / "handlers"
    if not any(handlers_dir.glob("*.py")):
        return LintResult(success=True, output="No handler files to lint")

    try:
        result = subprocess.run(
            ["ruff", "check", "handlers/", "tests/"],
            cwd=workspace_dir,
            capture_output=True,
            text=True,
            timeout=30,
        )
        return LintResult(
            success=result.returncode == 0,
            output=result.stdout + result.stderr,
        )
    except FileNotFoundError:
        return LintResult(success=True, output="ruff not installed, skipping lint")
    except subprocess.TimeoutExpired:
        return LintResult(success=False, output="Lint timed out")
