<div align="center">

<img src="public/icons/icon-192.png" width="88" alt="">

# Metabolismekart

**Hele cellen på ett kart, og en øvingsplan som viser hva du kan til eksamen.**

Studiehjelp for blokk 2 i MED1100 ved Universitetet i Oslo

[Åpne kartet](https://cellular-respiration.josmoft.workers.dev/) · [Prosjektplan](docs/prosjekt.md) · [Innholdsguide](docs/innholdsguide.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/lyset-mork.png">
  <img src="docs/bilder/lyset.png" alt="Lyset: en celle der stedene du kan, lyser, med dagens plan til venstre og eksamenspoeng til høyre">
</picture>

## Lyset

Hvert sted i cellen er et emne på eksamen. Svarer du riktig, tennes det. Glemmer du, blekner det. Planen setter stedene med flest poeng å hente først.

## Kartet

Zoom fra hele cellen til én vei, og videre inn til én reaksjon.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/kart-mork.png">
  <img src="docs/bilder/kart.png" alt="Kartet over hele cellen, med cellekjerne, cytosol og mitokondrie">
</picture>

## Mer å utforske

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/bilder/reaksjon.png" alt="Fosfofruktokinase-1 på kartet, med regulering og regnskap i et panel">
      <br><b>Reaksjonene</b><br>Enzym, regulering og regnskap for hvert trinn.
    </td>
    <td width="50%" valign="top">
      <img src="docs/bilder/reise.png" alt="Reisen gjennom glykolysen, med spørsmål om neste enzym">
      <br><b>Reisen</b><br>Du er molekylet, og enzymene er porter på veien.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/bilder/vev.png" alt="Pseudolagdelt epitel som tegning og som ekte snitt">
      <br><b>Vevet</b><br>Tegninger side om side med ekte snitt.
    </td>
    <td width="50%" valign="top">
      <img src="docs/bilder/kinetikk.png" alt="Michaelis–Menten- og Lineweaver–Burk-kurver med glidebrytere">
      <br><b>Kinetikken</b><br>Kurver du kan justere, og oppgaver med nye tall hver gang.
    </td>
  </tr>
</table>

## Kom i gang

Krever Node 26 eller nyere.

```sh
npm install
npm run dev
```

`npm run check` kjører lint, typesjekk, tester og bygg.

## Slik er det laget

Bygget med Svelte, TypeScript og Vite, og publisert på Cloudflare Workers. Alt faglig innhold ligger som YAML i [`content/`](content) og følger forelesningene. Energitallene regnes ut fra støkiometrien.

| Dokument                                       | Handler om                         |
| ---------------------------------------------- | ---------------------------------- |
| [Prosjektplan](docs/prosjekt.md)               | Funksjoner, valg, pensum og status |
| [Innholdsguide](docs/innholdsguide.md)         | Hvordan innhold skrives            |
| [Masterplan](docs/masterplan.md)               | Plasseringen av veiene på kartet   |
| [Proteinstrukturer](docs/proteinstrukturer.md) | 3D-visningen av enzymene           |
| [Synkronisering](docs/synkronisering.md)       | Samme fremdrift på flere enheter   |

<sub>Fremdriften på bildene er et eksempel.</sub>
