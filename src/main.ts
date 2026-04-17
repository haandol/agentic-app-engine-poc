import express from 'express'
import { WorkspaceManager } from './workspace.js'
import { createAdminRouter } from './gate.js'
import { createApiRouter } from './runtime.js'

const app = express()
app.use(express.json())

const ws = new WorkspaceManager()
ws.init()

app.use('/admin', createAdminRouter(ws))
app.use('/api', createApiRouter(ws))

export { app, ws }

const port = parseInt(process.env.PORT ?? '8000', 10)

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`Server running on http://0.0.0.0:${port}`)
  })
}
