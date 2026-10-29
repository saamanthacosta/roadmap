#!/usr/bin/env node
/**
 * Local harness for the Lambda streaming proxy.
 *
 * `sam local` cannot invoke a `RESPONSE_STREAM` function URL, so this script
 * bundles `src/lambda/handler.ts` with esbuild and serves the same handler over
 * plain HTTP. Point the UI's Base URL at `http://localhost:8787/<provider>/v1`
 * and paste `PROXY_TOKEN` (default: `dev-token`) in the key field.
 *
 * Environment:
 *   PORT                        default 8787
 *   PROXY_TOKEN                 default dev-token (local only)
 *   ALLOWED_ORIGIN              default *
 *   OPENAI_API_KEY              server-side OpenAI key
 *   ANTHROPIC_API_KEY           server-side Anthropic key
 *   OPENAI_COMPATIBLE_UPSTREAM  host root for /compat/v1, without /v1
 *                               (e.g. http://127.0.0.1:11434; the request
 *                               path, including /v1, is appended)
 *   OPENAI_COMPATIBLE_API_KEY   optional key for that upstream
 *   OPENAI_UPSTREAM             optional override (default https://api.openai.com)
 *   ANTHROPIC_UPSTREAM          optional override (default https://api.anthropic.com)
 */
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundleDirectory = path.join(root, '.lambda-local')
const bundlePath = path.join(bundleDirectory, 'handler.mjs')

await mkdir(bundleDirectory, { recursive: true })
await build({
  entryPoints: [path.join(root, 'src/lambda/handler.ts')],
  outfile: bundlePath,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  logLevel: 'warning',
})

const { handleProxy } = await import(pathToFileURL(bundlePath).href)

const port = Number(process.env.PORT ?? 8787)
const env = {
  PROXY_TOKEN: process.env.PROXY_TOKEN || 'dev-token',
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || '*',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  OPENAI_COMPATIBLE_UPSTREAM: process.env.OPENAI_COMPATIBLE_UPSTREAM,
  OPENAI_COMPATIBLE_API_KEY: process.env.OPENAI_COMPATIBLE_API_KEY,
  OPENAI_UPSTREAM: process.env.OPENAI_UPSTREAM,
  ANTHROPIC_UPSTREAM: process.env.ANTHROPIC_UPSTREAM,
}

const server = createServer((req, res) => {
  const chunks = []
  req.on('data', (chunk) => chunks.push(chunk))
  req.on('end', () => {
    const rawBody = Buffer.concat(chunks)
    const [rawPath = '/', rawQueryString = ''] = (req.url ?? '/').split('?')

    const event = {
      rawPath,
      rawQueryString,
      headers: req.headers,
      body: rawBody.length > 0 ? rawBody.toString('base64') : undefined,
      isBase64Encoded: rawBody.length > 0,
      requestContext: { http: { method: req.method ?? 'POST', path: rawPath } },
    }

    const rawStream = {
      write(chunk) {
        return res.write(Buffer.from(chunk))
      },
      end() {
        res.end()
      },
      on(eventName, listener) {
        res.on(eventName, listener)
        return rawStream
      },
      once(eventName, listener) {
        res.once(eventName, listener)
        return rawStream
      },
      removeListener(eventName, listener) {
        res.removeListener(eventName, listener)
        return rawStream
      },
    }

    void handleProxy(event, rawStream, {
      fetch: (input, init) => fetch(input, init),
      env,
      createResponseStream: (stream, metadata) => {
        res.statusCode = metadata.statusCode
        for (const [name, value] of Object.entries(metadata.headers)) {
          res.setHeader(name, value)
        }
        return stream
      },
      log: (message) => console.error(`[proxy] ${message}`),
    }).catch((err) => {
      console.error(`[proxy] unhandled: ${err instanceof Error ? err.message : String(err)}`)
      if (!res.headersSent) {
        res.statusCode = 500
        res.setHeader('content-type', 'application/json')
      }
      res.end()
    })
  })
})

server.listen(port, () => {
  console.log(`LLM proxy listening on http://localhost:${port}`)
  console.log(`  token: ${env.PROXY_TOKEN === 'dev-token' ? 'dev-token (default)' : 'from PROXY_TOKEN'}`)
  console.log(`  OpenAI      http://localhost:${port}/openai/v1  (${env.OPENAI_API_KEY ? 'key set' : 'no key'})`)
  console.log(`  Anthropic   http://localhost:${port}/anthropic/v1  (${env.ANTHROPIC_API_KEY ? 'key set' : 'no key'})`)
  console.log(
    `  Compatible  http://localhost:${port}/compat/v1  (${env.OPENAI_COMPATIBLE_UPSTREAM || 'no upstream'})`,
  )
})
