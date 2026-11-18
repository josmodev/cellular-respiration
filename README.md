# Metabolismekart

Et interaktivt kart over cellerespirasjon og metabolisme i menneskekroppen, laget som studiehjelp i cellebiologi og biokjemi på medisinstudiet.

Kartet skal kunne zoomes og panoreres som et vanlig kart: fra hele cellen med kompartmenter, ned til én metabolsk vei, og videre ned til én enkelt reaksjon med enzym, kofaktorer, regulering og klinikk.

> **Status:** planlegging. Ingen app-kode er skrevet ennå. Denne planen er versjon 1; avsnittet om pensum oppdateres når alle forelesningene er gjennomgått.

## Mål

- Ett sted å se hvordan veiene henger sammen, i stedet for løsrevne figurer fra hver forelesning.
- Aktiv repetisjon rett på kartet, ikke bare et oppslagsverk.
- Innhold som stemmer med det som faktisk foreleses, og som kan etterprøves mot kilde.

## Avklarte valg

| Tema | Valg |
| --- | --- |
| Språk | Norsk bokmål, med engelske/latinske fagtermer og enzymnavn i parentes |
| Kilde | Forelesningene er primærkilde. Lærebok brukes til kontroll og utfylling |
| Omfang | Kjernen først (glykolyse, PDH, sitronsyresyklus, elektrontransportkjede), deretter utvidelse i pensumrekkefølge |
| Repo | Privat på GitHub. Kjøres lokalt inntil videre |
| Hosting | Avgjøres senere. Siden er rent statisk (ingen server), så den kan legges hvor som helst |
| Forelesnings-PDF-er | Ligger lokalt i `SkoleForelesninger/` og sjekkes ikke inn (opphavsrett og størrelse) |

## Funksjoner

**Kartet**
- Tre zoomnivåer: celle → vei → reaksjon. Mer detalj dukker opp jo lenger inn man zoomer.
- Klikk på en metabolitt, et enzym eller en reaksjon for å åpne et detaljpanel. Panelet åpner på «Kjernen» (det du må kunne), med regulering, klinikk og vev i egne faner.
- Fast, håndlagt layout i kjente lærebokformer: glykolysen loddrett i cytosol, sitronsyresyklus som ring i matriks, elektrontransportkjeden i den indre mitokondriemembranen. Plasseringene flytter seg aldri, slik at posisjonen i seg selv blir en huskeknagg.
- Søk med «fly til» og delbare lenker til enkeltreaksjoner.

**Klinikk og hemmere**
- Enzymmangler, sykdommer, gifter og legemidler festet til trinnet de virker på (for eksempel cyanid på kompleks IV, PDH-mangel, tiaminmangel).
- Hemmere tegnes med egen form (T-strek), aldri bare med farge.
- Eget felt for usikkerhet der mekanismen er omdiskutert (for eksempel metformin).

**Regulering og tilstander**
- Bryter for mett / faste / arbeid / hypoksi som viser hvilke veier som er aktive, med en kort begrunnelse for hvert byttepunkt.
- Hormoner (insulin, glukagon, adrenalin) og allosterisk regulering på de regulerte trinnene.
- «Forutsi»-modus: gjett hva som endrer seg før kartet viser det.

**Quiz og repetisjon**
- «Skjul navn»: kartet uten etiketter, klikk for å avsløre og vurder deg selv.
- Flashcards som genereres automatisk fra innholdet, med spredt repetisjon (FSRS).
- Fremdrift lagres i nettleseren, med eksport/import som sikkerhetskopi.

**Energiregnskap og vev**
- Løpende regnskap for ATP, NADH og FADH₂ langs en valgt rute («Følg ett glukosemolekyl»).
- Tallene regnes ut fra støkiometrien i innholdet, de skrives aldri inn for hånd.
- Bryter for P/O-forhold (2,5/1,5 mot 3/2) og for malat-aspartat- mot glyserol-3-fosfat-shuttle, slik at forskjellen mellom 30–32 og 36–38 ATP per glukose blir forklart i stedet for skjult.
- Vevsforskjeller: lever, muskel, hjerne, erytrocytter, fettvev (for eksempel heksokinase mot glukokinase, ingen mitokondrier i erytrocytter).

## Teknologi

| Behov | Valg |
| --- | --- |
| Kjøremiljø | Node 26 (LTS), npm, versjon låst i `.nvmrc` |
| Bygg og rammeverk | Vite 8 + Svelte 5 + TypeScript (`~6.0.3`), ren enkeltsideapp uten SvelteKit |
| Kart | Egen SVG-tegning med `d3-zoom` for panorering og zoom. Ingen grafbibliotek og ingen automatisk layout |
| Innhold | YAML-filer, validert med Zod |
| Repetisjon | `ts-fsrs` |
| Lagring | `localStorage` med versjonert format |
| Test og kvalitet | Vitest (innholdstester), svelte-check, ESLint, Prettier |
| CI | GitHub Actions: lint, typesjekk, test, bygg |

Begrunnelser for de viktigste valgene:

- **Håndlagt SVG i stedet for grafbibliotek.** Biblioteker som React Flow og Cytoscape gir boks-og-pil-diagrammer og kan ikke tegne en gjenkjennelig ring for sitronsyresyklus eller komplekser som sitter i en membran. Ved rundt 500 noder er SVG fortsatt raskt nok og gir skarp tekst.
- **Håndskrevet innhold i stedet for import fra databaser.** Åpne databaser (Reactome, ChEBI, WikiPathways) brukes bare som kryssreferanse for kontroll. KEGG-kart kopieres ikke.
- **TypeScript låses til 6.x** fordi 7.x ennå ikke støttes av lint- og typesjekkverktøyene.

## Innholdsmodell

Alt biokjemisk innhold ligger i datafiler. Ingenting biokjemisk skrives inn i grensesnittkoden. Kartet, detaljpanelene, flashcards, energiregnskapet og tilstandsbryteren er alle visninger av de samme dataene, så en reaksjon skrives og kontrolleres ett sted.

Hovedtyper:

- **Metabolitt** – navn (norsk og engelsk), kompartment.
- **Enzym** – navn, EC-nummer, isoenzymer per vev.
- **Reaksjon** – substrater, produkter og kofaktorer med støkiometri, enzym, reversibel eller irreversibel, regulering, kjernepunkter («må kunne»), kilde, status.
- **Vei** – en ordnet liste av reaksjoner med retning. Reaksjonene eies ikke av veien, så glukoneogenesen gjenbruker de reversible glykolysetrinnene i motsatt retning i stedet for å kopiere dem.
- **Rute** – en gjennomgang på tvers av veier (for eksempel aerob glukose i muskel) som energiregnskapet summeres over.
- **Klinisk notat** – sykdom, gift eller legemiddel, med hvilket trinn det treffer.
- **Aktivitet** – standard per vei for hver tilstand og hvert vev, med unntak bare på byttepunktene (heksokinase/glukokinase, PFK-1, pyruvatkinase, PDH, LDH), hvert med en begrunnelse.
- **Layout** – koordinater, lagret adskilt fra biokjemien. Bare hovedkjeden plasseres for hånd; kofaktorbuer, enzymnavn og kliniske nåler plasseres automatisk.

Modellen bygges ut trinn for trinn. Første versjon har bare metabolitt, enzym, reaksjon, vei, kilde og layout.

## Kvalitetssikring av innhold

Feil på et studiekart blir til feil man pugger, så dette er den viktigste delen av planen.

- Hver innføring har status **utkast** eller **sjekket**. Bare du setter «sjekket», aldri AI-assistenten.
- «Sjekket» krever kilde: forelesning (fil og side) eller lærebok (utgave og kapittel).
- Automatiske tester kontrollerer at alle referanser finnes, at veiene henger sammen trinn for trinn, og at utregnet energiutbytte stemmer med kjente fasitsvar (for eksempel glykolyse netto 2 ATP + 2 NADH; sitronsyresyklus 3 NADH + 1 FADH₂ + 1 GTP per acetyl-CoA).
- Tall og begreper følger foreleserens konvensjon som standard. Der den avviker fra nyere lærebøker, vises begge med forklaring.
- En egen side i appen viser hvor mye som er utkast og hvor mye som er sjekket.
- For hver vei genereres en enkel tabell (trinn, enzym, kofaktorer, regulering) som brukes til korrektur mot kilden.

## Mappestruktur (planlagt)

```
content/
  metabolitter.yaml
  enzymer.yaml
  reaksjoner/        én fil per område (glykolyse.yaml, tca.yaml, ...)
  veier/             ordnede trinn med retning
  ruter/             gjennomganger for energiregnskap
  klinikk/
  aktivitet/         tilstander og vev
  kilder.yaml
  layout/            koordinater per vei
src/
  lib/innhold/       skjema (Zod), lasting, validering
  lib/kart/          SVG-tegning, zoom, zoomnivåer
  lib/laering/       flashcards, repetisjon, fremdrift
  lib/energi/        energiregnskap
  komponenter/
tests/               innholds- og fasittester
docs/
  masterplan.md      skisse av hele det endelige kartet med reserverte områder
  innholdsguide.md   hvordan man skriver og kontrollerer innhold
SkoleForelesninger/  lokalt kildemateriale, ikke i git
```

## Milepæler

Rekkefølgen er lagt slik at siden er nyttig å lese til fra første milepæl. Det er bevisst ingen datoer.

| # | Milepæl | Ferdig når |
| --- | --- | --- |
| M0 | **Repo og verktøy** | Privat repo på GitHub, Vite/Svelte-skjelett kjører lokalt, CI er grønn, `docs/masterplan.md` skisserer hele kartet med plass reservert til senere veier |
| M1 | **Glykolysen som kart** | Alle ti trinn pluss laktatdehydrogenase ligger som validerte data; kartet kan zoomes og klikkes; detaljpanel virker; «Skjul navn» virker; korrekturtabell genereres |
| M2 | **Repetisjon** | Flashcards genereres fra glykolysen; daglig repetisjonsøkt med FSRS; fremdrift overlever omstart og kan eksporteres |
| M3 | **Hele kjernen** | PDH, sitronsyresyklus og elektrontransportkjeden med ATP-syntase er på kartet; mitokondriets kompartmenter er tegnet; tre zoomnivåer og søk virker |
| M4 | **Klinikk og hemmere** | Kliniske notater for kjernen, hemmere og avkoblere i elektrontransportkjeden, filter per type |
| M5 | **Energiregnskap** | Ruter for aerob og anaerob glukose, løpende regnskap trinn for trinn, brytere for P/O-forhold og shuttle, fasittester er grønne |
| M6 | **Regulering, tilstander og vev** | Tilstandsbryter og vevsvelger endrer kartet, med begrunnelse på hvert byttepunkt; «Forutsi»-modus |
| M7 | **Utvidelse, én vei om gangen** | Se rekkefølgen under. Hver vei er ferdig når innhold, layout, aktivitet, klinikk, tester og egen gjennomgang er på plass |
| M8 | **Hosting og finpuss** | Valgt vert, automatisk publisering, mobiltilpasning |

### Rekkefølge for utvidelse (M7)

Følger det som allerede er forelest (uke 14), deretter resten:

1. Glukoneogenese, med Cori-syklus
2. Glykogenmetabolisme
3. Pentosefosfatveien
4. β-oksidasjon og ketogenese
5. NADH-shuttlene (malat-aspartat, glyserol-3-fosfat)
6. Senere, når det foreleses: fettsyresyntese, aminosyrekatabolisme, ureasyklus, fruktose/galaktose, etanol

## Pensum (forelesninger hittil)

| Uke | Tema |
| --- | --- |
| 11 | Membraner, membrantransport, cellens avgrensning og ekstracellulært miljø, metabolske acidoser |
| 12 | Proteiner, termodynamikk, enzymer, enzymkinetikk, enzymregulering |
| 13 | Cellulær energi og ATP, oversikt over metabolismen, glykolyse, sitronsyresyklus |
| 14 | Elektrontransportkjeden, glukoneogenese, glykogenmetabolisme, pentosefosfatveien, β-oksidasjon og ketogenese, vesikkeltransport |

Tabellen er foreløpig laget ut fra filnavnene. Den erstattes av et pensumkart med læringsmål, foreleserens tall og begreper, og eksamensrelevante punkter når alle forelesningene er lest gjennom.

Støttetemaene fra uke 11 og 12 (transportører, termodynamikk, kinetikk, regulering) får ikke egne kart, men knyttes til stedene på kartet der de gjelder, for eksempel GLUT-transportører ved glukoseopptak og ΔG ved de irreversible trinnene.

## Åpne spørsmål

- Hosting: hvor skal siden ligge, og skal den være åpen for andre?
- Skal medstudenter kunne bruke den? Det påvirker om forelesningshenvisninger kan vises.
- Hvilken lærebok brukes som kontrollkilde ved siden av forelesningene?

## Komme i gang

Kommer i M0, når app-skjelettet er satt opp.
