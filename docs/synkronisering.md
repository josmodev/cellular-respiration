# Synkronisering mellom enheter

Øvingsprogresjonen kan holdes lik på flere enheter (mobil, PC, nettbrett) uten innlogging.
En «bruker» er et navn og en **synkkode** som siden lager, for eksempel
`lampe-skog-tavle-ost-42` (fire ord og to sifre). På en ny enhet skriver man koden én gang,
eller åpner lenken `…/#/ov?synk=<kode>`. Det finnes ingen passord og ingen e-post: **alle som
har koden, kan se og endre progresjonen.**

Uten tjenerdelen (lokal `npm run dev`, eller publisert uten Worker og KV) står det bare
«Synkronisering er ikke satt opp her» på Øv-siden, og alt annet virker som før.

## Slik virker det

```
nettleser (Øv)                          Cloudflare
──────────────                          ──────────
localStorage                            Worker «cellular-respiration»
  metabolismekart:ov      ← fletting →    /api/sync/*  (worker/handle.ts)
  metabolismekart:synk                     │
  metabolismekart:ov:for-synk              ▼
                                         KV-lager (binding SYNC)
                                           user:<SHA-256 av koden> → { name, rev, updatedAt, data, … }
```

- **Siden** er den samme statiske siden som før (`dist/`). Bare forespørsler til `/api/*`
  kjører Workeren (`assets.run_worker_first` i `wrangler.jsonc`); alle andre filer serveres
  direkte som statiske filer, uten å bruke av gratiskvoten for Workers.
- **Workeren** (`worker/index.ts` → `worker/handle.ts`) har fem endepunkter:

  | Metode og sti               | Inn                                 | Ut                                                    |
  | --------------------------- | ----------------------------------- | ----------------------------------------------------- |
  | `GET /api/sync/health`      |                                     | `{ ok: true }`                                        |
  | `POST /api/sync/users`      | `{ name }`                          | `201 { name, code }`                                  |
  | `GET /api/sync/progress`    | `Authorization: Bearer <kode>`      | `{ name, rev, updatedAt, data }` eller 404            |
  | `PUT /api/sync/progress`    | kode, `If-Match: <rev>`, `{ data }` | `{ rev, updatedAt }`, eller 409 med tjenerens versjon |
  | `DELETE /api/sync/progress` | kode                                | `{ ok: true }` eller 404                              |

  Feil svarer med `{ error: '<kode>', message: '<norsk tekst>' }`, og siden viser teksten.

- **Siden** (`src/quiz/syncEngine.ts`, speilet i `src/quiz/sync.svelte.ts`, vist i
  `src/views/SyncPanel.svelte`) bygger på lagringen som fantes fra før
  (`progressSession.ts`): den henter tjenerens versjon, **fletter** den inn i den lokale
  (`src/quiz/progressMerge.ts`) og sender resultatet tilbake. Den overskriver aldri.

### Når det synkroniseres

| Hendelse                     | Hva skjer                                                        |
| ---------------------------- | ---------------------------------------------------------------- |
| Siden åpnes                  | helsesjekk; er enheten koblet: hent, flett, send det som mangler |
| Fanen blir synlig igjen      | hent og flett, høyst hvert 5. minutt                             |
| Fremdriften endres           | send etter 60 s (tidtakeren startes ikke på nytt ved hvert svar) |
| Fanen skjules / siden lukkes | send straks, med `fetch(…, { keepalive: true })`                 |
| Nettet kommer tilbake        | prøv igjen                                                       |
| Uten nett                    | nytt forsøk etter 30 s, 1 min, 2 min, så hvert 5. minutt         |
| «Synkroniser nå»             | hent, flett, send                                                |

Sending går med `If-Match: <rev>`. Har en annen enhet lagret i mellomtiden, svarer tjeneren
409 med sin versjon; siden fletter den inn og prøver igjen (høyst fire runder).

Første gang en enhet fletter med en bruker, kopieres den lokale progresjonen først til
`metabolismekart:ov:for-synk` (nummerert `…:2`, `…:3` hvis noe alt ligger der, med samme
mekanisme som de andre sikkerhetskopiene). Går ikke kopien, flettes det ikke.

### Fletteregelen

Står felt for felt øverst i `src/quiz/progressMerge.ts`. Kort:

| Del                     | Regel                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `results` (dagsforsøk)  | union per dag (samme dag: laveste andel), største `n`, tidligste `full`, seneste `shown` |
| `cards` (FSRS-tilstand) | den nyeste vurderingen vinner (`lastReview`), så flest `reps`, osv.                      |
| `stairs` (trappen)      | tidligste dag et trinn ble bestått, høyeste runde, seneste «sett» og eksempel            |
| `sets` (eksamenssett)   | union av resultatene, like resultater én gang, de seks siste                             |
| `journey` (reisesvar)   | seneste svar; samme dag med ulikt svar: «Kunne det ikke»                                 |
| `days` (dagsloggen)     | største tall per felt                                                                    |
| `milestones`            | tidligste dag                                                                            |
| `settings`              | **synkes ikke**: pensum, tidsramme, dagsmål o.l. følger enheten                          |

Flettingen er kommutativ og idempotent (testet i `tests/progress-merge.test.ts`), så det
spiller ingen rolle hvilken enhet som synkroniserer først, eller hvor mange ganger.

Synkes ikke: innstillingene, reisens posisjon (`kart-reise*`), fargetemaet og alt annet som
hører til enheten.

## Hva som lagres hvor

**I nettleseren**

| Nøkkel                            | Innhold                                                                   |
| --------------------------------- | ------------------------------------------------------------------------- |
| `metabolismekart:ov`              | progresjonen, som før                                                     |
| `metabolismekart:synk`            | koden, navnet, siste `rev`, et fingeravtrykk av det som sist var likt     |
| `metabolismekart:ov:for-synk[:N]` | kopi av progresjonen før første fletting, eller før den ble lagt til side |

Koden står bare under `metabolismekart:synk` og sendes bare i `Authorization`-hodet. Den
fjernes fra adressen straks en lenke er åpnet, og den logges aldri. Etter «Koble fra denne
enheten» glemmes koden; bare et fingeravtrykk av den huskes, så siden kan spørre før
progresjonen til to personer blandes.

**På tjeneren (KV-lageret)**

| Nøkkel                     | Innhold                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `user:<SHA-256 av koden>`  | `{ name, rev, updatedAt, data, day, saves }`; `data` er progresjonen uten innstillinger |
| `limit:users:<ÅÅÅÅ-MM-DD>` | antall nye brukere det døgnet (forsvinner av seg selv etter to døgn)                    |

Koden selv lagres aldri. Navnet er bare til visning.

## Grenser

| Grense                 | Verdi                     | Hvorfor                                                  |
| ---------------------- | ------------------------- | -------------------------------------------------------- |
| Navn                   | 1–40 tegn                 |                                                          |
| Kropp i en forespørsel | 512 kB                    | se målingen under                                        |
| Nye brukere            | 20 per døgn (UTC), totalt | vern mot misbruk                                         |
| Lagringer              | 300 per bruker per døgn   | KV på gratisnivået tåler 1000 skrivinger per døgn totalt |

Tellerne er enkle og ikke atomiske; to forespørsler i samme øyeblikk kan slippe gjennom én
for mye. Grensene står i `LIMITS` i `worker/handle.ts`.

**Målt størrelse.** En «full» progresjon med dagens innhold (582 oppgavenøkler inkludert
radene i «Hva skjer når», alle med seks dagsforsøk og FSRS-tilstand, 400 dager i dagsloggen,
60 temaer, 400 reisesvar og seks resultater i hvert eksamenssett) er **340 kB** som JSON.
En vanlig progresjon er langt mindre. 512 kB gir halvannen gang margin over det mettede
tilfellet. Vokser innholdet mye (flere moduluker), må grensen økes (én konstant).

**Cloudflares gratisnivå** (developers.cloudflare.com, lest 23.11.2026):

- Workers: 100 000 forespørsler per døgn, 10 ms CPU per forespørsel. Statiske filer er
  gratis og ubegrenset og teller ikke.
- KV: 100 000 lesinger, 1 000 skrivinger, 1 000 slettinger og 1 000 listinger per døgn;
  1 GB lagring; høyst én skriving per sekund til samme nøkkel.
- KV er «eventually consistent»: en endring kan bruke opptil 60 sekunder eller mer før den
  er synlig fra andre steder i verden. To enheter på samme sted ser den som regel med en gang.

Hver lagring er én KV-skriving (tellerne ligger i samme verdi). Med 60 s utsettelse gir en
times sammenhengende øving høyst omtrent 60 skrivinger; en håndfull brukere holder seg godt
under 1 000 per døgn.

## Det du må gjøre i Cloudflare

KV-lageret er **alt opprettet** (trolig med navnet `cellular-respiration-sync`), og id-en står
i `wrangler.jsonc` sammen med Worker-navnet `cellular-respiration`. Det som gjenstår:

1. **Sjekk byggeoppsettet.** Workers & Pages → `cellular-respiration` → Settings → Build:
   - _Build command_: `npm run build` (som i dag).
   - _Deploy command_: `npx wrangler deploy`, **uten ekstra flagg**. Står det noe som
     `--assets ./dist` der i dag, skal det bort: nå leser `wrangler deploy` oppsettet fra
     `wrangler.jsonc` i repoet.
   - _Root directory_: roten av repoet (tom eller `/`).
2. **Flett grenen `sync` inn i `main` og push.** Workers Builds bygger siden og kjører
   `npx wrangler deploy`, som laster opp både de statiske filene og Workeren og kobler
   KV-lageret til som `SYNC`. Navnet i `wrangler.jsonc` må være det samme som Workerens navn
   i dashbordet, ellers feiler bygget med «The name in your Wrangler configuration file … must
   match the name of your Worker».
3. **Sjekk at det virker.**
   - Byggeloggen (Deployments) skal vise bindingene `env.SYNC` (KV Namespace) og
     `env.ASSETS`.
   - Åpne `/api/sync/health` på workers.dev-adressen din: svaret skal være `{"ok":true}`.
   - Øv-siden skal vise «Lag bruker» og «Koble til en bruker» under «Synkronisering».
   - Lag en bruker på én enhet, åpne lenken («Kopier lenke») på en annen, og se at
     progresjonen kommer over.
4. Under Workers KV → `cellular-respiration-sync` → KV Pairs ser du nøklene `user:…`
   (aldri selve koden) og `limit:users:…`.

### Et nytt KV-lager senere

Trengs et nytt lager (for eksempel for å starte helt på nytt):

1. Storage & Databases → Workers KV → **Create** (eller `npx wrangler kv namespace create
cellular-respiration-sync`).
2. Kopier id-en og sett den inn som `"id"` under `kv_namespaces` i `wrangler.jsonc`. Behold
   `"binding": "SYNC"`; det er navnet koden bruker (`env.SYNC`).
3. Commit og push til `main`. Brukerne i det gamle lageret finnes da ikke lenger for siden;
   progresjonen står likevel lokalt på hver enhet, og en ny bruker kan lages.

Wrangler kan i nyere versjoner opprette et lager selv når `id` mangler, men ved bygg fra
GitHub skrives id-en ikke tilbake til repoet, og dokumentasjonen sier ikke om neste bygg
gjenbruker det samme lageret. Derfor står id-en fast i filen.

### Slå av synkroniseringen

- **Midlertidig:** sett `"run_worker_first": []` i `wrangler.jsonc` og push. Da når ingen
  forespørsel Workeren, `/api/sync/health` svarer ikke, og Øv-siden viser «Synkronisering er
  ikke satt opp her». Progresjonen på hver enhet står, og dataene i KV står urørt.
- **Helt:** fjern `main` og `kv_namespaces` fra `wrangler.jsonc` (behold `assets`), push,
  og slett deretter KV-lageret i dashbordet hvis dataene skal bort.
- **Én bruker:** «Slett brukeren på tjeneren» på Øv-siden, eller slett nøkkelen i dashbordet.

## Prøve lokalt

`npm run dev` har ingen tjenerdel; der står det «Synkronisering er ikke satt opp her».

Med Workeren og et lokalt KV-lager (Wrangler lastes ned av `npx` og blir ikke en avhengighet
i prosjektet):

```sh
npm run build
npx wrangler dev          # http://localhost:8787, KV simuleres lokalt i .wrangler/
```

`wrangler dev` bruker det lokale lageret som standard, ikke det ekte i Cloudflare. Åpne siden
i to nettleservinduer (for eksempel ett vanlig og ett privat) for å prøve to «enheter».
`.wrangler/` er i `.gitignore`.

Testene kjører tjenerdelen uten Wrangler, med et falskt KV-lager:
`tests/sync-worker.test.ts` (endepunktene og grensene), `tests/sync-engine.test.ts` (to
enheter mot håndtereren), `tests/progress-merge.test.ts` og `tests/sync-code.test.ts`.

## Sikkerhet, kort

- **Koden er nøkkelen.** Den har omtrent 47 bit tilfeldighet (fire ord fra en liste på over
  1 000, kryptografisk trukket, og to sifre: rundt 10^14 koder). Å gjette en kode er ikke
  realistisk innenfor gratiskvoten (100 000 forespørsler per døgn).
- **Den som har koden** (fra en delt lenke, skjermbilde, en lånt enhet), kan lese navnet og
  hele progresjonen, endre den, og slette brukeren. Progresjonen på de andre enhetene står
  likevel lokalt, og en ny bruker kan lages. Del lenken bare med deg selv.
- **Den som bare kjenner nettadressen**, kan lage nye brukere (høyst 20 per døgn til
  sammen; det kan sperre nye brukere resten av døgnet) og bruke av Worker-kvoten med
  forespørsler mot `/api`. Over gratisgrensen svarer Cloudflare med feil på `/api/*`, men de
  statiske filene virker fortsatt. Ingen kan liste brukere eller lese andres progresjon uten
  koden.
- Ingen CORS-åpning: forespørsler fra andre nettsider avvises (`Origin` sjekkes, og JSON-
  kroppen krever en forhåndssjekk som ikke besvares).
