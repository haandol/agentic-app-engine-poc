import { Router, type Request, type Response } from 'express'
import path from 'node:path'
import { runAgent, runAgentWithFeedback } from './agent-runner.js'
import { runLint } from './harness/lint.js'
import { runTests } from './harness/test.js'
import type { WorkspaceManager } from './workspace.js'

const MAX_RETRIES = 3
const GENERATOR_PROMPT = path.resolve('prompts/generator.md')

let generating = false

export function createAdminRouter(ws: WorkspaceManager): Router {
  const router = Router()

  router.post('/generate', async (req: Request, res: Response) => {
    const { spec } = req.body
    if (!spec) {
      res.status(400).json({ error: 'spec is required' })
      return
    }

    if (generating) {
      res.status(409).json({ error: 'Generation already in progress' })
      return
    }

    generating = true
    try {
      const result = await runGenerationPipeline(spec, ws)
      res.json(result)
    } finally {
      generating = false
    }
  })

  router.get('/routes', (_req: Request, res: Response) => {
    res.json(ws.loadRoutes())
  })

  router.post('/rollback', (req: Request, res: Response) => {
    const { commit } = req.body ?? {}
    try {
      ws.rollback(commit)
      res.json({ success: true, message: 'Rolled back successfully' })
    } catch (e: any) {
      res.status(500).json({ success: false, message: e.message })
    }
  })

  router.get('/history', (_req: Request, res: Response) => {
    res.json({ history: ws.history() })
  })

  return router
}

interface GenerateResult {
  success: boolean
  message: string
  files_changed: string[]
  retries: number
}

async function runGenerationPipeline(spec: string, ws: WorkspaceManager): Promise<GenerateResult> {
  let lastMessage = ''

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const agentResult =
      attempt === 0
        ? await runAgent(spec, ws.workspaceDir, GENERATOR_PROMPT)
        : await runAgentWithFeedback(spec, ws.workspaceDir, lastMessage)

    if (!agentResult.success) {
      lastMessage = agentResult.message
      continue
    }

    const lintResult = await runLint(ws.workspaceDir)
    if (!lintResult.success) {
      lastMessage = `Lint errors:\n${lintResult.output}`
      continue
    }

    const testResult = await runTests(ws.workspaceDir)
    if (!testResult.success) {
      lastMessage = `Test errors:\n${testResult.output}`
      continue
    }

    const summary = spec.length > 80 ? spec.slice(0, 80) : spec
    ws.commit(`feat(gen): ${summary}`)

    return {
      success: true,
      message: `Successfully generated: ${spec}`,
      files_changed: agentResult.filesChanged,
      retries: attempt,
    }
  }

  ws.resetToHead()

  return {
    success: false,
    message: `Agent failed after ${MAX_RETRIES} retries: ${lastMessage}`,
    files_changed: [],
    retries: MAX_RETRIES,
  }
}
