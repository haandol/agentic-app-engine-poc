# Agentic App Engine PoC Guide

자연어 한 줄로 API 엔드포인트를 생성/수정/제거하는 로컬 앱 엔진 PoC. 게이트 컨트롤러 + 헤드리스 Claude Code + 동적 핸들러 실행기 조합.

## Quick Start

```bash
pnpm install                               # Install dependencies
pnpm dev                                   # Start dev server (localhost:8000, auto-reload)
pnpm start                                 # Start server
pnpm test                                  # Run all tests
pnpm lint                                  # Lint source code
bash demo.sh                               # Run full demo (server must be running)
```

## Repository Structure

| Directory | Description | Tech |
|-----------|-------------|------|
| `src/` | 앱 엔진 본체 (Express 서버) | Node.js 24+, TypeScript, Express |
| `src/harness/` | 생성 파이프라인 검증 (lint + test) | eslint, vitest |
| `workspace/` | 에이전트가 생성한 코드 (별도 git repo, `.gitignore`에 포함) | ESM JavaScript (.mjs) |
| `prompts/` | 에이전트 시스템 프롬프트 템플릿 | Markdown |
| `tests/` | E2E 테스트 | vitest, supertest |

## Architecture

두 개의 분리된 plane으로 구성된다:

- **Admin plane** (`/admin/*`): 에이전트를 통한 코드 생성 및 workspace 관리
- **Runtime plane** (`/api/*`): 생성된 핸들러를 동적으로 import하여 실행

### Generation Pipeline (Admin Plane)

```
POST /admin/generate {spec}
  → gate.ts: runGenerationPipeline()
    → agent-runner.ts: Claude Code CLI 서브프로세스 호출
    → harness/lint.ts: eslint check
    → harness/test.ts: vitest
    → 실패 시 에이전트에 피드백 포함하여 재시도 (최대 3회)
    → 모든 검증 통과 시 git commit, 전부 실패 시 git reset --hard HEAD
```

### Runtime Dispatch (Runtime Plane)

```
ANY /api/{path}
  → runtime.ts: routes.json에서 route 매칭
  → handler-loader.ts: dynamic import() (mtime 기반 hot-reload)
  → workspace/handlers/<name>.mjs의 handle() 호출
```

### 프로젝트 repo vs workspace repo

- **프로젝트 루트**: 앱 엔진 자체 코드 (`src/`, `tests/`, `prompts/`)
- **`workspace/`**: 에이전트가 생성한 코드가 사는 **별도 git repository**
  - `handlers/<name>.mjs`: `export function handle(request) { ... }` 시그니처
  - `tests/test_<name>.test.mjs`: 핸들러별 테스트
  - `routes.json`: `{"METHOD /path": {"module": "handlers/<name>.mjs", "function": "handle"}}` 매핑
  - `CLAUDE.md`: 에이전트에게 주는 워크스페이스 컨벤션 (서버 시작 시 자동 생성)

### Agent 호출 방식

`agent-runner.ts`는 Claude Code CLI를 `child_process.execFile`로 호출한다:
```
claude -p "<prompt>" --output-format json --add-dir workspace/ --permission-mode acceptEdits
```
프롬프트 템플릿은 `prompts/generator.md`에 정의되며, `{routes_json}`과 `{spec}` placeholder를 런타임에 치환한다.

### 동시성 제어

`gate.ts`의 `/admin/generate`는 boolean flag로 동시 생성을 차단한다. 생성 중 다른 요청은 HTTP 409.

## Agent Work Protocol

### Development Cycle

```
1. Understand task → 2. Implement → 3. Lint/test verification → 4. Debug if needed → 5. Commit
```

- **New feature**: `docs/prd.md`에서 관련 설계를 먼저 확인한 후 구현 시작
- **Bug fix**: 관련 테스트 먼저 확인하고 수정
- **Before commit**: 반드시 `pnpm lint` 및 `pnpm test` 통과 확인
- **Rollback**: 빌드/테스트 실패 시 `git stash` 또는 `git checkout -- <file>`로 복원. `git reset --hard`나 force push는 유저 확인 없이 절대 사용하지 않음

### Principles

- 한 번에 하나의 기능/버그에 집중
- 변경사항은 atomic commit으로 분리
- 세션 종료 시 코드는 빌드 가능하고 lint를 통과해야 함
- Prefer early return: 에러/엣지케이스를 먼저 처리하고 메인 로직은 최소 들여쓰기 깊이로

## Testing

E2E 테스트(`tests/e2e.test.ts`)는 `workspace/`를 매 테스트마다 삭제/재생성한다. Claude CLI 호출 없이 핸들러를 직접 생성하여 런타임 디스패치를 검증한다.

## Configuration

- Node.js 24+, TypeScript 5.7+
- ESLint (typescript-eslint)
- 의존성 관리: pnpm (lockfile: `pnpm-lock.yaml`)
- 런타임 의존성: Express
- 개발 의존성: vitest, supertest, tsx, eslint, typescript

## Reference Documents

| Document | Description |
|----------|-------------|
| [docs/prd.md](./docs/prd.md) | PoC 구현 계획, 아키텍처 설계, 검증 시나리오 |
| [prompts/generator.md](./prompts/generator.md) | 에이전트 시스템 프롬프트 템플릿 |
| [workspace/CLAUDE.md](./workspace/CLAUDE.md) | 에이전트에게 주는 워크스페이스 컨벤션 (런타임 자동 생성) |
