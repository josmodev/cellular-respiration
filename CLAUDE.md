# Metabolismekart

Interaktivt kart over cellerespirasjon og metabolisme, studiehjelp for MED1100 (UiO). Planen står i docs/prosjekt.md.

## Kommandoer

- `npm run dev` – start lokalt
- `npm run check` – lint, typesjekk, test og bygg. Skal være grønn før arbeid regnes som ferdig.
- `npm run format` – Prettier

## Regler for innhold

- Alt biokjemisk innhold ligger i YAML under `content/`. Ingen biokjemiske fakta i grensesnittkode.
- Nytt innhold har kilde i `review.sources`. Innholdet har ingen kontrollstatus (utkast/sjekket); studenten sier fra når noe skal rettes.
- Forelesningene er primærkilde. Der lærebok og forelesning er uenige, følg forelesningen og før avviket i et notat.
- Dikt aldri opp kilder, sidetall, EC-numre, database-id-er eller tall. Er du usikker, utelat feltet.
- Energitall (ATP, NADH, FADH₂) skrives aldri inn for hånd; de regnes ut fra støkiometrien.
- Ikke presenter noe som forelesningsstoff når det ikke står i forelesningene. Merk det som tillegg.

## Språk og navn

- Tekst og grensesnitt på norsk bokmål, med engelske/latinske fagtermer i parentes. Desimalkomma i norsk tekst.
- Id-er, skjemanøkler og kode på engelsk (kebab-case for id-er). En id endres aldri etter at den er tatt i bruk.
- «Uke N» betyr moduluke i blokken, ikke kalenderuke.

## Forelesningsmateriale

- `SkoleForelesninger/` er opphavsrettsbeskyttet, kun lokalt og ignorert av git. Sjekk det aldri inn, og kopier ikke lengre tekst eller figurer derfra. Skriv forklaringer med egne ord og tegn figurer på nytt.
- Unntak: bilder av ekte snitt (`content/micrographs/`) ligger i `public/micrographs/`, i git og på den publiserte siden. Studenten har bestemt det og styrer selv tilgangen til siden. Lenkene til de digitale snittene har en tilgangsnøkkel og skal fortsatt aldri i git eller i et bygg.
- Nye forelesninger legges i `SkoleForelesninger/Uke N/`.

## Git

- Når arbeidet er ferdig og `npm run check` er grønn: commit på en egen gren, push, åpne en pull request og merge til `main`, uten å spørre først.
