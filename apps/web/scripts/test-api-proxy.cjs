/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS test harness, like the other web tests. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const ts = require('typescript')

// KAI-91: the session cookie is host-only, so the browser must reach the API through the web's own
// origin. On two separate hosts (e.g. two *.up.railway.app services) a direct call never carries it.
const src = path.resolve(__dirname, '../src')

function load(relative) {
  const filename = path.join(src, relative)
  const loaded = new Module(filename, module)
  loaded.filename = filename
  loaded.paths = Module._nodeModulePaths(path.dirname(filename))
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, filename)
  return loaded.exports
}
const api = load('lib/api.ts')

test('the browser API client stays on the web origin', () => {
  assert.equal(api.API_BASE_URL, '/backend')
  assert.equal(api.apiClient.defaults.baseURL, '/backend/api')
})

test('the web proxies /backend/api/* to the configured API', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://api.example.test'
  const { default: config } = await import(pathToFileURL(path.resolve(__dirname, '../next.config.mjs')).href)
  assert.deepEqual(await config.rewrites(), [
    { source: `${api.API_BASE_URL}/api/:path*`, destination: 'https://api.example.test/api/:path*' },
  ])
})

test('only server-side code uses the API address directly', () => {
  const files = fs.readdirSync(src, { recursive: true }).filter((f) => /\.tsx?$/.test(f))
  const direct = files.filter((f) => fs.readFileSync(path.join(src, f), 'utf8').includes('NEXT_PUBLIC_API_URL'))
  // lib/auth.ts runs inside NextAuth on the server (credentials login, e-mail verification).
  assert.deepEqual(direct.map((f) => f.split(path.sep).join('/')), ['lib/auth.ts'])
})
