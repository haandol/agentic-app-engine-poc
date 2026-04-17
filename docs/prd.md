# Agentic App Engine PoC 구현 계획

> 후자(에이전트는 코드 생성만, 런타임은 생성된 코드 실행) 방식으로 로컬에서 실행 가능한 최소 PoC를 만든다.

## 1. 목표와 범위

### 목표
- **자연어 한 줄로 API 엔드포인트를 생성/수정/제거할 수 있는 로컬 앱 엔진**을 동작시킨다.
- "게이트 컨트롤러 + 헤드리스 Claude Code + 동적 핸들러 실행기" 조합이 실제로 돌아가는지 검증한다.
- 하네스(린터 + 테스트 + git 커밋)가 생성 파이프라인 안에서 자가 복구 루프로 작동하는 것을 확인한다.

### 비목표 (PoC에서는 하지 않는다)
- 멀티 테넌시, 인증/인가, 레이트 리밋
- 수평 확장, 컨테이너 오케스트레이션
- 프로덕션 트래픽 처리 성능 최적화
- 상태 데이터베이스 (파일 시스템 + git만 사용)

### 성공 기준
- `curl -X POST /admin/generate -d '{"spec": "GET /hello 은 {\"msg\":\"hi\"} 반환"}'` 호출 후
- 같은 프로세스에서 `curl /api/hello` 가 `{"msg":"hi"}` 를 반환한다.
- 동일 방식으로 "수정"이 되고, git log에 변경 이력이 남는다.

## 2. 기술 스택

- **언어/프레임워크**: Node.js 24+ / TypeScript + Express
- **에이전트**: Claude Code CLI (`claude -p "..." --output-format json`)
- **핸들러 저장소**: 프로젝트 내 `workspace/` 서브 디렉토리 (별도 git repo)
- **동적 로딩**: ESM dynamic `import()` + mtime 기반 hot-reload
- **하네스**: `eslint` (린트), `vitest` (테스트), `git` (상태 버전관리)
- **코드 품질**: ESLint + Prettier + husky + lint-staged (pre-commit hook)

## 3. 아키텍처

```
┌──────────────────────────────────────────────────────────────┐
│                   Express (게이트 컨트롤러)                    │
│                                                              │
│   /admin/generate ──► AgentRunner ──► workspace/handlers/*.mjs
│   /admin/rollback ──► GitOps                                 │
│   /admin/routes   ──► WorkspaceIndex                         │
│                                                              │
│   /api/{route}    ──► HandlerLoader ──► dynamic import & 실행│
└──────────────────────────────────────────────────────────────┘
                             │
                             ▼
                  ┌────────────────────┐
                  │  workspace/  (git) │
                  │  ├─ handlers/      │
                  │  │   ├─ hello.mjs  │
                  │  │   └─ ...        │
                  │  ├─ tests/         │
                  │  └─ routes.json    │
                  └────────────────────┘
```

## 4. 디렉토리 구조

```
agentic-app-engine-poc/
├── src/
│   ├── main.ts              # Express 엔트리
│   ├── gate.ts              # 관리 API (/admin/*)
│   ├── runtime.ts           # 런타임 API (/api/*)
│   ├── agent-runner.ts      # Claude CLI 래퍼
│   ├── handler-loader.ts    # dynamic import 동적 로딩
│   ├── workspace.ts         # workspace 조작 (git, 파일)
│   └── harness/
│       ├── lint.ts          # eslint 실행
│       └── test.ts          # vitest 실행
├── workspace/               # (별도 git repo로 초기화)
│   ├── handlers/
│   ├── tests/
│   ├── routes.json          # route -> handler 매핑
│   └── CLAUDE.md            # 에이전트에게 주는 컨벤션
├── prompts/
│   └── generator.md         # /admin/generate 에서 쓸 시스템 프롬프트
├── tests/
│   └── e2e.test.ts
├── package.json
├── tsconfig.json
├── eslint.config.mjs
├── vitest.config.ts
├── Dockerfile
├── docker-compose.yml
└── README.md
```

## 5. 핵심 컴포넌트

### 5.1 AgentRunner (`src/agent-runner.ts`)

Claude Code CLI를 `child_process.execFile`로 호출하는 얇은 래퍼.

```typescript
async function runAgent(spec: string, workspaceDir: string, promptFile?: string): Promise<AgentResult>
```

- **입력**: 사용자가 준 자연어 spec
- **프롬프트**: `prompts/generator.md` + spec + 현재 `routes.json` 내용
- **출력 포맷**: JSON (성공/실패/수정된 파일 목록)
- **타임아웃**: 180초 (PoC 기준)
- **권한 모드**: `acceptEdits` (workspace 하위만 수정 가능하도록 `--add-dir` 제한)

### 5.2 하네스 루프 (`src/harness/`)

에이전트 실행 직후 자동 검증. 실패 시 피드백을 담아 최대 N회 재시도.

```
generate spec
  └─► AgentRunner (1차)
       ├─► eslint handlers/ ─ 실패 ─► AgentRunner (재시도, 린트 오류 전달)
       └─► vitest tests/     ─ 실패 ─► AgentRunner (재시도, 테스트 오류 전달)
  └─► git commit  (성공 시)
```

- 재시도 횟수: 3회
- 실패 시 `git reset --hard HEAD` 로 이전 상태 복구
- 성공 시 커밋 메시지 = `feat(gen): <spec 요약>`

### 5.3 HandlerLoader (`src/handler-loader.ts`)

`workspace/routes.json` 을 읽어 런타임에 dynamic import.

```json
{
  "GET /hello": {
    "module": "handlers/hello.mjs",
    "function": "handle"
  }
}
```

- 핸들러 파일이 수정되면 query string cache-bust로 재로딩
- 모든 핸들러는 동일 시그니처: `export function handle(request) { ... }`
- 파일 변경 감지는 매 요청마다 mtime 체크 (PoC 기준)

### 5.4 workspace/CLAUDE.md (에이전트 컨벤션)

에이전트에게 주는 고정 규약. 여기가 **하네스의 컨텍스트 부분**이다.

```markdown
# 워크스페이스 규칙

1. 모든 핸들러는 `handlers/<name>.mjs` 에 `export function handle(request)` 시그니처로 작성한다.
2. 핸들러 추가/수정 시 반드시 `routes.json` 의 매핑을 갱신한다.
3. 핸들러당 최소 1개의 vitest 테스트를 `tests/test_<name>.test.mjs` 로 작성한다.
4. 외부 네트워크 호출, 파일 I/O, 환경변수 접근 금지.
5. `eslint` 와 `vitest` 가 모두 통과해야 한다.
```

## 6. API 설계

### 관리 API

| Method | Path | 설명 |
| --- | --- | --- |
| POST | `/admin/generate` | `{spec: string}` 받아 에이전트 실행 후 결과 반환 |
| GET | `/admin/routes` | 현재 등록된 라우트 목록 (`routes.json` 내용) |
| POST | `/admin/rollback` | `{commit: string?}` 직전 커밋(또는 지정 커밋)으로 되돌리기 |
| GET | `/admin/history` | `git log` 출력 |

### 런타임 API

| Method | Path | 설명 |
| --- | --- | --- |
| ANY | `/api/{path:path}` | `routes.json` 을 조회해 핸들러로 디스패치 |

## 7. 검증 시나리오 (E2E)

```bash
# 1. 새 엔드포인트 생성
curl -X POST localhost:8000/admin/generate \
  -H "Content-Type: application/json" \
  -d '{"spec":"GET /greet?name=X 는 {\"msg\":\"Hello, X\"} 를 반환. name이 없으면 World를 기본값으로 사용"}'

# 2. 바로 호출
curl localhost:8000/api/greet?name=World
# → {"msg":"Hello, World"}

# 3. 수정
curl -X POST localhost:8000/admin/generate \
  -H "Content-Type: application/json" \
  -d '{"spec":"/greet 응답을 \"안녕, {name}\" 형식 한글로 바꿔줘"}'

curl localhost:8000/api/greet?name=World
# → {"msg":"안녕, World"}

# 4. 히스토리 확인
curl localhost:8000/admin/history

# 5. 롤백
curl -X POST localhost:8000/admin/rollback \
  -H "Content-Type: application/json" -d '{}'

curl localhost:8000/api/greet?name=World
# → {"msg":"Hello, World"}
```

## 8. 보안/한계 (PoC 범위에서 인정하고 넘어감)

- **샌드박싱 부재**: 에이전트가 만든 코드가 프로세스 내에서 그대로 실행된다. 로컬 실험 전용.
- **인증 없음**: `/admin/*` 이 누구에게나 열려있다. 실제 실험 시 localhost-only 바인딩.
- **상태 동시성**: 생성 도중 다른 요청이 오면 일관성 깨질 수 있음 — 관리 API에 boolean flag 하나만 둔다.
- **Claude CLI 비용**: 재시도 루프에서 토큰이 빠르게 소진될 수 있으므로 재시도 횟수 상한 엄격히 유지.

## 9. 이후 실험 거리

PoC 이후 탐색하면 재미있을 것들:

- 같은 구조에서 특정 라우트만 **"에이전트가 런타임에 해석"** 모드로 바꿔보기 (전자 방식 하이브리드)
- `/admin/generate` 앞에 **거버넌스 레이어** (승인 워크플로우) 얹어보기
- workspace를 Lambda 레이어로 패키징해서 **서버리스 배포본** 실험
- 게이트 컨트롤러를 MCP 서버로 노출해서 외부 에이전트가 직접 호출하게 하기
