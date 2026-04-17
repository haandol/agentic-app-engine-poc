import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const WORKSPACE_DIR = path.resolve('workspace')
export const ROUTES_FILE = path.join(WORKSPACE_DIR, 'routes.json')
export const HANDLERS_DIR = path.join(WORKSPACE_DIR, 'handlers')
export const TESTS_DIR = path.join(WORKSPACE_DIR, 'tests')

const CLAUDE_MD = `# Workspace Conventions

1. Handlers live in \`handlers/<name>.mjs\` and export \`function handle(request: HandlerRequest): object\`
2. Update \`routes.json\` whenever you add, modify, or remove a route
3. Write at least one vitest test per handler in \`tests/test_<name>.test.mjs\`
4. Handlers must NOT access the network, filesystem, or environment variables
5. All code must pass \`eslint\` and \`vitest\`
6. routes.json format: \`{"METHOD /path": {"module": "handlers/<name>.mjs", "function": "handle"}}\`
7. The request object has keys: \`query_params\`, \`path_params\`, \`body\`, \`method\`, \`path\`
`

const VITEST_CONFIG = `import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.mjs'],
  },
})
`

export class WorkspaceManager {
  readonly workspaceDir: string
  readonly routesFile: string
  readonly handlersDir: string
  readonly testsDir: string

  constructor(workspaceDir = WORKSPACE_DIR) {
    this.workspaceDir = workspaceDir
    this.routesFile = path.join(workspaceDir, 'routes.json')
    this.handlersDir = path.join(workspaceDir, 'handlers')
    this.testsDir = path.join(workspaceDir, 'tests')
  }

  init(): void {
    fs.mkdirSync(this.handlersDir, { recursive: true })
    fs.mkdirSync(this.testsDir, { recursive: true })

    if (!fs.existsSync(this.routesFile)) {
      fs.writeFileSync(this.routesFile, '{}\n')
    }

    if (!fs.existsSync(path.join(this.workspaceDir, '.git'))) {
      this.git('init')
      fs.writeFileSync(path.join(this.workspaceDir, 'CLAUDE.md'), CLAUDE_MD)
      fs.writeFileSync(path.join(this.workspaceDir, 'vitest.config.mjs'), VITEST_CONFIG)
      this.git('add', '.')
      this.git('commit', '-m', 'init: workspace')
    }
  }

  loadRoutes(): Record<string, { module: string; function: string }> {
    if (!fs.existsSync(this.routesFile)) return {}
    return JSON.parse(fs.readFileSync(this.routesFile, 'utf-8'))
  }

  commit(message: string): void {
    this.git('add', '.')
    const status = this.git('status', '--porcelain')
    if (status.trim()) {
      this.git('commit', '-m', message)
    }
  }

  rollback(commit?: string): void {
    this.git('reset', '--hard', commit ?? 'HEAD~1')
  }

  history(n = 20): string {
    return this.git('log', `-${n}`, '--oneline')
  }

  resetToHead(): void {
    this.git('reset', '--hard', 'HEAD')
    this.git('clean', '-fd')
  }

  private git(...args: string[]): string {
    const result = execFileSync('git', args, {
      cwd: this.workspaceDir,
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    return result
  }
}
