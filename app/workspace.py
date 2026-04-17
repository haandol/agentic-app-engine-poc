import json
import subprocess
from pathlib import Path

WORKSPACE_DIR = Path("workspace")
ROUTES_FILE = WORKSPACE_DIR / "routes.json"
HANDLERS_DIR = WORKSPACE_DIR / "handlers"
TESTS_DIR = WORKSPACE_DIR / "tests"


class WorkspaceManager:
    def __init__(self, workspace_dir: Path = WORKSPACE_DIR):
        self.workspace_dir = workspace_dir
        self.routes_file = workspace_dir / "routes.json"
        self.handlers_dir = workspace_dir / "handlers"
        self.tests_dir = workspace_dir / "tests"

    def init(self):
        self.handlers_dir.mkdir(parents=True, exist_ok=True)
        self.tests_dir.mkdir(parents=True, exist_ok=True)
        (self.handlers_dir / "__init__.py").touch()
        (self.tests_dir / "__init__.py").touch()

        if not self.routes_file.exists():
            self.routes_file.write_text("{}\n")

        if not (self.workspace_dir / ".git").exists():
            self._git("init")
            self._write_claude_md()
            self._write_conftest()
            self._git("add", ".")
            self._git("commit", "-m", "init: workspace")

    def _write_claude_md(self):
        claude_md = self.workspace_dir / "CLAUDE.md"
        claude_md.write_text(
            "# 워크스페이스 규칙\n\n"
            "1. 모든 핸들러는 `handlers/<name>.py` 에 `handle(request: dict) -> dict` 시그니처로 작성한다.\n"
            "2. 핸들러 추가/수정 시 반드시 `routes.json` 의 매핑을 갱신한다.\n"
            "3. 핸들러당 최소 1개의 pytest 테스트를 `tests/test_<name>.py` 로 작성한다.\n"
            "4. 외부 네트워크 호출, 파일 I/O, 환경변수 접근 금지.\n"
            "5. `ruff check` 와 `pytest` 가 모두 통과해야 한다.\n"
            "6. routes.json 형식: `{\"METHOD /path\": {\"module\": \"handlers.<name>\", \"function\": \"handle\"}}`\n"
            "7. handle 함수의 request dict에는 query_params, path_params, body, method, path 키가 있다.\n"
        )

    def _write_conftest(self):
        conftest = self.tests_dir / "conftest.py"
        conftest.write_text(
            "import sys\n"
            "from pathlib import Path\n\n"
            "sys.path.insert(0, str(Path(__file__).resolve().parent.parent))\n"
        )

    def load_routes(self) -> dict:
        if not self.routes_file.exists():
            return {}
        return json.loads(self.routes_file.read_text())

    def _git(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            ["git", *args],
            cwd=self.workspace_dir,
            capture_output=True,
            text=True,
            check=True,
        )

    def commit(self, message: str):
        self._git("add", ".")
        result = self._git("status", "--porcelain")
        if result.stdout.strip():
            self._git("commit", "-m", message)

    def rollback(self, commit: str | None = None):
        target = commit or "HEAD~1"
        self._git("reset", "--hard", target)

    def history(self, n: int = 20) -> str:
        result = self._git("log", f"-{n}", "--oneline")
        return result.stdout

    def reset_to_head(self):
        self._git("reset", "--hard", "HEAD")
        self._git("clean", "-fd")
