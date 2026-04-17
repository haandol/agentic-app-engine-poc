import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export interface TestResult {
  success: boolean
  output: string
}

export function runTests(workspaceDir: string): Promise<TestResult> {
  const testsDir = path.join(workspaceDir, 'tests')
  const files = fs.existsSync(testsDir) ? fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.mjs')) : []

  if (files.length === 0) {
    return Promise.resolve({ success: true, output: 'No test files found' })
  }

  return new Promise((resolve) => {
    execFile(
      'npx',
      ['vitest', 'run', 'tests/', '--reporter=verbose'],
      { cwd: workspaceDir, timeout: 60_000 },
      (error, stdout, stderr) => {
        if (error?.killed) {
          return resolve({ success: false, output: 'Tests timed out' })
        }
        resolve({
          success: !error,
          output: stdout + stderr,
        })
      }
    )
  })
}
