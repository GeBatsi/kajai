# KajAI

> AI-powered nutrition & fitness tracker – Magyar piacra optimalizálva

**MyFitnessPal + Yazio + recept adatbázis + AI dietetikus + árfigyelő** kombinációja.

## Stack

| Réteg | Technológia |
|---|---|
| Frontend | Next.js 14+ (App Router), TypeScript, Tailwind CSS |
| Backend | NestJS, REST + WebSocket |
| Adatbázis | PostgreSQL 15, Prisma ORM |
| Cache / Queue | Redis 7, BullMQ |
| Keresés | Meilisearch |
| AI | OpenAI GPT-4o, Vision |
| Tárolás | Cloudflare R2 / S3 |
| Deploy | Railway (web + api, staging) |

## Gyors start

### Előfeltételek

- Node.js 20+
- pnpm 9+
- PostgreSQL 15+
- Redis 7+
- Docker (opcionális, ajánlott)

### Telepítés

```bash
git clone https://github.com/GeBatsi/kajai.git
cd kajai

# Függőségek
pnpm install

# Környezeti változók (a részleteket ld. .env.example)
cp .env.example .env.local
cp .env.example apps/web/.env.local
cp .env.local .env   # a Prisma parancsok ezt olvassák

# Prisma kliens + adatbázis migráció
pnpm db:generate
pnpm --filter @kajai/db build
pnpm db:migrate

# Fejlesztői szerverek (web + api egyszerre)
pnpm dev
# web → http://localhost:4000
# api → http://localhost:4001/api   (health: /api/health)
```

### Docker Compose

Docker-rel a teljes stack (Postgres, Redis, Meilisearch, API, web) egy paranccsal indul.
A konténerek a gyökér `.env` fájlból kapják a titkos értékeket, ezért előtte legyen meg
(`cp .env.local .env`). A `docker-compose.yml` minden kulcsot név szerint felsorol, és
`.env` nélkül helykitöltő értékekkel indítja a stacket (így megy a CI is). Ilyenkor a
képfeltöltés (`S3_*`), a levélküldés (`MAIL_*`) és a Google-belépés nem működik; a valódi
értékek a csapat kulcstárában vannak.

```bash
docker compose up -d --build   # web: http://localhost:4000, api: http://localhost:4001/api
docker compose down            # leállítás (az adatok megmaradnak; -v törli őket)
```

Ha csak az adatbázis és a cache kell (az appot `pnpm dev`-vel futtatod):

```bash
docker compose up -d postgres redis
```

Ilyenkor a `.env.local`-ban: `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kajai_dev"`.

### Deploy

CI, staging deploy és a szükséges titkok: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Projektstruktúra

```
kajai/
├── apps/
│   ├── web/          # Next.js frontend (App Router)
│   └── api/          # NestJS backend
├── packages/
│   ├── db/           # Prisma schema + migrations
│   ├── ui/           # Shared UI components (shadcn/ui)
│   └── types/        # Shared TypeScript types
├── docs/            # Deploy és környezetek leírása
├── docker-compose.yml
├── .env.example
├── pnpm-workspace.yaml
└── turbo.json
```

## Fejlesztési folyamat

| Szabály | Leírás |
|---|---|
| Branch | `feature/KAI-XX-rövid-leírás` |
| Commit | Conventional Commits (`feat:`, `fix:`, `chore:`) |
| PR | Minden PR-hoz Jira ticket (KAI-XX) |
| Review | Min. 1 approval szükséges merge előtt |
| CI | Lint + type-check + test + build és Docker füstteszt minden PR-on |

## Rate limiting

A `POST /api/foods/:id/nutrition-corrections` végpont
felhasználónként 10 kérésre van korlátozva 60 másodpercen
belül.

A `ThrottlerGuard` egy végpontspecifikus `getTracker`
függvénnyel a `request.user.id` alapján számolja a kéréseket,
nem pedig a kliens IP-címe alapján.

A felhasználói azonosítót a globális `NextAuthGuard`
állítja be az ellenőrzött session és az adatbázisból
betöltött felhasználói rekord alapján.

- Azonos IP-címről érkező különböző felhasználók
  egymástól független kerettel rendelkeznek.
- Egy felhasználó kerete különböző élelmiszerekre
  történő beküldés esetén is közös.
- A 11. kérés HTTP 429 választ eredményez.
- Hiányzó hitelesített felhasználó esetén HTTP 401
  választ adunk; nincs IP-alapú fallback.
- A rate limit a guardon átjutó kéréseket számolja,
  nem kizárólag a sikeresen mentett javaslatokat.

A kliens által küldött felhasználói azonosítókat és
proxy-fejléceket a tracker nem használja.

A módosítás nem érinti a többi végpont rate limit
konfigurációját.

A nyilvános végpontok IP-alapú rate limitjének proxy
mögötti működése külön infrastruktúra-konfigurációs
feladat (`trust proxy`, `X-Forwarded-For`).

## Tesztek

A projekt gyökerében futtatott `pnpm test` elindítja az API `test:foods` és
`test:auth`, valamint a frontend `test:food-access`, `test:food-fields`,
`test:food-history` és `test:session-refresh` tesztjeit. A külön tesztparancsok továbbra is használhatók
például a `pnpm --filter @kajai/api test:foods` paranccsal.

A PostgreSQL-integrációs tesztekhez add meg a `FOOD_TEST_DATABASE_URL` környezeti
változóban egy tesztadatbázis kapcsolati címét. A teszt saját, véletlen nevű sémát
hoz létre, és a futás végén eltávolítja azt; a kapcsolatnak ehhez megfelelő
jogosultság kell. Helyben a változó nélkül az adatbázisos teszt jelzetten kimarad.
CI-ben a változó hiánya hibát okoz; a workflow a PostgreSQL-szolgáltatást használja.
A Turbo a teszteredményeket nem gyorsítótárazza.

Ez a parancs a fenti regressziós teszteket futtatja. A régi Jest-sablontesztek és
az `out/` alatti helyi böngészős ellenőrző szkriptek nem részei ennek a futtatásnak.

## Linkek

- [Jira Backlog](https://gebatsi.atlassian.net/jira/software/projects/KAI/boards)
- [Confluence Dokumentáció](https://gebatsi.atlassian.net/wiki/spaces/BT4th/pages/120553478)
- [GitHub Repository](https://github.com/GeBatsi/kajai)
