from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.gate import router as admin_router
from app.runtime import router as api_router
from app.workspace import WorkspaceManager


@asynccontextmanager
async def lifespan(app: FastAPI):
    ws = WorkspaceManager()
    ws.init()
    app.state.workspace = ws
    yield


app = FastAPI(title="Agentic App Engine PoC", lifespan=lifespan)
app.include_router(admin_router)
app.include_router(api_router)
