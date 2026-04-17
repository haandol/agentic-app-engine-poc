import subprocess
from dataclasses import dataclass
from pathlib import Path


@dataclass
class TestResult:
    success: bool
    output: str


def run_tests(workspace_dir: Path) -> TestResult:
    tests_dir = workspace_dir / "tests"
    test_files = [f for f in tests_dir.glob("test_*.py") if f.name != "__init__.py"]
    if not test_files:
        return TestResult(success=True, output="No test files found")

    try:
        result = subprocess.run(
            ["python", "-m", "pytest", "tests/", "-v", "--tb=short"],
            cwd=workspace_dir,
            capture_output=True,
            text=True,
            timeout=60,
        )
        return TestResult(
            success=result.returncode == 0,
            output=result.stdout + result.stderr,
        )
    except subprocess.TimeoutExpired:
        return TestResult(success=False, output="Tests timed out")
