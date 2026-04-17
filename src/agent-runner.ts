import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export interface AgentResult {
  success: boolean
  message: string
  filesChanged: string[]
  rawOutput: string
}

const SYSTEM_PROMPT_TEMPLATE = `You are a code generator for a dynamic API engine.
You work inside the \`workspace/\` directory which is a git repository.

Current routes.json:
\`\`\`json
{routes_json}
\`\`\`

{spec}

Follow the rules in CLAUDE.md strictly.
After making changes, ensure:
- Handler file exists in handlers/<name>.mjs with an exported \`function handle(request: object): object\`
- routes.json is updated with the correct mapping
- Test file exists in tests/test_<name>.test.mjs
- All code passes eslint and vitest
`

function detectChangedFiles(workspaceDir: string): string[] {
  try {
    const diff = execFileSync('git', ['diff', '--name-only', 'HEAD'], {
      cwd: workspaceDir,
      encoding: 'utf-8',
    }).trim()
    if (diff) return diff.split('\n')

    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd: workspaceDir,
      encoding: 'utf-8',
    }).trim()
    return status
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => l.slice(3))
  } catch {
    return []
  }
}

function runClaude(prompt: string, workspaceDir: string, timeoutMs: number): Promise<AgentResult> {
  return new Promise((resolve) => {
    const args = [
      '-p',
      prompt,
      '--output-format',
      'json',
      '--add-dir',
      workspaceDir,
      '--permission-mode',
      'acceptEdits',
    ]

    execFile(
      'claude',
      args,
      { cwd: workspaceDir, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          if ((error as any).code === 'ENOENT') {
            return resolve({
              success: false,
              message: 'Claude CLI not found. Install with: npm install -g @anthropic-ai/claude-code',
              filesChanged: [],
              rawOutput: '',
            })
          }
          if (error.killed) {
            return resolve({
              success: false,
              message: `Agent timed out after ${timeoutMs / 1000} seconds`,
              filesChanged: [],
              rawOutput: '',
            })
          }
          return resolve({
            success: false,
            message: `Agent exited with error: ${error.message}`,
            filesChanged: [],
            rawOutput: stderr || stdout,
          })
        }

        let message = stdout
        try {
          const data = JSON.parse(stdout)
          if (data && typeof data === 'object' && data.result) {
            message = data.result
          }
        } catch {
          // raw output
        }

        const filesChanged = detectChangedFiles(workspaceDir)
        resolve({
          success: true,
          message: message.slice(0, 500),
          filesChanged,
          rawOutput: stdout,
        })
      }
    )
  })
}

export async function runAgent(spec: string, workspaceDir: string, promptFile?: string): Promise<AgentResult> {
  const routesJson = fs.readFileSync(path.join(workspaceDir, 'routes.json'), 'utf-8')

  let prompt: string
  if (promptFile && fs.existsSync(promptFile)) {
    prompt = fs.readFileSync(promptFile, 'utf-8').replace('{routes_json}', routesJson).replace('{spec}', spec)
  } else {
    prompt = SYSTEM_PROMPT_TEMPLATE.replace('{routes_json}', routesJson).replace('{spec}', spec)
  }

  return runClaude(prompt, workspaceDir, 180_000)
}

export async function runAgentWithFeedback(spec: string, workspaceDir: string, feedback: string): Promise<AgentResult> {
  const augmented = `${spec}\n\n--- PREVIOUS ATTEMPT FAILED ---\nFix the following errors:\n${feedback}`
  return runAgent(augmented, workspaceDir)
}
