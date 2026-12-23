import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { ConfigService } from '@nestjs/config'
import { getAuthOrigin, validateEnvironment } from './env.validation'

const secret = 'config-test-only-secret'
const valid = { NEXTAUTH_SECRET: secret, NEXTAUTH_URL: 'http://localhost:4000' }

for (const name of ['NEXTAUTH_SECRET', 'NEXTAUTH_URL']) {
  for (const value of [undefined, '', ' \t\n']) {
    test(`${name} rejects ${value === undefined ? 'missing' : value === '' ? 'empty' : 'whitespace'} values`, () => {
      assert.throws(() => validateEnvironment({ ...valid, [name]: value }), new RegExp(name))
    })
  }
}

for (const url of ['invalid-url', 'https://', 'ftp://example.com', 'file:///tmp/session', 'javascript:alert(1)']) {
  test(`invalid or unsupported URL is rejected: ${url}`, () => {
    assert.throws(() => validateEnvironment({ ...valid, NEXTAUTH_URL: url }), /NEXTAUTH_URL/)
  })
}

for (const url of ['http://localhost:4000', 'https://KAJAI.example:443/auth/path?query=1']) {
  test(`valid HTTP(S) configuration preserves values and normalizes only the origin: ${url}`, () => {
    const config = { ...valid, NEXTAUTH_SECRET: ` ${secret} `, NEXTAUTH_URL: url, OTHER: 'unchanged' }
    assert.equal(validateEnvironment(config), config)
    assert.equal(config.NEXTAUTH_SECRET, ` ${secret} `)
    assert.equal(getAuthOrigin({ get: () => url } as unknown as ConfigService), new URL(url).origin)
  })
}

test('configuration errors do not disclose the secret or invalid URL', () => {
  const invalidUrl = 'https://private-user:private-password@'
  assert.throws(() => validateEnvironment({ ...valid, NEXTAUTH_URL: invalidUrl }), (error: unknown) => {
    assert.ok(error instanceof Error)
    assert.ok(error.message.includes('NEXTAUTH_URL'))
    assert.ok(!error.message.includes(secret))
    assert.ok(!error.message.includes(invalidUrl))
    return true
  })
})

// Import the real AppModule in fresh processes. Its actual ConfigModule promise is
// compiled in isolation, before any Prisma/storage providers or HTTP listener run.
// An empty nested working directory prevents every configured .env path from resolving.
for (const [description, overrides, expectedError] of [
  ['missing secret', { NEXTAUTH_SECRET: undefined }, 'NEXTAUTH_SECRET'],
  ['missing URL', { NEXTAUTH_URL: undefined }, 'NEXTAUTH_URL'],
  ['invalid URL', { NEXTAUTH_URL: 'ftp://example.com' }, 'NEXTAUTH_URL'],
  ['valid configuration', {}, undefined],
] as const) {
  test(`actual AppModule configuration fails fast or initializes: ${description}`, () => {
    const directory = mkdtempSync(join(tmpdir(), 'kai82-config-'))
    const parent = join(directory, 'isolated')
    const cwd = join(parent, 'api')
    mkdirSync(cwd, { recursive: true })
    const apiRequire = resolve(__dirname, '../../package.json')
    const appModule = resolve(__dirname, '../app.module.ts')
    const env: NodeJS.ProcessEnv = { ...process.env, ...valid, ...overrides }
    // Undefined env properties must be absent, including on Windows.
    for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key]
    const script = `
      const { createRequire } = require('node:module')
      const local = createRequire(${JSON.stringify(apiRequire)})
      const ts = local('typescript')
      const fs = require('node:fs')
      require.extensions['.ts'] = (module, filename) => {
        const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
            experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }
        })
        module._compile(result.outputText, filename)
      }
      ;(async () => {
        const { AppModule } = local(${JSON.stringify(appModule)})
        const imports = Reflect.getMetadata('imports', AppModule)
        const configModule = await imports[0]
        const { Test } = local('@nestjs/testing')
        const { ConfigService } = local('@nestjs/config')
        const module = await Test.createTestingModule({ imports: [configModule] }).compile()
        const config = module.get(ConfigService)
        if (config.get('NEXTAUTH_SECRET') !== ${JSON.stringify(secret)}) throw new Error('Unexpected config')
        await module.close()
        process.stdout.write('CONFIG_READY')
      })().catch(error => { process.stderr.write(error.message); process.exitCode = 1 })
    `
    try {
      const result = spawnSync(process.execPath, ['-e', script], { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 30000 })
      assert.ifError(result.error)
      if (expectedError) {
        assert.equal(result.status, 1, result.stderr)
        assert.match(result.stderr, new RegExp(expectedError))
        assert.equal(result.stdout, '')
        assert.ok(!result.stderr.includes(secret))
      } else {
        assert.equal(result.status, 0, result.stderr)
        assert.equal(result.stdout, 'CONFIG_READY')
      }
    } finally {
      rmdirSync(cwd)
      rmdirSync(parent)
      rmdirSync(directory)
    }
  })
}
