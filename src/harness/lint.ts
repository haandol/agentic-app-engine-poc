import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export interface LintResult {
  success: boolean
  output: string
}

export function runLint(workspaceDir: string): Promise<LintResult> {
  const handlersDir = path.join(workspaceDir, 'handlers')
  const files = fs.existsSync(handlersDir) ? fs.readdirSync(handlersDir).filter((f) => f.endsWith('.mjs')) : []

  if (files.length === 0) {
    return Promise.resolve({ success: true, output: 'No handler files to lint' })
  }

  return new Promise((resolve) => {
    execFile(
      'npx',
      ['eslint', 'handlers/', 'tests/'],
      { cwd: workspaceDir, timeout: 30_000 },
      (error, stdout, stderr) => {
        if (error && (error as any).code === 'ENOENT') {
          return resolve({ success: true, output: 'eslint not installed, skipping lint' })
        }
        if (error?.killed) {
          return resolve({ success: false, output: 'Lint timed out' })
        }
        resolve({
          success: !error,
          output: stdout + stderr,
        })
      }
    )
  })
}
