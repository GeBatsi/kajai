import { ConfigService } from '@nestjs/config'

export function validateEnvironment(config: Record<string, unknown>): Record<string, unknown> {
  for (const name of ['NEXTAUTH_SECRET', 'NEXTAUTH_URL']) {
    const value = config[name]
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`${name} must be a non-empty environment variable.`)
    }
  }

  try {
    const url = new URL(config.NEXTAUTH_URL as string)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
  } catch {
    // Never include configuration values: even an invalid URL may contain credentials.
    throw new Error('NEXTAUTH_URL must be a valid HTTP or HTTPS URL.')
  }

  // Keep the secret and environment precedence unchanged.
  return config
}

export function getAuthOrigin(config: ConfigService): string {
  const url = config.get<string>('NEXTAUTH_URL')
  if (!url) throw new Error('NEXTAUTH_URL is required.')
  return new URL(url).origin
}
