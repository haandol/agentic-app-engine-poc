import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import fs from 'node:fs'
import path from 'node:path'
import { app, ws } from '../src/main.js'

const workspaceDir = ws.workspaceDir
const handlersDir = path.join(workspaceDir, 'handlers')
const testsDir = path.join(workspaceDir, 'tests')

function createHandlerManually(name: string, code: string, routeKey: string): void {
  fs.mkdirSync(handlersDir, { recursive: true })
  fs.mkdirSync(testsDir, { recursive: true })
  fs.writeFileSync(path.join(handlersDir, `${name}.mjs`), code)

  const routesFile = path.join(workspaceDir, 'routes.json')
  const routes = fs.existsSync(routesFile) ? JSON.parse(fs.readFileSync(routesFile, 'utf-8')) : {}
  routes[routeKey] = { module: `handlers/${name}.mjs`, function: 'handle' }
  fs.writeFileSync(routesFile, JSON.stringify(routes, null, 2) + '\n')
}

function cleanWorkspace(): void {
  if (fs.existsSync(workspaceDir)) {
    fs.rmSync(workspaceDir, { recursive: true, force: true })
  }
  ws.init()
}

beforeEach(() => cleanWorkspace())
afterEach(() => cleanWorkspace())

describe('Runtime API', () => {
  it('dispatches handler', async () => {
    createHandlerManually('hello', `export function handle() { return { msg: "hi" }; }`, 'GET /hello')

    const res = await request(app).get('/api/hello')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ msg: 'hi' })
  })

  it('dispatches with query params', async () => {
    createHandlerManually(
      'greet',
      `export function handle(req) {
        const name = req.query_params?.name ?? "World";
        return { msg: \`Hello, \${name}\` };
      }`,
      'GET /greet'
    )

    const res = await request(app).get('/api/greet?name=Alice')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ msg: 'Hello, Alice' })
  })

  it('returns 404 for unknown route', async () => {
    const res = await request(app).get('/api/nonexistent')
    expect(res.status).toBe(404)
  })
})

describe('Admin API', () => {
  it('lists empty routes', async () => {
    const res = await request(app).get('/admin/routes')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({})
  })

  it('lists routes with handler', async () => {
    createHandlerManually('hello', `export function handle() { return { msg: "hi" }; }`, 'GET /hello')

    const res = await request(app).get('/admin/routes')
    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('GET /hello')
  })

  it('returns history', async () => {
    const res = await request(app).get('/admin/history')
    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('history')
  })
})
