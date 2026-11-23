# Synkronisering mellom enheter

Fremdriften i Øv kan holdes lik på flere enheter (mobil, PC, nettbrett) uten innlogging.
En «bruker» er et navn og en **synkkode** som siden lager, for eksempel
`lampe-skog-tavle-ost-42` (fire ord og to sifre). På en ny enhet skriver man koden én gang,
eller åpner lenken `…/#/ov?synk=<kode>`. Det finnes ingen passord og ingen e-post: **alle som
har koden, kan se og endre fremdriften.**

Uten tjenerdelen (lokal `npm run dev`, eller publisert uten Worker og KV) står det bare
«Synkronisering er ikke satt opp her» på Øv-siden, og alt annet virker som før. En lenke med
kode sendes da ingen steder; koden tas ut av adressen og glemmes.

## Slik virker det

```
nettleser (Øv)                          Cloudflare
──────────────                          ──────────
localStorage                            Worker «cellular-respiration»
  metabolismekart:ov      ← fletting →    /api/sync/*  (worker/handle.ts)
  metabolismekart:synk                     │
  metabolismekart:ov:for-synk…             ▼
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
  | `POST /api/sync/users`      | `{ name, data? }`                   | `201 { name, code, rev, updatedAt }`                  |
  | `GET /api/sync/progress`    | `Authorization: Bearer <kode>`      | `{ name, rev, updatedAt, data }` eller 404            |
  | `PUT /api/sync/progress`    | kode, `If-Match: <rev>`, `{ data }` | `{ rev, updatedAt }`, eller 409 med tjenerens versjon |
  | `DELETE /api/sync/progress` | kode                                | `{ ok: true }` eller 404                              |

  Feil svarer med `{ error: '<kode>', message: '<norsk tekst>' }`, og siden viser teksten.
  `POST /api/sync/users` tar med fremdriften på enheten som lager brukeren (`data`), så
  brukeren lagres med én KV-skriving og ingen GET/PUT trengs rett etterpå.

- **Siden** (`src/quiz/syncEngine.ts`, speilet i `src/quiz/sync.svelte.ts`, vist i
  `src/views/SyncPanel.svelte`) bygger på lagringen som fantes fra før
  (`progressSession.ts`).

### Hver runde: hent → flett → send

Hver gang siden synkroniserer, gjør den det samme: **GET** tjenerens versjon, **fletter** den
inn i den lokale (`mergeProgress` i `src/quiz/progressMerge.ts`), og sender (**PUT**) bare
hvis tjeneren mangler noe. Det sendes aldri noe uten at tjenerens versjon er hentet og
flettet inn først. Derfor kan en enhet som er nullstilt eller har importert en gammel fil,
ikke skrive over det som ligger på tjeneren eller er gjort på andre enheter.

Sending går med `If-Match: <rev>`. Endres tjeneren mellom GET og PUT (en annen enhet kom
først), svarer den 409 med sin versjon; siden fletter den inn og prøver igjen, høyst fire
runder. Deretter venter den (30 s, 1 min, 2 min, så hvert 5. minutt).

### Når det synkroniseres

| Hendelse                                  | Hva skjer                                                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| Siden åpnes                               | helsesjekk; er enheten koblet: hent, flett, send det som mangler              |
| Fanen blir synlig igjen                   | hent, flett, send; høyst hvert 5. minutt                                      |
| Det øves igjen etter minst 5 min pause    | hent og flett med en gang (uten å sende), så fanen ser det andre enheter gjør |
| Fremdriften endres i denne fanen          | send 3 min etter siste endring, men høyst 15 min etter første usendte endring |
| Fanen skjules                             | hent, flett og send straks (PUT med `keepalive`)                              |
| Ingenting endret siden sist               | ingen forespørsel i det hele tatt                                             |
| Nettet kommer tilbake                     | prøv igjen                                                                    |
| Uten nett                                 | nytt forsøk etter 30 s, 1 min, 2 min, så hvert 5. minutt                      |
| Tjeneren svarer med HTML eller annet rart | «Tjeneren svarer ikke akkurat nå», prøv igjen senere; enheten står koblet     |
| Cloudflares 429 (gratisgrensen)           | «Tjeneren har nådd gratisgrensen sin for i dag», prøv igjen om 5 min          |
| Workerens 429 (150 lagringer i dag)       | ingen nye forsøk før neste døgn (UTC), eller «Synkroniser nå»                 |
| Brukeren er slettet (404)                 | enheten kobles fra; fremdriften står; meldingen sier hva man kan gjøre        |
| «Synkroniser nå»                          | hent, flett, send                                                             |

**Lukkes fanen** (ikke bare skjules), rekker siden som regel ikke både å hente og sende: en
`keepalive`-forespørsel kan fullføres etter at siden er borte, men svaret på GET kan ikke
leses der. Endringene ligger da trygt lokalt og sendes neste gang siden åpnes. De fleste
nettlesere skjuler fanen før den lukkes, og da sendes det som vanlig.

### To faner

- Bare én fane synkroniserer om gangen: hver runde kjøres under en Web Lock
  (`navigator.locks`, navnet `metabolismekart:synk`). Uten Web Locks (eldre nettlesere)
  kjøres den med en gang; If-Match og 409 hindrer likevel at noe går tapt.
- En endring som kommer fra en annen fane (`storage`-hendelsen), starter ingen sending her:
  fanen som gjorde endringen, sender den. Går tidtakeren likevel, sjekkes det under låsen om
  noe er endret siden sist; har den andre fanen alt sendt, sendes ingenting.

### Importer og Nullstill når enheten er koblet

- **Importer** fletter filen inn i stedet for å erstatte: her og (ved neste sending) hos
  brukeren på tjeneren. Bekreftelsen sier det. Ingenting som er øvd her eller på andre
  enheter, forsvinner. Uten kobling erstatter import som før.
- **Nullstill** gir et uttrykkelig valg:
  - _Koble fra og nullstill denne enheten_: det som ikke er sendt, sendes først (kommer det
    ikke frem, nullstilles ingenting), så kobles enheten fra og fremdriften her slettes.
    Brukeren på tjeneren og de andre enhetene står urørt.
  - _Slett fremdriften også på tjeneren_: brukeren slettes på tjeneren, og fremdriften her
    slettes. Andre enheter beholder sin egen kopi, men får beskjed neste gang de
    synkroniserer, og kobles fra.
  - Uten kobling virker Nullstill som før.

### Kopier før fletting

- Før dagens første fletting som endrer fremdriften på enheten, kopieres den til
  `metabolismekart:ov:for-synk:dag:<ÅÅÅÅ-MM-DD>`. Bare de tre siste dagene beholdes; eldre
  kopier _av dette slaget_ slettes. Går kopien ikke, flettes det ikke.
- «Legg til side» (ved bytte av bruker) kopierer til `metabolismekart:ov:for-synk` (nummerert
  `…:2`, `…:3`), med samme mekanisme som de andre sikkerhetskopiene. De slettes aldri, og det
  gjør heller ikke `…:sikkerhetskopi`, `…:v1` eller `…:for-import`.
- KJENT BEGRENSNING: en kopi per dag betyr at en annen fletting senere samme dag ikke får egen
  kopi. Flettingen mister aldri noe, så kopien er bare for å angre en blanding.

### Fletteregelen

Står felt for felt øverst i `src/quiz/progressMerge.ts`. Kort:

| Del                     | Regel                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `results` (dagsforsøk)  | union per dag (samme dag: laveste andel), største `n`, tidligste `full`, seneste `shown` |
| `cards` (FSRS-tilstand) | den nyeste vurderingen vinner (`lastReview`), så flest `reps`, osv.                      |
| `stairs` (trappen)      | tidligste dag et trinn ble bestått, høyeste runde, seneste «sett» og eksempel            |
| `sets` (eksamenssett)   | union, de seks siste; rekkefølgen innen en dag står når én side har alle                 |
| `journey` (reisesvar)   | seneste svar; samme dag med ulikt svar: «Kunne det ikke»                                 |
| `days` (dagsloggen)     | største tall per felt                                                                    |
| `milestones`            | tidligste dag                                                                            |
| `settings`              | **synkes ikke**: pensum, tidsramme, dagsmål o.l. følger enheten                          |

Flettingen er kommutativ, idempotent og absorberende (å flette inn det som alt er med,
endrer ingenting), testet i `tests/progress-merge.test.ts`. Den er også assosiativ, med ett
unntak: rekkefølgen innen en dag i `sets` når flere enheter har ulike resultater samme dag
(se under). Tjeneren samler alt, så alle enheter ender likt.

**Klokke foran.** `mergeProgress(local, remote, now)` klipper tidspunkter og dager som ligger
mer enn ett døgn frem i tid, til `now`, før sammenligningen, og det klippede lagres. En enhet
med klokken stilt et år frem kan da ikke la en vurdering vinne over alle senere ekte
vurderinger, eller fylle historikken med fremtidige dager. KJENT BEGRENSNING: i øyeblikket
flettingen skjer, regnes den klippede vurderingen som «nå» og vinner over ekte vurderinger
som er eldre enn det.

**Eksamenssett.** Et resultat har bare dag, poeng, maks og minutter, ingen id eller
klokkeslett. Derfor:

- To helt like resultater samme dag (på én eller to enheter) blir ett etter første fletting.
- Hvilke seks som beholdes, avgjøres av dag og så tekst. Rekkefølgen innen en dag (den siste
  er «siste resultat» på Øv-siden) står når én side har alle dagens resultater, så én enhet
  som tar et sett to ganger samme dag, viser fortsatt det siste. Har to enheter hver sine
  resultater samme dag, kan det ikke avgjøres hva som kom sist, og de sorteres etter tekst.
- Listen normaliseres også når den bare finnes på én side.

Synkes ikke: innstillingene, reisens posisjon (`kart-reise*`), fargetemaet og alt annet som
hører til enheten.

## Hva som lagres hvor

**I nettleseren**

| Nøkkel                                  | Innhold                                                               |
| --------------------------------------- | --------------------------------------------------------------------- |
| `metabolismekart:ov`                    | fremdriften, som før                                                  |
| `metabolismekart:synk`                  | koden, navnet, siste `rev`, et fingeravtrykk av det som sist var likt |
| `metabolismekart:ov:for-synk:dag:<dag>` | kopi før dagens første fletting (de tre siste dagene)                 |
| `metabolismekart:ov:for-synk[:N]`       | kopi av fremdriften før den ble lagt til side (slettes aldri)         |

Koden står bare under `metabolismekart:synk` og sendes bare i `Authorization`-hodet. Den
fjernes fra adressen straks en lenke er åpnet, og den logges aldri. Etter «Koble fra denne
enheten» glemmes koden; bare et fingeravtrykk av den huskes, så siden kan spørre før
fremdriften til to personer blandes.

**På tjeneren (KV-lageret)**

| Nøkkel                     | Innhold                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `user:<SHA-256 av koden>`  | `{ name, rev, updatedAt, data, day, saves }`; `data` er fremdriften uten innstillinger |
| `limit:users:<ÅÅÅÅ-MM-DD>` | antall nye brukere det døgnet (forsvinner av seg selv etter to døgn)                   |

Koden selv lagres aldri. Navnet er bare til visning; kontrolltegn, retningsstyring
(U+202E o.l.) og nullbreddetegn fjernes. En post som ikke kan leses, gir 503 (siden prøver
igjen), aldri «finnes ikke».

## Grenser

| Grense                 | Verdi                     | Hvorfor                                            |
| ---------------------- | ------------------------- | -------------------------------------------------- |
| Navn                   | 1–40 tegn                 |                                                    |
| Kropp i en forespørsel | 512 kB                    | se målingen under; leses som strøm med tak         |
| Nye brukere            | 20 per døgn (UTC), totalt | vern mot misbruk                                   |
| Lagringer              | 150 per bruker per døgn   | KV på gratisnivået tåler 1 000 skrivinger per døgn |

Kroppen leses som strøm og avbrytes så snart den passerer 512 kB, også når
`Content-Length` mangler eller lyver. Tellerne er enkle og ikke atomiske: mange samtidige
forespørsler kan slippe forbi grensen (kontrollen målte at 200 samtidige `POST` mot det
falske lageret ga 200 brukere). Grensene står i `LIMITS` i `worker/handle.ts`. Se også
regelen for rate limiting under.

**Målt størrelse.** En «full» fremdrift med dagens innhold (582 oppgavenøkler inkludert
radene i «Hva skjer når», alle med seks dagsforsøk og FSRS-tilstand, 400 dager i dagsloggen,
60 temaer, 400 reisesvar og seks resultater i hvert eksamenssett) er **340 kB** som JSON.
En vanlig fremdrift er langt mindre. Vokser innholdet mye, må grensen økes (én konstant).

**Cloudflares gratisnivå** (developers.cloudflare.com, lest 23.11.2026):

- Workers: 100 000 forespørsler per døgn, 10 ms CPU per forespørsel. Statiske filer er
  gratis og ubegrenset og teller ikke.
- KV: 100 000 lesinger, 1 000 skrivinger, 1 000 slettinger og 1 000 listinger per døgn;
  1 GB lagring; høyst én skriving per sekund til samme nøkkel.
- KV er «eventually consistent»: en endring kan bruke opptil 60 sekunder eller mer før den
  er synlig fra andre steder i verden. «Finnes ikke»-svar bufres også en stund.

### KV-budsjettet

Hver PUT er én KV-skriving (tellerne ligger i samme verdi). «Lag bruker» er to (døgntelleren
og brukeren). GET er lesinger og regnes ikke mot skrivegrensen.

**Målt** (`tests/sync-engine.test.ts`, «realistisk økt», med falsk klokke og tidtakere som
går når klokken passerer dem): én time med et svar hvert 20. sekund og en pause på 10
minutter midt i (150 svar) ga **4 PUT = 4 KV-skrivinger** og 5 GET. Til sammenligning ga den
gamle ordningen (60 s, uten utsettelse ved nye svar) rundt 60 skrivinger i timen. I tillegg
kommer én skriving hver gang fanen skjules med usendte endringer.

Regnestykke for en håndfull brukere (anslag, ikke målt i drift):

| Antakelse                                                       | Skrivinger per døgn  |
| --------------------------------------------------------------- | -------------------- |
| 5 brukere × 2 enheter × 3 timer øving × ~5 per time (4 + skjul) | 150                  |
| + 10 fanebytter per bruker med usendte endringer                | 50                   |
| + et par nye brukere (2 skrivinger hver)                        | 4                    |
| **Sum**                                                         | **ca. 200 av 1 000** |

Det tåler altså omtrent fem ganger så mye. Verste tilfelle for én bruker er 150 lagringer
per døgn (grensen); seks brukere som alle når den, ville brukt 900.

## Det du må gjøre i Cloudflare

KV-lageret er **alt opprettet** (trolig med navnet `cellular-respiration-sync`), og id-en står
i `wrangler.jsonc` sammen med Worker-navnet `cellular-respiration`.

### Sjekkliste før første push

Gå gjennom dette i dashbordet før `sync` flettes inn i `main` og pushes:

1. **Deploy-kommando og flagg.** Workers & Pages → `cellular-respiration` → Settings →
   Build: _Build command_ `npm run build`; _Deploy command_ `npx wrangler deploy` **uten
   ekstra flagg**. Står det for eksempel `--assets ./dist` eller `--name …` der i dag, skal
   det bort: nå leser `wrangler deploy` alt fra `wrangler.jsonc`.
2. **Rotmappe.** _Root directory_ skal være roten av repoet (tom eller `/`), der
   `wrangler.jsonc` og `package.json` ligger.
3. **Bygg for andre grener.** Se under Build om bygg for andre grener enn `main`
   (forhåndsversjoner) er slått på. Er det på, lastes en forhåndsversjon av Workeren opp for
   hver push til en annen gren, med samme KV-binding, altså **samme lager som i drift**. Slå
   det av, eller vær klar over at forhåndsversjoner deler brukerne med den ekte siden.
4. **KV-lageret i samme konto.** Storage & Databases → Workers KV: lageret med id
   `18c40e76b08c44dcb0c0f5884d128e44` må ligge i den samme Cloudflare-kontoen som Workeren.
   Ellers feiler deploy på bindingen.
5. **Navnet.** Workers Builds bygger Workeren som er koblet til repoet, og overstyrer
   `name` i `wrangler.jsonc` med navnet på den Workeren (det står en advarsel i byggeloggen
   når de er ulike). Bygget feiler altså ikke av et avvikende navn, men det er greiest at de
   er like: `cellular-respiration`.
6. **Hvor Rollback ligger.** Workers & Pages → `cellular-respiration` → Deployments: hver
   versjon har en meny med _Rollback_. Det ruller tilbake både de statiske filene og
   Workeren, ikke dataene i KV.
7. **Prøv etter deploy:**
   - Byggeloggen skal vise bindingene `env.SYNC` (KV Namespace) og `env.ASSETS`.
   - `https://<din adresse>/api/sync/health` skal svare `{"ok":true}`.
   - Øv-siden skal vise «Lag bruker» og «Koble til en bruker» under «Synkronisering».
   - Lag en bruker på én enhet (helst med litt øving), åpne lenken («Kopier lenke») på en
     annen, og se at fremdriften kommer over. Øv på den andre, skjul fanen, og trykk
     «Synkroniser nå» på den første.
   - Under Workers KV → lageret → KV Pairs skal det stå nøkler `user:…` (aldri selve koden)
     og `limit:users:…`.
   - Går noe galt: _Rollback_ (punkt 6), eller slå av synkroniseringen (under).

### Valgfritt: rate limiting for «Lag bruker»

Grensen på 20 nye brukere per døgn er ikke atomisk (se Grenser). En regel i Cloudflare
stopper massevis av forespørsler før de når Workeren og KV:

Security → WAF → Rate limiting rules → Create rule:

- _If incoming requests match_: URI Path equals `/api/sync/users` **and** Request Method
  equals `POST`.
- _With the same characteristics_: IP.
- _When rate exceeds_: for eksempel 5 forespørsler per 10 sekunder (gratisplanen har
  begrensede valg for periode og varighet).
- _Then take action_: Block.

Siden viser da «Tjeneren har nådd gratisgrensen …» eller en feil fra tjeneren for den som
blir stoppet; ingen data endres. Regelen legges inn i dashbordet, ikke i `wrangler.jsonc`.

### Et nytt KV-lager senere

1. Storage & Databases → Workers KV → **Create** (eller `npx wrangler kv namespace create
cellular-respiration-sync`).
2. Kopier id-en og sett den inn som `"id"` under `kv_namespaces` i `wrangler.jsonc`. Behold
   `"binding": "SYNC"`; det er navnet koden bruker (`env.SYNC`).
3. Commit og push til `main`. Brukerne i det gamle lageret finnes da ikke lenger for siden;
   enhetene får beskjed om at brukeren er borte og kobles fra, fremdriften står lokalt på hver
   enhet, og en ny bruker kan lages.

Id-en står fast i filen: ved bygg fra GitHub skrives en id Wrangler lager selv, ikke tilbake
til repoet.

### Slå av synkroniseringen

- **Midlertidig:** sett `"run_worker_first": []` i `wrangler.jsonc` og push. Da når ingen
  forespørsel Workeren. Enheter som ikke er koblet, viser «Synkronisering er ikke satt opp
  her»; koblede enheter viser «Tjeneren svarer ikke akkurat nå» og prøver igjen hvert 5.
  minutt (en statisk 404, ingen KV-bruk). Fremdriften på hver enhet og dataene i KV står.
- **Helt:** fjern `main` og `kv_namespaces` fra `wrangler.jsonc` (behold `assets`), push,
  og slett deretter KV-lageret i dashbordet hvis dataene skal bort.
- **Én bruker:** «Slett brukeren på tjeneren» på Øv-siden, eller slett nøkkelen i dashbordet.

## Prøve lokalt

`npm run dev` har ingen tjenerdel; der står det «Synkronisering er ikke satt opp her».

Med Workeren og et lokalt KV-lager (Wrangler lastes ned av `npx` og blir ikke en avhengighet
i prosjektet):

```sh
npm run build
npx wrangler@4 dev        # http://localhost:8787, KV simuleres lokalt i .wrangler/
```

`wrangler dev` bruker det lokale lageret som standard, ikke det ekte i Cloudflare. Åpne siden
i to nettleservinduer (for eksempel ett vanlig og ett privat) for å prøve to «enheter».
`.wrangler/` er i `.gitignore`.

Testene kjører tjenerdelen uten Wrangler, med et falskt KV-lager:
`tests/sync-worker.test.ts` (endepunktene og grensene), `tests/sync-engine.test.ts` (to
enheter og to faner mot håndtereren, med falsk klokke), `tests/progress-merge.test.ts` og
`tests/sync-code.test.ts`.

### Hva som ikke er prøvd mot ekte Cloudflare

Alt over er prøvd med testene og med `wrangler dev` lokalt, **ikke** mot den ekte
Cloudflare-kontoen. Ikke prøvd: Workers Builds med dette oppsettet, at KV-bindingen kobles
til, at `run_worker_first` slipper statiske filer forbi Workeren i drift, hvordan
«eventually consistent» KV oppfører seg mellom to enheter på ulike steder, Cloudflares egne
429-sider ved gratisgrensen, CPU-tiden for en stor PUT på ekte Workers (10 ms-grensen), og
regelen for rate limiting.

## Sikkerhet, kort

- **Koden er nøkkelen.** Den har omtrent 47 bit tilfeldighet (fire ord fra en liste på
  1 073, trukket med `crypto.getRandomValues`, og to sifre: rundt 10^14 koder). Å gjette en
  kode er ikke realistisk innenfor gratiskvoten (100 000 forespørsler per døgn).
- **Den som har koden** (fra en delt lenke, skjermbilde, en lånt enhet), kan lese navnet og
  hele fremdriften, endre den, og slette brukeren. Siden advarer om det både når en bruker
  lages og når en enhet kobles til. Fremdriften på de andre enhetene står likevel lokalt, og
  en ny bruker kan lages. Del lenken bare med deg selv.
- **Den som bare kjenner nettadressen**, kan lage nye brukere (høyst 20 per døgn til
  sammen, men tellerne er ikke atomiske; se rate limiting over) og bruke av Worker-kvoten med
  forespørsler mot `/api`. Over gratisgrensen svarer Cloudflare med feil på `/api/*`, men de
  statiske filene virker fortsatt. Ingen kan liste brukere eller lese andres fremdrift uten
  koden.
- Ingen CORS-åpning: forespørsler fra andre nettsider avvises (`Origin` sjekkes, og JSON-
  kroppen krever en forhåndssjekk som ikke besvares).

**Kjente begrensninger (dokumentert, ikke rettet):**

- KV-nøkkelen er SHA-256 av koden **uten salt**. Med 47 bit er det ikke realistisk å gå
  baklengs fra nøkkelen til koden, men den som får lese KV-lageret (kontoen), kunne prøve
  kandidater raskt. Et salt i Workeren ville ikke hjulpet mot den som har kontoen.
- **CPU:** en PUT leser og parser hele kroppen (opptil 512 kB) som JSON. Det er ikke målt på
  ekte Workers; i Node på en utviklermaskin tok en PUT 4,6 ms (median) for 340 kB og 6,9 ms
  for 500 kB, veggtid, altså nær gratisgrensen på 10 ms CPU. Blir det et problem, er det første tegn feil på store PUT.
- En gyldig, men ondsinnet verdi fra den som har koden (for eksempel trinn bestått år 2000
  eller tusenvis av oppgaver i dagsloggen), flettes inn som all annen fremdrift. Koden er
  nøkkelen; den som har den, kan endre fremdriften.
