import type { NextAuthOptions } from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import AppleProvider from 'next-auth/providers/apple'
import CredentialsProvider from 'next-auth/providers/credentials'
import { SignJWT, importPKCS8 } from 'jose'
import { prisma } from './prisma'
import { appleFirstLoginName } from './apple-signin'

// The .p8 key may be stored on one line with literal \n escapes (env files, dashboards) or as-is.
function applePrivateKeyPem(): string {
  return process.env.APPLE_PRIVATE_KEY!.replace(/\\n/g, '\n').trim()
}

async function getAppleClientSecret(): Promise<string> {
  const privateKey = await importPKCS8(applePrivateKeyPem(), 'ES256')
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: process.env.APPLE_KEY_ID! })
    .setIssuer(process.env.APPLE_TEAM_ID!)
    .setAudience('https://appleid.apple.com')
    .setSubject(process.env.APPLE_ID!)
    .setIssuedAt()
    .setExpirationTime('180d')
    .sign(privateKey)
}

// Sliding session: every /api/auth/session call (SessionProvider on load and window focus)
// re-issues the encrypted httpOnly cookie with a fresh expiry, so this is the inactivity limit.
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

// Resolved once per process: env vars only change with a restart. A broken key must not take down
// every auth endpoint (Google and e-mail login included), so it is logged once and Apple is left out.
let appleSecretPromise: Promise<string | null> | undefined

// Describes the key without revealing it, so a misconfigured value can be diagnosed from the logs.
function describeKeyShape(): string {
  const pem = applePrivateKeyPem()
  return [
    `${pem.length} chars`,
    `${pem.split('\n').length} lines`,
    `header ${pem.startsWith('-----BEGIN PRIVATE KEY-----') ? 'ok' : 'missing'}`,
    `footer ${pem.endsWith('-----END PRIVATE KEY-----') ? 'ok' : 'missing'}`,
  ].join(', ')
}

function resolveAppleSecret(): Promise<string | null> {
  if (process.env.APPLE_SECRET) return Promise.resolve(process.env.APPLE_SECRET)
  if (!process.env.APPLE_PRIVATE_KEY || !process.env.APPLE_TEAM_ID || !process.env.APPLE_KEY_ID) {
    return Promise.resolve(null)
  }
  appleSecretPromise ??= getAppleClientSecret().catch((error: unknown) => {
    const reason = (error as { code?: string } | null)?.code ?? String(error)
    console.error(
      `[auth] APPLE_PRIVATE_KEY could not be read (${reason}); Apple sign-in is disabled. ` +
        'Expected the whole .p8 file, on one line with \\n escapes or with real line breaks. ' +
        `Value shape: ${describeKeyShape()}.`,
    )
    return null
  })
  return appleSecretPromise
}

export async function getAuthOptions(): Promise<NextAuthOptions> {
  const appleSecret = process.env.APPLE_ID ? await resolveAppleSecret() : null
  // Same rule NextAuth uses for its own cookie names and Secure flag.
  const useSecureCookies = (process.env.NEXTAUTH_URL ?? '').startsWith('https://')

  return {
    providers: [
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      }),
      CredentialsProvider({
        name: 'Email és jelszó',

        credentials: {
          email: {
            label: 'Email',
            type: 'email',
          },
          password: {
            label: 'Jelszó',
            type: 'password',
          },
        },

        async authorize(credentials) {
          if (!credentials?.email || !credentials?.password) {
            throw new Error('Az email és a jelszó megadása kötelező')
          }
          const response = await fetch(
            `${process.env.NEXT_PUBLIC_API_URL}/api/auth/login`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                email: credentials.email,
                password: credentials.password,
              }),
            },
          )

          const data = await response.json().catch(() => null)

          if (!response.ok) {
            const message =
              Array.isArray(data?.message)
                ? data.message.join(', ')
                : data?.message || 'Sikertelen bejelentkezés'

            throw new Error(message)
          }
          if (!data?.user) {
            throw new Error('A szerver nem adott vissza felhasználói adatokat')
          }

          return {
            id: data.user.id,
            email: data.user.email,
            name: data.user.name,
            role: data.user.role,
          }
        },
      }),

  CredentialsProvider({
  id: 'email-verification',
  name: 'Email megerősítés',

  credentials: {
    token: {
      label: 'Verification token',
      type: 'text',
    },
  },

  async authorize(credentials) {
    if (!credentials?.token) {
      throw new Error('Hiányzó megerősítő token')
    }

    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/auth/verify?id=${encodeURIComponent(
        credentials.token,
      )}`,
      {
        method: 'GET',
      },
    )

    const data = await response.json().catch(() => null)

    if (!response.ok) {
      const message =
        Array.isArray(data?.message)
          ? data.message.join(', ')
          : data?.message || 'Érvénytelen megerősítő token'

      throw new Error(message)
    }

    if (!data?.user) {
      throw new Error(
        'A szerver nem adott vissza felhasználói adatokat',
      )
    }

    return {
      id: data.user.id,
      email: data.user.email,
      name: data.user.name,
      role: data.user.role,
    }
  },
}),

      ...(process.env.APPLE_ID && appleSecret
        ? [
            AppleProvider({
              clientId: process.env.APPLE_ID,
              clientSecret: appleSecret,
              profile: (profile) => ({
                id: profile.sub,
                name: appleFirstLoginName.getStore() ?? null,
                email: profile.email,
                image: null,
              }),
            }),
          ]
        : []),
    ],
    session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE_SECONDS },
    cookies: {
      sessionToken: {
        name: 'kajai-session',
        options: {
          httpOnly: true,
          sameSite: 'lax' as const,
          path: '/',
          secure: process.env.NODE_ENV === 'production',
        },
      },
      // Apple returns via a cross-site form POST, which does not carry SameSite=Lax cookies,
      // so the PKCE verifier must be SameSite=None (only allowed with Secure, i.e. on HTTPS).
      pkceCodeVerifier: {
        name: `${useSecureCookies ? '__Secure-' : ''}next-auth.pkce.code_verifier`,
        options: {
          httpOnly: true,
          sameSite: useSecureCookies ? ('none' as const) : ('lax' as const),
          path: '/',
          secure: useSecureCookies,
          maxAge: 15 * 60,
        },
      },
    },
    callbacks: {
      async signIn({ user }) {
        if (!user.email) return false
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email },
          select: { bannedAt: true },
        })
        // A missing user is allowed here so first-time OAuth registration still works.
        return !dbUser || dbUser.bannedAt === null
      },
      async jwt({ token, user, account }) {
        if (user?.email && account) {
          const dbUser = await prisma.user.upsert({
            where: { email: user.email },
            create: {
              email: user.email,
              name: user.name ?? null,
              image: user.image ?? null,
            },
            update: {
              name: user.name ?? undefined,
              image: user.image ?? undefined,
            },
            select: { id: true, role: true, bannedAt: true },
          })
          // Recheck after signIn as a ban may have been applied in between callbacks.
          if (dbUser.bannedAt !== null) throw new Error('A felhasználó hozzáférése tiltva van.')
          await prisma.userProfile.upsert({
            where: { userId: dbUser.id },
            create: { userId: dbUser.id },
            update: {},
          })
          token.userId = dbUser.id
          token.role = dbUser.role
        }
        return token
      },
      async session({ session, token }) {
        const userId = typeof token.userId === 'string' && token.userId.trim() ? token.userId : ''
        const dbUser = userId
          ? await prisma.user.findUnique({
              where: { id: userId },
              select: { role: true, bannedAt: true },
            })
          : null

        const isBanned = !!dbUser && dbUser.bannedAt !== null
        session.user.id = dbUser && !isBanned ? userId : ''
        session.user.role = dbUser && !isBanned ? dbUser.role : 'GUEST'
        session.user.isBanned = isBanned
        return session
      },
    },
    pages: { signIn: '/login' },
  }
}
