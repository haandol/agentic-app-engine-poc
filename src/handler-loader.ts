import path from 'node:path'
import fs from 'node:fs'
import { HANDLERS_DIR } from './workspace.js'
import { pathToFileURL } from 'node:url'

type HandlerFn = (request: Record<string, any>) => any

const moduleMtimes = new Map<string, number>()
const moduleCache = new Map<string, HandlerFn>()

export async function loadHandler(modulePath: string, functionName: string): Promise<HandlerFn> {
  const fileName = modulePath.replace('handlers/', '')
  const filePath = path.join(HANDLERS_DIR, fileName)

  if (!fs.existsSync(filePath)) {
    throw new Error(`Handler file not found: ${filePath}`)
  }

  const mtime = fs.statSync(filePath).mtimeMs
  const cached = moduleMtimes.get(filePath)

  if (cached === mtime && moduleCache.has(filePath)) {
    return moduleCache.get(filePath)!
  }

  // cache-bust via query string to force re-import on file change
  const fileUrl = pathToFileURL(path.resolve(filePath)).href + `?t=${mtime}`
  const mod = await import(fileUrl)
  const fn = mod[functionName] ?? mod.default?.[functionName]

  if (typeof fn !== 'function') {
    throw new Error(`Function "${functionName}" not found in ${modulePath}`)
  }

  moduleMtimes.set(filePath, mtime)
  moduleCache.set(filePath, fn)
  return fn
}
