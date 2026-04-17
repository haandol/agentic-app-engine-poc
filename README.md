# Agentic App Engine PoC

자연어 한 줄로 API 엔드포인트를 생성/수정/제거할 수 있는 로컬 앱 엔진 PoC.

**게이트 컨트롤러 + 헤드리스 Claude Code + 동적 핸들러 실행기** 조합으로, 에이전트가 코드를 생성하고 런타임이 생성된 코드를 실행하는 구조.

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                   FastAPI (게이트 컨트롤러)                   │
│                                                              │
│   /admin/generate ──► AgentRunner ──► workspace/handlers/*.py│
│   /admin/rollback ──► GitOps                                 │
│   /admin/routes   ──► WorkspaceIndex                         │
│                                                              │
│   /api/{route}    ──► HandlerLoader ──► 동적 import & 실행   │
└──────────────────────────────────────────────────────────────┘
                             │
                             ▼
                  ┌────────────────────┐
                  │  workspace/  (git) │
                  │  ├─ handlers/      │
                  │  ├─ tests/         │
                  │  └─ routes.json    │
                  └────────────────────┘
```

## Prerequisites

- Python 3.11+
- [uv](https://docs.astral.sh/uv/)
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) (`npm install -g @anthropic-ai/claude-code`)

## Setup

```bash
# Install dependencies
uv sync

# Run the server
uv run uvicorn app.main:app --reload

# Run tests
uv run pytest tests/ -v
```

## Usage

### Create an endpoint

```bash
curl -X POST localhost:8000/admin/generate \
  -H "Content-Type: application/json" \
  -d '{"spec":"GET /hello 는 {\"msg\":\"hi\"} 반환"}'
```

### Call the endpoint

```bash
curl localhost:8000/api/hello
# → {"msg":"hi"}
```

### Modify an endpoint

```bash
curl -X POST localhost:8000/admin/generate \
  -H "Content-Type: application/json" \
  -d '{"spec":"/hello 응답을 한글로 바꿔줘"}'
```

### Rollback

```bash
curl -X POST localhost:8000/admin/rollback \
  -H "Content-Type: application/json" \
  -d '{}'
```

### View routes and history

```bash
curl localhost:8000/admin/routes
curl localhost:8000/admin/history
```

## Run Demo

```bash
# Start server in one terminal
uv run uvicorn app.main:app --reload

# Run demo in another terminal
bash demo.sh
```

## Harness Pipeline

에이전트 실행 후 자동 검증 루프:

```
spec → AgentRunner → ruff check → pytest → git commit
                ↑                              │
                └──── 실패 시 피드백 재시도 ────┘
                        (최대 3회)
```

실패 시 `git reset --hard HEAD`로 이전 상태 복구.

## API Reference

| Method | Path | Description |
|--------|------|-------------|
| POST | `/admin/generate` | 자연어 spec으로 엔드포인트 생성/수정 |
| GET | `/admin/routes` | 현재 라우트 목록 |
| POST | `/admin/rollback` | 이전 커밋으로 롤백 |
| GET | `/admin/history` | git 히스토리 |
| ANY | `/api/{path}` | 동적 핸들러 디스패치 |
