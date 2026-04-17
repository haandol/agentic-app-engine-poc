# Agentic App Engine PoC

자연어 한 줄로 API 엔드포인트를 생성/수정/제거할 수 있는 로컬 앱 엔진 PoC. **게이트 컨트롤러 + 헤드리스 Claude Code + 동적 핸들러 실행기** 조합으로, 에이전트가 코드를 생성하고 런타임이 생성된 코드를 실행하는 구조.

## 📦 구성 요소

- **`src/`** – Express 기반 앱 엔진 본체. 관리 API(게이트 컨트롤러), 런타임 API(동적 디스패치), Claude Code CLI 래퍼, 하네스 파이프라인(lint + test) 포함. 주요 스택: Node.js 24+, TypeScript, Express.
- **`workspace/`** – 에이전트가 생성한 코드가 사는 별도 git repository. 핸들러(`.mjs`), 테스트, 라우트 매핑(`routes.json`)을 관리. `.gitignore`에 포함되어 프로젝트 repo와 분리.
- **`prompts/`** – 에이전트 시스템 프롬프트 템플릿.
- **`tests/`** – E2E 테스트. 주요 스택: vitest, supertest.

## ✨ 주요 기능

- 자연어 spec으로 API 엔드포인트 자동 생성 (`POST /admin/generate`)
- 하네스 파이프라인: eslint → vitest → git commit (실패 시 최대 3회 재시도 후 롤백)
- ESM dynamic `import()` 기반 핸들러 hot-reload (mtime 감지)
- Git 기반 버전 관리 및 롤백 (`POST /admin/rollback`)

## 🚀 빠른 시작

### Prerequisites

- Node.js 24+
- [pnpm](https://pnpm.io/)
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) (`npm install -g @anthropic-ai/claude-code`)

### Setup (로컬)

```bash
pnpm install

# 서버 시작 (개발 모드, 자동 재시작)
pnpm dev

# 테스트 실행
pnpm test

# 린트
pnpm lint

# 데모 실행 (서버가 실행 중이어야 함)
bash demo.sh
```

### Setup (Docker)

```bash
# .env 파일 생성 (Bedrock 인증)
cat <<'EOF' > .env
AWS_BEARER_TOKEN_BEDROCK=<your-bearer-token>
EOF

# 빌드 및 실행
docker compose up --build -d

# 데모 실행
bash demo.sh

# 로그 확인 / 종료
docker compose logs -f
docker compose down
```

`docker-compose.yml`의 환경 변수를 수정하여 다른 인증 방식(API Key 등)도 사용할 수 있습니다.

### Usage

```bash
# 1. 엔드포인트 생성
curl -X POST localhost:8000/admin/generate \
  -H "Content-Type: application/json" \
  -d '{"spec":"GET /greet?name=X 는 {\"msg\":\"Hello, X\"} 를 반환. name이 없으면 World를 기본값으로 사용"}'

# 2. 엔드포인트 호출
curl localhost:8000/api/greet?name=World
# → {"msg":"Hello, World"}

# 3. 엔드포인트 수정
curl -X POST localhost:8000/admin/generate \
  -H "Content-Type: application/json" \
  -d '{"spec":"/greet 응답을 \"안녕, {name}\" 형식 한글로 바꿔줘"}'

curl localhost:8000/api/greet?name=World
# → {"msg":"안녕, World"}

# 4. 라우트 목록 / 히스토리 확인
curl localhost:8000/admin/routes
curl localhost:8000/admin/history

# 5. 롤백
curl -X POST localhost:8000/admin/rollback -H "Content-Type: application/json" -d '{}'

curl localhost:8000/api/greet?name=World
# → {"msg":"Hello, World"}
```

## 📚 문서

- **에이전트 가이드**: [AGENTS.md](./AGENTS.md) – 아키텍처, 개발 명령어, 에이전트 작업 프로토콜
- **구현 계획**: [docs/prd.md](./docs/prd.md) – PoC 설계, 검증 시나리오, 이후 실험 거리

## 🧭 참고

- `workspace/`는 별도 git repo로 초기화되며, 서버 시작 시 자동 생성됨
- 에이전트 생성 코드의 컨벤션은 `workspace/CLAUDE.md`에 정의 (런타임 자동 생성)
- 보안/샌드박싱이 없는 로컬 실험 전용 PoC — 인증, 멀티테넌시, 수평 확장은 비목표
