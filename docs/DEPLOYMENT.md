# Deploy és környezetek

| Környezet | Mikor frissül | Web | API | Adatbázis |
| --- | --- | --- | --- | --- |
| Helyi | – | `pnpm dev` vagy `docker compose up` (4000) | 4001 | közös Neon dev DB vagy helyi Postgres (Docker) |
| Staging | minden push a `dev` ágra | Railway (`web`) | Railway (`api`) | Railway Postgres (`kajai-staging` projekt) |

## CI (`.github/workflows/ci.yml`)

Minden PR-on és pushon fut:

1. **Lint · Type-check · Test · Build** – `pnpm lint`, `pnpm type-check`, `pnpm test`, `pnpm build`.
2. **Docker Compose smoke test** – felépíti és elindítja a teljes `docker-compose.yml`-t, majd
   ellenőrzi az API `/api/health` végpontját (közvetlenül és a web `/backend` proxyján át) és a web `/login` oldalát. A tárhelyhez ál-értékeket
   használ (indításkor nem tölt fel képet), valódi kulcs nem kell hozzá.
   A kötelező `NEXTAUTH_SECRET` és `NEXTAUTH_URL` explicit CI-tesztértékeket kap.

## Staging deploy (`.github/workflows/deploy-staging.yml`)

A staging egy Railway projekt (`kajai-staging`), benne három szolgáltatás: `Postgres`, `api`, `web`.
A web és az API a Railway belső hálózatán éri el az adatbázist, ezért a Postgres nyilvános elérése nem kell.

A `dev` ágra kerülő minden változás után (vagy kézzel: Actions → Deploy staging → Run workflow):

1. API → Railway `api` (`apps/api/Dockerfile`, beállítások: `apps/api/railway.json`); a konténer induláskor
   lefuttatja a Prisma migrációkat, utána health check,
2. web → Railway `web` (`apps/web/Dockerfile`, beállítások: `apps/web/railway.json`), utána health check.

Ha a `RAILWAY_TOKEN` hiányzik, a deploy **kihagyódik** (a futás összegzésében „notice" jelzi), nem bukik el.

### Egyszeri beállítás

**GitHub** → repo → Settings → Secrets and variables → Actions

| Név | Típus | Honnan |
| --- | --- | --- |
| `RAILWAY_TOKEN` | Secret | Railway → `kajai-staging` → Settings → Tokens → *Project token* (a staging környezetre) |
| `RAILWAY_API_SERVICE` | Variable (opcionális) | az API service neve, alapértelmezés: `api` |
| `RAILWAY_WEB_SERVICE` | Variable (opcionális) | a web service neve, alapértelmezés: `web` |
| `STAGING_API_URL` | Variable | az API publikus címe; ha meg van adva, deploy után health check fut |
| `STAGING_WEB_URL` | Variable | a web publikus címe; ha meg van adva, deploy után health check fut, és a futás összegzésébe kerül |

**Railway** – `kajai-staging` projekt, régió: EU West. Mindkét alkalmazás *Empty Service*, repó nélkül
(a kódot a workflow tölti fel `railway up`-pal; ha a service a repóhoz is kötve lenne, minden push kétszer menne ki).
Mindkét service-en: Settings → Config-as-code → *Railway Config File* = a saját `railway.json`-ja.

`api` – config: `/apps/api/railway.json`. Változók:

- `DATABASE_URL=${{Postgres.DATABASE_URL}}` (Railway-hivatkozás, a belső címet adja), `NEXTAUTH_SECRET`,
  `NEXTAUTH_URL` (a staging web címe; a CORS is ezt engedi), `JWT_SECRET`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`
- Tárhely (kötelező, nélküle az API nem indul): `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`,
  `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`; opcionálisan
  `S3_FOOD_IMAGE_PREFIX`, `S3_MAX_FILE_SIZE_BYTES`, `FOOD_IMAGE_MIN_WIDTH` / `_HEIGHT`, `FOOD_IMAGE_MAX_WIDTH` / `_HEIGHT`.
  Stagingre külön R2 bucket és csak arra szóló kulcs kell (`kajai-staging-assets`), ne a fejlesztői.
- `API_PORT=4001` és `PORT=4001` (a Railway ezen a porton éri el a konténert)
- A `NEXTAUTH_SECRET` és `NEXTAUTH_URL` kötelező API runtime változó: hiányzó,
  üres vagy whitespace értékkel az API nem indul el; a URL csak HTTP/HTTPS lehet.
  A CORS és a CSRF-ellenőrzés ugyanazt a normalizált origint használja.
  A Docker build nem indítja el az API-t; a runtime healthcheck helyes konfigurációt igényel.
  Helyi Compose indításhoz is explicit auth-konfiguráció kell (`.env` vagy shell env).
- Settings → Networking → *Generate Domain* (port 4001) → ez a `STAGING_API_URL`

`web` – config: `/apps/web/railway.json`. Változók:

- `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `NEXTAUTH_URL` (a web saját, állandó címe), `NEXTAUTH_SECRET`
  (ugyanaz, mint az API-n), `NEXT_PUBLIC_API_URL` (a staging API címe, lásd lent), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- Apple Sign-In: `NEXT_PUBLIC_APPLE_ENABLED=true`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`
- `PORT=4000`
- A `NEXT_PUBLIC_*` értékek **build közben** kerülnek a kliens kódba: a Railway a service változóit a Dockerfile
  `ARG`-jainak átadja, de módosításuk után újra kell buildelni (új deploy).
- A böngésző az API-t **nem közvetlenül** hívja, hanem a web saját címén: a `/backend/api/*` kéréseket a web
  továbbítja a `NEXT_PUBLIC_API_URL`-re (`apps/web/next.config.mjs`). Így a host-only `kajai-session` süti
  eljut az API-hoz akkor is, ha a web és az API két külön címen fut. Két `*.up.railway.app` cím között közös süti
  nem is lehetséges, mert az `up.railway.app` nyilvános utótag (KAI-91).
- Settings → Networking → *Generate Domain* (port 4000) → ez a `STAGING_WEB_URL` és a `NEXTAUTH_URL`
- Visszatérési címek: Google OAuth kliens → `https://<staging-web>/api/auth/callback/google`;
  Apple Services ID → Domain: `<staging-web>`, Return URL: `https://<staging-web>/api/auth/callback/apple`

## Titkok kezelése

- Valódi kulcs **soha** nem kerül a repóba: `.env`, `.env.local` és `apps/web/.env.local` gitignorált,
  a Docker image-be sem kerülnek be (`.dockerignore`).
- Minden változó leírása: [`.env.example`](../.env.example).
- Staging értékek csak GitHub Secrets-ben és Railway változókban élnek.
