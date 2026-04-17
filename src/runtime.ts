import { Router, type Request, type Response } from 'express'
import { loadHandler } from './handler-loader.js'
import type { WorkspaceManager } from './workspace.js'

export function createApiRouter(ws: WorkspaceManager): Router {
  const router = Router()

  router.all('/:path(*)', async (req: Request, res: Response) => {
    const method = req.method
    const routePath = `/${req.params.path}`
    const routeKey = `${method} ${routePath}`

    const routes = ws.loadRoutes()

    let route = routes[routeKey]
    if (!route) {
      const normalized = routePath.replace(/\/+$/, '') || '/'
      const altKey = `${method} ${normalized}`
      route = routes[altKey]
    }

    if (!route) {
      res.status(404).json({ detail: `No handler for ${routeKey}` })
      return
    }

    try {
      const handler = await loadHandler(route.module, route.function)
      const handlerRequest = {
        method,
        path: routePath,
        query_params: req.query as Record<string, string>,
        path_params: req.params as Record<string, string>,
        body: req.body ?? null,
      }
      const result = handler(handlerRequest)
      res.json(result)
    } catch (e: any) {
      res.status(500).json({ detail: e.message })
    }
  })

  return router
}
