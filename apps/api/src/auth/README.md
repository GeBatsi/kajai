# Sessionalapú API-hitelesítés

A `NextAuthGuard` a `kajai-session` HttpOnly cookie-t ellenőrzi, beleértve
a NextAuth által több cookie-ba darabolt sessiont is. A telepített NextAuth v4
alapértelmezett titkosított tokenformátumát használja, és ellenőrzi a lejáratot.

A tokenből csak az ellenőrzött `userId` szolgál azonosításra. A guard minden
védett kérésnél az adatbázisból tölti be az aktuális `id`, `role` és `bannedAt` értéket,
és ezekkel állítja be a `request.user`-t. A `RolesGuard` ezután ellenőrzi az
adott végpont által megengedett szerepköröket. A kliens `x-user-id` és
`x-user-role` fejléceit egyik guard sem használja.

- Hiányzó, érvénytelen vagy lejárt session, illetve törölt felhasználó: **401**.
- Lejárt session: `Lejárt munkamenet.`; hibás session: `Érvénytelen munkamenet.`.
- Hitelesített, de elégtelen jogosultságú felhasználó: **403**.
- A szerepkör változása a következő védett kérésnél érvényesül.
- Tiltott (`bannedAt !== null`) vagy `GUEST` felhasználó: **403**.
- A korábban nyilvános lekérdezések továbbra is nyilvánosak.

## Konfiguráció

- A frontend és az API **azonos `NEXTAUTH_SECRET`** értéket használjon.
  Az API számára kötelező, nem lehet üres vagy csak whitespace.
  Eltérő kulccsal az API nem tudja elfogadni a frontend sessionjét.
- A `NEXTAUTH_URL` kötelező, érvényes HTTP/HTTPS frontend URL (helyi példa:
  `http://localhost:4000`); nincs alapértéke. Hibás vagy hiányzó auth-konfigurációval
  az API indulása HTTP-listener előtt meghiúsul. A CORS és a guard közös,
  normalizált URL origint használ. A módosító cookie-alapú kérések `Origin` fejlécének
  ezzel az originnel kell egyeznie; hiányzó vagy eltérő eredetnél **403** a válasz.
  Ez a cookie-alapú műveletek CSRF-védelme. A böngésző az `Origin` fejlécet
  automatikusan küldi; a frontendnek nem kell kézzel beállítania.
- A session cookie-nak el kell jutnia az API-hoz. A cookie host-only, ezért a
  böngésző az API-t a frontend saját címén hívja: a `/backend/api/*` kéréseket a
  frontend továbbítja az API `/api/*` útvonalára (`apps/web/next.config.mjs`).
  Így minden környezetben ugyanaz az út, akkor is, ha a frontend és az API két
  külön hostnéven fut (KAI-91). Az `Origin` fejléc ilyenkor a frontendé, ezért a
  CSRF-ellenőrzés változatlanul a `NEXTAUTH_URL`-hez hasonlít.
- Az új kód telepítése előtt alkalmazandó:
  `20261118120000_add_user_ban_fields`. Két nullable oszlopot ad hozzá;
  adatbázis-reset vagy adatátírás nem szükséges. A Prisma klienst újra kell generálni.

## Tesztek

```bash
pnpm --filter @kajai/api test:auth
```

A tesztek a webalkalmazás telepített NextAuth-kódolójával készítik a sessiont.
Valódi HTTP-kérésekkel ellenőrzik az alapanyagok, összetevők, boltok és
termékelérhetőségek módosító végpontjait, a védett historyt és a publikus
lekérdezéseket. A `rbac.integration.spec.ts` a valódi `AuthModule` globális
guardjait, Users CRUD-ját, sajátprofil- és auth-folyamatait teszteli.
Az adatbázis- és email I/O szimulált; éles adatbázist nem módosít.

Részletes implementációs és ellenőrzési jegyzőkönyv: `docs/KAI-77-phase-1.md`.
