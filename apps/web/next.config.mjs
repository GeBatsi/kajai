// The browser reaches the API through this app's own origin: /backend/api/* is proxied to the API's
// /api/*. The host-only session cookie therefore stays first-party wherever the web and the API run
// (separate hostnames, e.g. two *.up.railway.app services, never share cookies). Keep the prefix in
// sync with API_BASE_URL in src/lib/api.ts. Like every NEXT_PUBLIC_* value, the target is fixed at
// build time.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001'

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@kajai/ui', '@kajai/types'],
  async rewrites() {
    return [{ source: '/backend/api/:path*', destination: `${apiUrl}/api/:path*` }]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'pub-91ce0923067346d0b5a60b82b629308b.r2.dev',
        port: '',
        pathname: '/**',
      },
    ],
  },
}

export default nextConfig
