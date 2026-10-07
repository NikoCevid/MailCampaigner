# Local Mail Campaigner

Lokalna web-aplikacija za ručno odabrane e-mail kampanje preko vlastitog Gmail ili Outlook/Microsoft 365 računa. Nema scraping, AI personalizaciju, spoofing, account rotation ili zaobilaženje provider limita.

## Arhitektura

- **Frontend:** React + TypeScript + Vite
- **Backend:** Node.js + TypeScript + Express
- **Baza:** SQLite (`better-sqlite3`), WAL mode
- **Gmail:** Gmail API + OAuth 2.0
- **Outlook:** Microsoft Graph + OAuth device-code flow
- **Import:** CSV i XLSX
- **Slanje:** sekvencijalni worker, najmanje 1 s između poruka, exponential backoff za privremene greške
- **Dedup:** `UNIQUE(campaign_id, contact_id)` + statusna mašina u SQLiteu

## Instalacija

1. Instaliraj Node.js 20+.
2. U rootu projekta:

```bash
npm install
cp .env.example .env
npm run dev
```

Frontend je na `http://localhost:5173`, API na `http://localhost:3000`.

Za produkcijski lokalni build:

```bash
npm run build
npm start
```

Tada aplikacija radi na `http://localhost:3000`.

## Gmail OAuth

1. Otvori Google Cloud Console.
2. Kreiraj projekt i uključi **Gmail API**.
3. Konfiguriraj OAuth consent screen / Google Auth Platform.
4. Kreiraj OAuth client za lokalnu aplikaciju. Za lokalni browser flow koristi redirect URI iz `.env`:
   `http://localhost:3000/api/auth/gmail/callback`
5. U `.env` upiši `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` i ostavi redirect URI.
6. Pokreni aplikaciju i u **Settings → Connect Gmail** odobri pristup.

Aplikacija traži samo potrebne Gmail scopeove za slanje i identifikaciju računa. OAuth tokeni su u SQLite bazi na lokalnom računalu, šifrirani AES-256-GCM ključem iz `TOKEN_ENCRYPTION_KEY`, i nikad se ne šalju Reactu niti logiraju.

## Outlook / Microsoft Graph

1. U Microsoft Entra admin centru registriraj aplikaciju kao public client.
2. Upiši Application (client) ID u `MS_CLIENT_ID`.
3. `MS_TENANT_ID=common` radi za odgovarajući Microsoft login; po potrebi stavi tenant ID.
4. Dodijeli delegated permissions `Mail.Send` i `User.Read`.
5. U Settings klikni **Connect Outlook** i slijedi device-code upute.

Za slanje se koristi `POST /me/sendMail` kao prijavljeni korisnik.

## Sigurnost i anti-duplicate ponašanje

- Lozinke se nigdje ne spremaju.
- OAuth tokeni nisu dostupni frontend kodu.
- `.env` i SQLite datoteka su u `.gitignore`.
- Jedna aktivna kampanja u isto vrijeme.
- Prije slanja postoji finalna potvrda.
- Kontakti s `suppressed_at` ne ulaze u kampanju.
- Za svaki recipient postoji jedinstveni `(campaign_id, contact_id)` ključ.
- Worker prvo atomarno preuzima `pending` recipienta (`pending → sending`), pa tek onda šalje.
- Nakon uspjeha status je `sent`; ponovno pokretanje ne šalje `sent` recipienta.
- `Pause`, `Resume` i `Stop` mijenjaju stanje workeru.
- Privremene greške (npr. 429/5xx) imaju ograničeni exponential backoff; trajne greške ostaju `failed`.
- API nikada ne logira token JSON.

## Compliance

Ovaj alat je namjerno ograničen na ručno odabrane kontakte i ne implementira tehnike za zaobilaženje spam filtera ili provider limita. Koristi ga samo za komunikaciju za koju imaš odgovarajuću osnovu/suglasnost i poštuj pravila svog providera te primjenjive propise.

Aplikacija uključuje lokalnu suppression evidenciju: kontakt možeš označiti kao **Suppress**, nakon čega se ne stavlja u nove kampanje.

## Model baze

- `contacts`: normalizirane adrese + suppression stanje
- `campaigns`: subject, poruka, provider, limit, delay i status
- `campaign_recipients`: snapshot primatelja po kampanji i status slanja
- `send_attempts`: audit/log svakog pokušaja
- `provider_tokens`: lokalni OAuth tokeni
- `settings`: kratkotrajni OAuth state i lokalne postavke

## Test checklist

- [ ] CSV upload
- [ ] XLSX upload
- [ ] osnovna validacija e-maila
- [ ] uklanjanje duplikata
- [ ] ručni unos
- [ ] brisanje kontakta
- [ ] suppression
- [ ] Gmail OAuth
- [ ] Outlook OAuth
- [ ] kreiranje kampanje
- [ ] finalna potvrda
- [ ] testno slanje na vlastitu testnu adresu
- [ ] progress/statistika
- [ ] pause
- [ ] resume
- [ ] stop
- [ ] privremeni 429/5xx retry
- [ ] trajna greška → failed
- [ ] ponovno pokretanje iste kampanje ne šalje već `sent` primatelje
- [ ] blokirana druga aktivna kampanja
- [ ] pregled recipient logova

## Važna napomena za testiranje

Prvi test napravi s 1–3 vlastite/testne adrese i malim `maxMessages`. Provider dnevni limiti i throttling vrijede neovisno o ovoj aplikaciji; aplikacija ih ne pokušava zaobići.
