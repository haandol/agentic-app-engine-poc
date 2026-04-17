import asyncio
import threading
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.agent_runner import run_agent, run_agent_with_feedback
from app.harness.lint import run_lint
from app.harness.test import run_tests

router = APIRouter(prefix="/admin", tags=["admin"])

_generation_lock = threading.Lock()

MAX_RETRIES = 3
PROMPTS_DIR = Path("prompts")
GENERATOR_PROMPT = PROMPTS_DIR / "generator.md"


class GenerateRequest(BaseModel):
    spec: str


class GenerateResponse(BaseModel):
    success: bool
    message: str
    files_changed: list[str]
    retries: int


class RollbackRequest(BaseModel):
    commit: str | None = None


@router.post("/generate", response_model=GenerateResponse)
async def generate(req: GenerateRequest, request: Request):
    ws = request.app.state.workspace

    if not _generation_lock.acquire(blocking=False):
        raise HTTPException(status_code=409, detail="Another generation is in progress")

    try:
        result = await asyncio.to_thread(_run_generation_pipeline, req.spec, ws)
        return result
    finally:
        _generation_lock.release()


def _run_generation_pipeline(spec: str, ws) -> GenerateResponse:
    retries = 0
    feedback = ""

    for attempt in range(MAX_RETRIES + 1):
        agent_result = (
            run_agent(spec, ws.workspace_dir, GENERATOR_PROMPT)
            if attempt == 0
            else run_agent_with_feedback(spec, ws.workspace_dir, feedback)
        )

        if not agent_result.success:
            if attempt < MAX_RETRIES:
                feedback = agent_result.message
                retries += 1
                continue
            ws.reset_to_head()
            return GenerateResponse(
                success=False,
                message=f"Agent failed after {retries} retries: {agent_result.message}",
                files_changed=[],
                retries=retries,
            )

        lint_result = run_lint(ws.workspace_dir)
        if not lint_result.success:
            if attempt < MAX_RETRIES:
                feedback = f"Lint errors:\n{lint_result.output}"
                retries += 1
                continue
            ws.reset_to_head()
            return GenerateResponse(
                success=False,
                message=f"Lint failed after {retries} retries:\n{lint_result.output}",
                files_changed=[],
                retries=retries,
            )

        test_result = run_tests(ws.workspace_dir)
        if not test_result.success:
            if attempt < MAX_RETRIES:
                feedback = f"Test errors:\n{test_result.output}"
                retries += 1
                continue
            ws.reset_to_head()
            return GenerateResponse(
                success=False,
                message=f"Tests failed after {retries} retries:\n{test_result.output}",
                files_changed=[],
                retries=retries,
            )

        summary = spec[:80]
        ws.commit(f"feat(gen): {summary}")

        return GenerateResponse(
            success=True,
            message=f"Successfully generated: {summary}",
            files_changed=agent_result.files_changed,
            retries=retries,
        )

    ws.reset_to_head()
    return GenerateResponse(
        success=False,
        message="Generation failed",
        files_changed=[],
        retries=retries,
    )


@router.get("/routes")
async def list_routes(request: Request):
    ws = request.app.state.workspace
    return ws.load_routes()


@router.post("/rollback")
async def rollback(req: RollbackRequest, request: Request):
    ws = request.app.state.workspace
    try:
        ws.rollback(req.commit)
        return {"success": True, "message": "Rolled back successfully"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/history")
async def history(request: Request):
    ws = request.app.state.workspace
    return {"history": ws.history()}
