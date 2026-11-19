# Innholdsguide

Hvordan man skriver og kontrollerer innhold til Metabolismekart. Alt biokjemisk ligger i YAML-filer under `content/`, strukturformlene ligger i `structures/`, og plasseringen på kartet ligger i `layout/`. Koden i `src/` inneholder ingen biokjemi.

Skjemaet i [`src/model/schema.ts`](../src/model/schema.ts) er fasiten for hvilke felt som finnes. Denne guiden forklarer hvordan de brukes. Strukturformlene har sitt eget skjema i [`src/structure/schema.ts`](../src/structure/schema.ts).

## Grunnregler

1. **Alt nytt innhold er `draft`.** Bare du (studenten) setter `checked`, etter å ha sammenlignet med kilden. AI-assistenten setter aldri `checked`.
2. **Aldri gjett.** Sidetall, EC-nummer, ChEBI- og Reactome-id, gennavn og tallverdier (ΔG°′, Km) skrives bare inn når de er hentet fra en kilde. Er du usikker, utelat feltet. Valgfrie felt fylles aldri med plassholdere.
3. **Egne ord.** Forklaringer skrives med egne ord. Ikke kopier tekst fra forelesningsfoiler eller lærebok. Vis til kilden med id og side.
4. **Tall for energiutbytte skrives ikke for hånd.** ATP, NADH og resten regnes ut fra `participants` i reaksjonene. Det eneste håndskrevne er `net` på veien, og det testes mot utregningen.
5. **Forelesningene er primærkilde.** Der lærebok og forelesning er uenige, følges forelesningen, og avviket føres i `review.note`. Stoff som ikke står i forelesningene, merkes som tillegg i `review.note` og ikke med en forelesning som kilde.
6. **En id endres aldri** etter at den er tatt i bruk. Lenker, layout og senere repetisjonskort henger på id-en. Vil du ha et annet navn, endre `name` eller legg til et alias.
7. Kjør `npm run check` før du regner deg som ferdig. Feilmeldingene sier hvilken fil, hvilken innføring og hvilket felt som er galt.

## Hvor ting ligger

Plasseringen bestemmer hvilken type filen leses som. En fil et annet sted under `content/` eller `layout/` gir feil.

| Plassering                                                    | Innhold                                  | Form       |
| ------------------------------------------------------------- | ---------------------------------------- | ---------- |
| `content/sources.yaml` eller `content/sources/*.yaml`         | Kilder (forelesninger, lærebok)          | liste      |
| `content/compartments.yaml`                                   | Kompartmenter                            | liste      |
| `content/metabolites.yaml` eller `content/metabolites/*.yaml` | Metabolitter, også ATP, NADH og hormoner | liste      |
| `content/enzymes.yaml` eller `content/enzymes/*.yaml`         | Enzymer                                  | liste      |
| `content/reactions.yaml` eller `content/reactions/*.yaml`     | Reaksjoner                               | liste      |
| `content/pathways.yaml` eller `content/pathways/*.yaml`       | Veier (ordnede trinn)                    | liste      |
| `layout/world.yaml`                                           | Verdens størrelse, kompartmentformer     | ett objekt |
| `layout/<vei-id>.yaml`                                        | Plassering av én vei                     | ett objekt |
| `structures/<metabolitt-id>.yaml`                             | Strukturformelen til én metabolitt       | ett objekt |
| `content/concepts/*.yaml`                                     | Begrepskort (se «Kinetikk» under)        | liste      |
| `content/kinetics/modifiers.yaml`                             | Hemmere og aktivatorer                   | liste      |
| `content/kinetics/exercises.yaml`                             | Oppgavemaler til kinetikkøvelsen         | liste      |
| `content/questions/areas.yaml`                                | Områdene i «Øv» (se «Øv» under)          | liste      |
| `content/questions/<navn>.yaml`                               | «Forklar kort»-spørsmål til «Øv»         | liste      |

En listefil er en YAML-liste der hver innføring starter med `- id: ...`. Bruk én fil per område når listen blir lang, for eksempel `content/reactions/glycolysis.yaml` og `content/enzymes/glycolysis.yaml`. Alle metabolitter kan ligge i `content/metabolites.yaml`, siden de deles mellom veier.

Veiene etter glykolysen har én fil per område i hver mappe: `content/pathways/<område>.yaml`, `content/reactions/<område>.yaml`, `content/enzymes/<område>.yaml` og `content/metabolites/<område>.yaml` for stoffer bare det området bruker. Stoffer flere områder deler, står i `content/metabolites/shared-next.yaml`, unntatt dem som er mellomprodukter eller kofaktorer i sitronsyresyklusen: de står i `content/metabolites/tca.yaml` (acetyl-CoA, oksaloacetat, malat, CoA, CO₂, GTP, FAD med flere). Et stoff, et enzym eller en reaksjon har alltid bare én innføring, også når flere veier bruker den: malatdehydrogenase i matriks er én reaksjon for sitronsyresyklusen, malat-aspartat-skyttelen og glukoneogenesen, og suksinatdehydrogenase er ett enzym for trinn 6 i syklusen og kompleks II. En vei som står som `planned` i `content/pathways.yaml`, tas over ved å flytte innføringen til områdets egen fil. Den kan ikke stå begge steder (`duplicate-id`).

## Id-er og navn

**Id-er** er engelske, små bokstaver, tall og bindestrek (kebab-case ASCII): `fructose-6-phosphate`, `1-3-bisphosphoglycerate`, `pfk1`.

- En id må være unik i hele innholdet, også på tvers av typer. En reaksjon og et enzym kan ikke ha samme id.
- Metabolitt: det engelske navnet skrevet ut, med tall og bindestrek i stedet for komma: `fructose-1-6-bisphosphate`, `glyceraldehyde-3-phosphate`. Korte, innarbeidede forkortelser brukes for kofaktorene: `atp`, `adp`, `nad`, `nadh`, `pi`.
- Reaksjon: kort enzymbasert navn, fordi det er dette som står i lenken (`#/r/pfk1`): `hexokinase`, `pfk1`, `pyruvate-kinase`.
- Enzym: reaksjonens id pluss `-enzyme`: `pfk1-enzyme`, `hexokinase-enzyme`.
- Vei: `glycolysis`, `gluconeogenesis`, `tca-cycle`.
- Kilde: `lecture-glycolysis`, `textbook-...`.

**Navn** har alltid norsk og engelsk, og kan ha forkortelse og aliaser:

```yaml
name:
  nb: fosfofruktokinase-1
  en: phosphofructokinase-1
  abbr: PFK-1
  aliases: [fosfofruktokinase, PFK]
```

Det vises som «fosfofruktokinase-1 (phosphofructokinase-1, PFK-1)». Aliasene brukes til søk og til å godta svar i quiz.

- Norsk navn skrives med liten forbokstav, slik det står midt i en setning.
- Bruk ett fast norsk hovednavn per stoff, og legg andre skrivemåter i `aliases`.
- Bruk `-at`-formene (laktat, pyruvat, sitrat) og «bisfosfat», ikke «difosfat», for to fosfatgrupper på ulike karbonatomer.
- Bruk ekte tegn for hevet og senket skrift: `NAD⁺`, `H⁺`, `CO₂`, `H₂O`, `Mg²⁺`, `ΔG°′`. Ingen Markdown eller HTML i tekstfeltene.
- Følg foreleserens begreper der de avviker fra læreboka, og legg lærebokas variant som alias.

**Tekstfelt** (`oneLiner`, `mustKnow`, `note`, `explanation` og liknende) er norsk bokmål i ren tekst. Engelske fagtermer settes i parentes første gang de trengs: «substratnivåfosforylering (substrate-level phosphorylation)».

## Anførselstegn i YAML

De fleste tekster kan stå uten anførselstegn. Disse tilfellene må ha det, ellers leses de feil:

| Tilfelle                                                  | Feil                              | Riktig                              |
| --------------------------------------------------------- | --------------------------------- | ----------------------------------- |
| Komma inne i `{ ... }` eller `[ ... ]`                    | `{ nb: fruktose-1,6-bisfosfat }`  | `{ nb: 'fruktose-1,6-bisfosfat' }`  |
| Kolon fulgt av mellomrom                                  | `note: Merk: gjelder lever`       | `note: 'Merk: gjelder lever'`       |
| Mellomrom fulgt av `#` (resten blir en kommentar)         | `note: trinn #3 er irreversibelt` | `note: 'trinn #3 er irreversibelt'` |
| Tekst som ser ut som et tall                              | `loc: 16`                         | `loc: 's. 16'`                      |
| Tekst som starter med `[ { * & ! > \| ' " % @` eller `- ` | `note: [sic]`                     | `note: '[sic]'`                     |

Andre ting å vite:

- EC-nummer, datoer og andre verdier som består av tall og punktum eller bindestrek, skrives alltid i anførselstegn: `checkedOn: '2026-11-20'`.
- Sant og usant skrives `true` og `false`. `yes` og `no` er vanlig tekst og blir avvist der skjemaet venter sant/usant.
- «Ingen verdi» skrives `null` (brukes bare for `enzyme: null` på en spontan reaksjon). Valgfrie felt uten verdi utelates helt.
- En apostrof inne i enkle anførselstegn dobles: `'Lippincott''s'`.
- Lang tekst skrives med `>-`, som slår linjene sammen til ett avsnitt og gjør anførselstegn unødvendig:

  ```yaml
  oneLiner: >-
    Fruktose-6-fosfat får en fosfatgruppe til fra ATP. Merk: trinnet er irreversibelt,
    og det er her glykolysen først og fremst reguleres.
  ```

- Den korte formen `{ ... }` passer for små innføringer på én linje. Skriv den lange formen med innrykk når innføringen har tekst med komma.
- En feilstavet nøkkel gir feil («Ukjent nøkkel»). Det samme gjør et glemt anførselstegn rundt et komma, fordi resten av teksten da blir lest som en ny, ukjent nøkkel.

## Typene

Felt merket med stjerne er påkrevd. Alt annet kan utelates.

### Kilde (`content/sources.yaml`)

```yaml
- id: lecture-glycolysis # *
  kind: lecture # * textbook | lecture | article | guideline | database
  citation: >- # * forelesningstittel + moduluke, eller forfatter, tittel, utgave og år
    Forelesning «Glykolyse / Glycolysis», ...
  short: Forelesning «Glykolyse», uke 13 # kort navn til tabellene i banearket
  note: 'Lokal fil: SkoleForelesninger/Uke 13/glycolysis.pdf (ikke i git).'
```

Forelesnings-PDF-ene ligger bare lokalt og sjekkes aldri inn. Sidetall i `loc` er sidene i PDF-en.

### Kontrollstatus (`review`, på alle innføringer)

```yaml
review:
  status: draft # * draft | checked
  sources: # hvor påstandene er hentet fra eller kan kontrolleres
    - { source: lecture-glycolysis, loc: 's. 16' }
  checkedOn: '2026-11-20' # bare når status er checked
  note: Usikker på om ADP skal med som aktivator.
```

`checked` godtas bare med minst én kilde og `checkedOn`. Et utkast kan gjerne ha kilder allerede: det gjør kontrollen raskere. På kompartmenter og metabolitter kan `review` utelates, og de regnes da som utkast. På enzymer, reaksjoner og veier er `review` påkrevd.

### Kompartment (`content/compartments.yaml`)

```yaml
- id: imm # *
  name: { nb: indre mitokondriemembran, en: inner mitochondrial membrane, abbr: IMM } # *
  kind: membrane # * space | membrane
  separates: [ims, matrix] # bare membraner: [ytre side, indre side]
  parent: cytosol # bare rom: rommet det ligger inni
  organelle: mitochondrion
  review: { status: draft }
```

### Metabolitt (`content/metabolites.yaml`)

```yaml
- id: fructose-6-phosphate # *
  name: { nb: fruktose-6-fosfat, en: fructose 6-phosphate, abbr: F6P } # *
  kind: main # * se under
  carbons: 6 # antall karbonatomer; slår på karbonsjekken
  hub: false # true = tegnes som større knutepunkt
  junctions: # forgreninger til andre veier, tegnes som grå stubber
    - { pathway: pentose-phosphate-pathway, note: Kobles til pentosefosfatveien. }
  review: { status: draft }
```

`kind` bestemmer hvordan stoffet tegnes:

| `kind`             | Bruk                                                                          |
| ------------------ | ----------------------------------------------------------------------------- |
| `main`             | Stasjon på linjen: glukose, pyruvat, mellomproduktene                         |
| `currency`         | Sidebue på reaksjonen: ATP, ADP, NAD⁺, NADH, Pi, CO₂, H₂O                     |
| `ion`              | H⁺ og andre ioner                                                             |
| `electron-carrier` | Koenzym Q, cytokrom c                                                         |
| `regulator-only`   | Finnes bare som regulator, for eksempel fruktose-2,6-bisfosfat                |
| `signal`           | Hormoner og andre signaler som bare står i `regulation.by`: insulin, glukagon |

Stoffer som alltid går i par, får `pairedWith` begge veier. Testene krever da at summen av paret er uendret i hver reaksjon, altså at det dannes én ADP for hver ATP som brukes:

```yaml
- { id: atp, name: { nb: ATP, en: ATP }, kind: currency, pairedWith: adp }
- { id: adp, name: { nb: ADP, en: ADP }, kind: currency, pairedWith: atp }
```

Andre felt: `enzymeBound` (sitter fast på enzymet, tegnes aldri fritt), `cannotCross` (membraner stoffet ikke passerer), `chebi`, `note`.

`arc` gir sidebuen farge på kartet når stoffet er med i den: `arc: energy` (ATP, ADP) gir oransje bue, `arc: redox` (NAD⁺, NADH) gir fiolett. Uten feltet er buen grå. Fargen er bare en hjelp for øyet. Teksten ved buen sier alltid hvilket stoff det er.

### Enzym (`content/enzymes/*.yaml`)

```yaml
- id: pfk1-enzyme # *
  name: { nb: fosfofruktokinase-1, en: phosphofructokinase-1, abbr: PFK-1 } # *
  kind: enzyme # * enzyme | multienzyme-complex | respiratory-complex | transporter | uncoupling-protein
  ec: '...' # EC-nummer, bare hvis det er slått opp; alltid i anførselstegn
  genes: []
  cofactors:
    - name: { nb: ..., en: ... }
      role: metal-ion # coenzyme | prosthetic-group | cosubstrate | metal-ion
      vitamin: B1 # bare for koenzymer som kommer fra et vitamin
  isozymes:
    - id: glucokinase # unik innenfor enzymet
      name: { nb: glukokinase, en: glucokinase, abbr: GK }
      tissues: [liver] # vevs-id-er: liver, skeletal-muscle, heart, brain, erythrocyte, adipose ...
      properties: Hva som skiller denne isoformen (Km, Vmax, regulering).
  subunits: [] # for komplekser: { id, name, cofactors, sharedWith, note }
  note: ...
  review: { status: draft } # *
```

### Reaksjon (`content/reactions/*.yaml`)

En reaksjon eies ikke av en vei. Den skrives én gang, i den retningen den går i den nedbrytende veien, og andre veier kan bruke den baklengs.

```yaml
- id: pfk1 # *
  name: { nb: ..., en: ... } # * hva som skjer, ikke enzymnavnet
  enzyme: pfk1-enzyme # * enzym-id, eller null for en spontan reaksjon
  compartment: cytosol # * der enzymet sitter
  participants: # * minst to
    - { m: fructose-6-phosphate, side: in, role: main }
    - { m: atp, side: in, role: co, n: 1 }
    - ...
  reversible: false # *
  flags: [rate-limiting] # se under
  deltaG0: -18.5 # ΔG°′ i kJ/mol, bare når tallet står i en kilde
  core: # * det som åpnes først i detaljpanelet
    oneLiner: ... # * én til to setninger
    mustKnow: [..., ...] # punktene eksamen spør om
    mnemonic: ... # huskeregel
  explanation: ... # lengre forklaring
  regulation: [...] # se under
  structureChange: { ... } # hva trinnet endrer i strukturformlene, se under
  skipChecks: { which: [pairs], reason: ... } # slår av en automatisk sjekk, med begrunnelse
  review: { status: draft } # *
```

**Deltakere.** `side: in` er substrat og `side: out` er produkt, slik reaksjonen er skrevet. `n` er støkiometrien (standard 1, brøk er lov). `role: main` er stoffene på selve linjen i kartet, og `role: co` er det som tegnes som sidebue (ATP → ADP, NAD⁺ → NADH, Pi, H₂O, H⁺). Det er `main`-stoffene som bestemmer om veien henger sammen fra trinn til trinn.

**Flagg:** `rate-limiting`, `committed`, `substrate-level-phosphorylation`, `oxidative-decarboxylation`, `transport`, `proton-pumping`, `uncoupling`, `anaplerotic`.

**Regulering.** Én innføring per regulator:

```yaml
regulation:
  - by: amp # * metabolitt-id (hormoner er metabolitter med kind: signal)
    effect: activates # * activates | inhibits
    mechanism: allosteric # * allosteric | covalent | induction | repression | product-inhibition
    #   | substrate-availability | sequestration | respiratory-control | indirect
    via: ... # kjeden frem til enzymet, for hormoner
    tissues: [liver] # utelatt = overalt der enzymet finnes
    isozyme: glucokinase # gjelder bare én isoform
    note: Signal om lav energiladning. # * hvorfor, med egne ord
```

Skriv påstander med vev eller isoform når de ikke gjelder overalt.

Bruk `mechanism: indirect` når regulatoren ikke virker på enzymet selv, men endrer mengden av en annen regulator. Insulin og glukagon binder for eksempel ikke til PFK-1: de styrer nivået av fruktose-2,6-bisfosfat, som er den allosteriske effektoren. Skriv kjeden i `via`.

**Utheving i strukturformlene** (`structureChange`). Sier hvilke atomer og bindinger trinnet endrer. Når trinnet er valgt på kartets innerste zoomnivå, lyser de opp på tegningene av substrat og produkt. Detaljpanelet viser de samme tegningene under «Strukturer», med samme utheving og samme karbonnumre (`numbering`), og `note` står under dem.

```yaml
structureChange:
  highlight: # * metabolitt-id → tagger i den metabolittens strukturformel
    glucose: [o6]
    glucose-6-phosphate: [o6, phosphate-6]
  numbering: origin # own (standard) | origin = vis karbonnumrene fra heksosen
  note: OH-gruppen på C6 får fosfatgruppen. # vises under tegningene i panelet
  review: # egen kontrollstatus, uavhengig av reaksjonens
    status: draft
    note: >- # * så lenge uthevingen ikke har kilder (sources)
      Ikke fra forelesning: uthevingen og forklaringen er utledet fra strukturformlene
      og vanlig lærebokkjemi. Sammenlign med forelesningens figur av trinnet.
```

- Metabolittene må være hovedstoffer (`role: main`) i reaksjonen.
- Taggene er de som står på atomene og bindingene i `structures/<metabolitt-id>.yaml`: `c1`–`c6`, `o1`–`o6`, `h1`–`h6`, `hydroxyl`, `carbonyl`, `carboxylate`, `phosphate-1`–`phosphate-6`, `ester`, `acyl-phosphate`, `enol-phosphate`, `enol`, `methyl` og noen til. Hele ordforrådet står øverst i `src/structure/schema.ts`. En tagg som ikke finnes i akkurat den strukturen, gir feil, og feilmeldingen lister taggene som finnes.
- Numrene i taggene er molekylets egne karbonnumre. `c1` i glyseraldehyd-3-fosfat er aldehydkarbonet, selv om det var C4 i fruktosen.
- `highlight` må nevne minst én metabolitt.
- `numbering: origin` brukes der poenget er å følge karbonene fra heksosen (aldolase). Tegningene til trinnet viser da heksosens numre, i parentes der de avviker fra molekylets egne. Numrene står alltid fremme mens trinnet er valgt, både på kartet og i panelet. Alle hovedstoffene må ha opphavsnumre (`origin` på atomene) i strukturformelen, ellers gir det feil (`highlight-no-origin`). Stoffene etter glyseraldehyd-3-fosfat har ingen. Opphavsnumrene på glyseraldehyd-3-fosfat gjelder bare molekylet som kommer rett fra aldolase, så ikke bruk `origin` på trinn 5 og utover.
- Vær heller forsiktig: utelat feltet på en reaksjon der du ikke er sikker på hva som endres. Et trinn uten `structureChange` vises uten utheving.
- Uthevingen er innhold og har egen `review`. Den er utkast til du har sammenlignet tegningene med forelesningen.
- En utheving som ikke er hentet fra forelesningen, er et tillegg og skal si det: `review.note` begynner med «Ikke fra forelesning», og vises nederst i panelet under «Utheving i strukturformlene». Testene krever notatet så lenge `review` ikke har kilder. Når du har funnet trinnet i forelesningen, legger du inn kilden og skriver om eller fjerner notatet.

### Vei (`content/pathways.yaml`)

```yaml
- id: glycolysis # *
  name: { nb: glykolysen, en: glycolysis } # *
  status: active # * active | drafted | planned
  topology: linear # linear (standard) | cycle | branched | spiral
  compartments: [cytosol]
  per: glucose # stoffet ett gjennomløp regnes per
  steps: # ordnet
    - { reaction: hexokinase, phase: Investeringsfasen }
    - ...
    - { reaction: gapdh, times: 2, phase: Utbyttefasen }
    # i en annen vei: samme reaksjon baklengs, med en merknad som bare gjelder der
    # - { reaction: enolase, dir: reverse, times: 2, note: 'Går fra PEP til 2-fosfoglyserat her.' }
  net: { glucose: -1, pyruvate: 2, atp: 2, ... } # håndskrevet, testes mot utregningen
  summary: ...
  regulationSummary: ...
  review: { status: draft } # *
```

- `times` er hvor mange ganger trinnet går per enhet av `per`. Etter spaltingen til to trioser i glykolysen er det 2.
- `dir: reverse` kjører reaksjonen baklengs. Det er bare lov når reaksjonen har `reversible: true`. De irreversible trinnene må omgås med egne reaksjoner.
- `net` har fortegn: forbruk er negativt. Hvert `main`-stoff som ikke går i null, må stå der. Kofaktorer kan stå der, og da må tallet stemme.
- `status: planned` brukes for veier som ikke er bygget ennå, slik at stubber og `junctions` har noe å peke på. En planlagt vei har ingen trinn.
- `status: drafted` brukes når innholdet er skrevet, men veien ikke er tegnet på kartet ennå. Veien har trinn og får alle innholdssjekkene (referanser, sammenheng, par, karbon, nettoregnskap), men trenger verken layoutfil eller reservert område. Den vises i banearket med merket «ikke på kartet ennå», og på kartet ser området dens ut som for en planlagt vei. Når layoutfilen kommer, settes statusen til `active`. En `drafted` vei med layoutfil gir feil (`drafted-has-layout`).
- `topology` sier hvilken form veien har, og dermed hvilken sammenhengssjekk som kjøres. `linear` (standard): hvert trinn bruker et hovedprodukt fra trinnet før. `cycle`: som `linear`, og første trinn må i tillegg bruke et hovedprodukt fra siste trinn, slik at ringen er lukket. `branched` (flere grener eller innganger) og `spiral` (samme runde gjentas på et stadig kortere substrat, som i β-oksidasjonen): ingen sammenhengssjekk. Nettoregnskapet kontrolleres uansett form.
- `note` på et trinn er en merknad som bare gjelder i denne veien, og den vises først i «Må kunnes» i banearket. Bruk den på trinn med `dir: reverse`: tekstene på selve reaksjonen (`core`) er skrevet for retningen reaksjonen står i. Banearket snur ligningen og merker raden «går baklengs her», men teksten snur seg ikke.
- En vei bør ha ett tydelig nettoregnskap. Der to retninger eller to innganger deler enzymer (syntese og nedbrytning, NADH og FADH₂ inn i samme kjede), skrives de som hver sin vei som deler reaksjoner, ikke som én vei der summen ikke betyr noe.

**Transport og reaksjoner i en membran.** Et stoff er samme metabolitt uansett hvor det er. Kompartmentet oppgis på deltakeren med `at`:

```yaml
- id: mitochondrial-pyruvate-carrier
  compartment: imm # der transportøren sitter
  participants:
    - { m: pyruvate, side: in, role: main, at: cytosol }
    - { m: pyruvate, side: out, role: main, at: matrix }
  flags: [transport]
```

- Uten `at` regnes deltakeren som å være i reaksjonens `compartment`. Når `compartment` er en membran, skal derfor hver deltaker ha `at`.
- Protonpumping skrives på samme måte, med `flags: [proton-pumping]`: H⁺ inn med `at: matrix` og H⁺ ut med `at: ims`. Samme stoff kan stå flere ganger på samme side, i ulike kompartmenter.
- Nettoregnskapet (`net`) summerer per metabolitt og ser derfor ikke flyttingen: pyruvat som bare fraktes, går i null. Banearket viser i tillegg «Flyttet mellom kompartmenter (netto)», regnet ut per kompartment. Det er der antall pumpede protoner og nettoen for en skyttel står. Linjen tar bare med stoffer som netto forsvinner i ett kompartment og dukker opp i et annet. Et stoff som bare brukes eller bare dannes flere steder (ATP i både matriks og cytosol), står ikke der.
- Et enzym som finnes i to kompartmenter (malatdehydrogenase i cytosol og i matriks), er to reaksjoner med hver sin id, fordi en reaksjon har ett `compartment`.
- Kompartmenter som ikke er tegnet på kartet ennå (ER), ligger i `content/compartments/shared-next.yaml` uten form i `layout/world.yaml`. Det er lov så lenge bare `drafted` veier bruker dem.

### Layout (`layout/*.yaml`)

Layout er bare geometri og deler kun id-er med innholdet. Koordinater er i verdensenheter med y nedover, og bør ligge på rutenettet (20).

```yaml
# layout/glycolysis.yaml
pathway: glycolysis # *
origin: [1200, 400] # * eneste verdenskoordinat; alt annet er lokalt fra dette punktet
template: { kind: linear, angle: 90, spacing: 160 } # * linear | cycle | membrane-row | free
chain: [glucose, glucose-6-phosphate, ...] # hovedkjeden, plassert av malen
nodes: # overstyring per node, og noder utenfor kjeden
  dihydroxyacetone-phosphate: { beside: glyceraldehyde-3-phosphate, offset: [-240, 0], label: W }
edges: # overstyring per reaksjon
  pfk1: { side: left }
ports: # prikket stubb til en annen vei
  - {
      from: glucose-6-phosphate,
      toPathway: glycogen-metabolism,
      at: [260, 160],
      label: til glykogen,
    }
ghosts: [] # stiplet kopi av en node som er plassert et annet sted
```

En stubb har en åpen pilspiss som viser retningen. Standard er `dir: out` (fører ut fra stasjonen, spissen står i enden). Med `dir: in` fører stubben inn til stasjonen, og spissen står ved stasjonen (`fra blodet`).

Et trinn med to hovedprodukter (spaltingen i glykolysen) tegnes som én linje som deler seg: grenen følger hovedsporet fra substratet og svinger ut etter `forkAt` verdensenheter (standard 135). Trinnummeret står da på den felles delen, like før delingen, og `enzymeAt` gjelder ikke. Et trinn med to hovedsubstrater (acetyl-CoA og oksaloacetat i sitratsyntase) tegnes speilvendt: grenen svinger inn på hovedsporet `forkAt` før produktet, og trinnummeret står på den felles delen etter sammenløpet. `forkBadge` (standard 30) er avstanden fra delingen til trinnummeret. Øk den der grenen løper inn fra samme side som kofaktorbuen står på, så buen får plass etter sammenløpet.

Trinnummeret står på sporet i nivåene «reaksjon» og «atom», der det bærer enzymnavnet og kofaktorbuen. I nivået «vei» er det for trangt mellom stasjonene til både pilhoder og nummer, så der står nummeret ved siden av sporet, på samme side som enzymnavnet (`side`). Blir to nummer stående tett når kartet er zoomet ut, flyttes det ene langs sporet med `enzymeAt` (0 til 1, standard 0,5). Romben på det hastighetsbegrensende trinnet står alltid på sporet.

- `linear`: node nummer i ligger i × `spacing` fra origo langs `angle` (0 = mot høyre, 90 = rett ned).
- `cycle`: nodene fordeles på en sirkel med `radius` rundt origo, fra `startAngle` (−90 = rett opp), med klokken som standard. Mer om ringen under.
- `free`: hver kjedenode må ha `at: [x, y]`.
- En node utenfor kjeden må ha `at` eller `beside` (samme sted som en annen node, pluss `offset`).
- `label` er siden navnet står på: `N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW`. Standard er `E`. `labelOffset: [dx, dy]` finjusterer navnet fra standardplassen på den siden, i etikettenheter (ikke verdensenheter). Bruk det bare der et pilhode ellers står helt inntil navnet, som ved stasjonene på en ring.
- `structure` bestemmer hvor strukturformelen står på innerste zoomnivå (se under). Feltet kan utelates.
- Bare hovedstoffene plasseres. Kofaktorbuer, enzymnavn og merker plasseres automatisk langs kanten. `edges.<reaksjon>.side` velger hvilken side enzymnavnet står på.
- Et stoff plasseres i nøyaktig én layout. En annen vei som bruker samme stoff, tegner kanten sin til den noden, eller legger inn en `ghosts`-kopi.
- Finnes samme stoff i to kompartmenter, får det én node i hvert: `pyruvate` i cytosol (plassert av glykolysen) og `pyruvate@matrix` i matriks. En reaksjon bruker noden i sitt eget kompartment, eller i det deltakeren har i `at`. Finnes ikke den noden, brukes noden uten kompartment. Slik går transporten inn i mitokondriet som én linje fra pyruvat i cytosol til `pyruvate@matrix`.
- `edges.<reaksjon>.via` er knekkpunkter i lokale koordinater. Hjørnene avrundes (radius 60).
- `nameAt: [x, y]` (lokalt) er der veiens navn står på kartet i nivået «vei». Bruk det der flere veier møtes, slik at man ser hvilken vei et trinnummer hører til (PDH-linjen og anaplerosen har det). En ring får navnet midt i ringen uten at noe trengs, sammen med en liten rundpil som viser hvilken vei syklusen går. `tests/layout-ring.test.ts` sjekker at navnet ikke dekker en strek, en stasjon, et trinnummer eller en annen tekst.

**Ring (`cycle`).** Sitronsyresyklusen er tegnet slik, se `layout/tca-cycle.yaml`.

- `origin` er sentrum og `radius` radien, begge på rutenettet. Nodene i `chain` plasseres av malen og står derfor på sirkelen, ikke på rutenettet. Gi dem ikke `at` eller `offset`: en node som er flyttet av sirkelen, får rette streker i stedet for buer.
- Kanten mellom to naboer i kjeden følger sirkelen, også fra siste node tilbake til første. Vil du ha en annen rute for én kant, sett `route` eller `via` på den.
- Med klokken er `side: right` (standard) innsiden av ringen. Enzymnavn og reguleringsmerker står da inne i ringen, og kofaktorbuene utenfor. Navn (`label`), stubber og strukturformler legges på utsiden.
- Et hovedstoff utenfor ringen som går inn i et trinn (acetyl-CoA i trinn 1), plasseres under `nodes` med `at`. Det tegnes som en gren som svinger inn på buen `forkAt` før produktstasjonen og deler spor med ringen derfra. Stoffet må stå «bak» sammenløpet sett i ringens retning, ellers blir grenen en rett strek i stedet for en myk kurve. Trinnummeret står på den felles delen (`forkBadge`).
- `enzymeAt` flytter trinnummeret langs buen når det står for nær en stasjon eller en stubb (gjelder ikke trinn med gren).
- Pilene er de samme som ellers på kartet: pilhodene følger buen, et reversibelt trinn har hode i begge ender, og i nivået «vei» står trinnumrene ved siden av buen, på innsiden.
- Et enzym som sitter i en membran, men har substrat og produkt i samme rom (suksinatdehydrogenase, med `at: matrix` på begge), tegnes i det rommet. Bare et trinn som frakter noe over membranen, tegnes på membranen.
- `tests/layout-ring.test.ts` sjekker at stasjonene står jevnt på sirkelen, at enzymnavnene holder seg inne i ringen og kofaktorene utenfor på alle zoomnivåer, at ingen stubb krysser ringen, og at det er plass til en strukturformel utenfor ringen ved hver stasjon.

**Multienzymkompleks.** Et enzym med `kind: multienzyme-complex` og `subunits` får delenzymene tegnet som en kapsel på sporet (E1, E2, E3 med koenzymene ved siden av), midt mellom substratstasjonen og trinnummeret. Det krever en rett kant som er lang nok (plassen mellom substratstasjonen og trinnummeret styres med `enzymeAt`). På en ring er det ikke plass, og der står delenzymene bare i detaljpanelet. Navnene i kapselen er forkortelsene (`abbr`) til delenzymene og koenzymene.

**Strukturformler på kartet.** Zoomer man helt inn, tegnes strukturformelen ved hver stasjon som har en fil i `structures/`. Tegningen står i verdensenheter (18 per bindingslengde) og vokser med kartet, og navnet står rett over den. Uten noe i layoutfilen står tegningen på samme side som navnet (`label`), fordi den siden allerede er valgt slik at den er fri:

| Side                   | Plassering                                                              |
| ---------------------- | ----------------------------------------------------------------------- |
| `E`, `W`               | Ved siden av stasjonen, midtstilt i høyden                              |
| `N`                    | Over stasjonen, midtstilt i bredden                                     |
| `S`                    | Under stasjonen, med navnet mellom stasjonen og tegningen               |
| `NE`, `NW`, `SE`, `SW` | Ved siden av og over eller under, så en stubb rett ut til siden går fri |

Passer ikke standarden, velges side og forskyvning per node:

```yaml
nodes:
  glucose-6-phosphate: { label: SE, structure: { side: E, offset: [40, 0] } }
```

- `side` er siden tegningen står på. Utelatt = samme som `label`.
- `offset` er `[dx, dy]` i verdensenheter fra standardplassen på den siden. Navnet følger med.
- Testene i `tests/layout.test.ts` sjekker at ingen tegning eller navn ligger over et spor, en stubb, et enzymnavn, en kofaktorbue eller en annen tegning, og at tegningene holder seg inne i veiens reserverte område. Blir en test rød etter en endring, sier meldingen hva som kolliderer.
- Blir det for trangt mellom to stasjoner, øk `spacing` i malen heller enn å krympe tegningene. Tegnestørrelsen er felles for hele kartet, slik at alle molekyler har samme målestokk.

`layout/world.yaml` har `size`, `grid`, `compartments` (kompartment-id → `rect: [x, y, bredde, høyde]` med valgfri `radius`, eller `path`) og `zones` (reservert område per vei, med valgfri `labelAt: [x, y]` når navnet ellers ville stått oppå en membran). For en bygget vei er `labelAt` der kortet med veinavnet står når hele cellen vises. Hver bygget vei har alltid et kort. Ville to kort ligget oppå hverandre, står det for veien med flest trinn på plassen sin, og det andre flyttes rett ned (eller opp) til nærmeste ledige plass. Havner et kort langt fra veien sin, flytt det med `labelAt`.

## Strukturformler (`structures/`)

Én fil per metabolitt, med samme navn som metabolittens id: `structures/glucose-6-phosphate.yaml`. Filen beskriver tegningen atom for atom. Atomene og bindingene i de tolv filene for glykolysen er kontrollert maskinelt mot PubChem (`tests/structures.test.ts`), så dem endrer du ikke uten grunn. Feltene du leser og eventuelt retter, er disse:

```yaml
id: glucose-6-phosphate # * metabolittens id
projection: haworth # * haworth | fischer | skeletal
drawnAs: 'D-glukopyranose-6-fosfat, tegnet som i forelesningen (α-anomer, Haworth-projeksjon)' # *
note: >- # vises under tegningen i detaljpanelet
  Figurene i forelesningen tegner OH-gruppen på C1 ned, altså α-anomeren ...
review:
  status: draft # * draft | checked
atoms: [...] # hvert atom har tagger (tags) som structureChange viser til
bonds: [...]
groups: [...]
```

- `drawnAs` står som undertekst til tegningen i detaljpanelet.
- `note` er stedet for forbehold om tegnevalget: hvilken anomer som er tegnet, hvordan karbonene er nummerert, og hva som er tillegg til forelesningen. Den vises alltid sammen med tegningen.
- `review.status` vises som merket «utkast» eller «sjekket» ved tegningen. Sett `checked` når du har sammenlignet tegningen med forelesningens figur.
- En metabolitt uten fil, eller med en fil som ikke er gyldig, vises bare med navn.

Slik vises de:

- **På kartet:** zoom helt inn (hjul, klyp, `+` eller knappen «Strukturformler»). Karbonnumrene kommer frem når tegningene er store nok til at de kan leses.
- **I detaljpanelet for en metabolitt:** stor tegning, `drawnAs`, bryter for karbonnumre og `note`.
- **Selvtest:** med «Skjul navn → Metabolitter» står tegningene igjen uten navn («hvilket molekyl er dette?»). Knappen «Strukturer» skjuler tegningene i stedet («tegn molekylet selv»). Et klikk avslører ett navn eller én tegning.

### Store molekyler: forkortinger, ringer i strekformler og aliaser

Tegningene som kom etter glykolysen (sitronsyresyklusen, ATP og de andre energibærerne, NAD⁺, FAD, CoA, TPP, lipoamid, biotin, aminosyrene) kontrolleres på samme måte mot PubChem, i `tests/structures-more.test.ts` med fasiten i `structures/reference-more.yaml`. Kontrollen går alltid på hele atomsettet. Noen felt finnes bare i disse filene:

```yaml
id: acetyl-coa
aliases: [...] # andre metabolitt-id-er som skal gi samme tegning (coenzyme-a har `coa`)
projection: skeletal
haworthRings: # ringer tegnet som Haworth-ringer midt i en strekformel (ribose)
  - [C1R, C2R, C3R, C4R, O4R] #   høyere enn ringatomet = over ringplanet, lavere = under
fischerCentres: [C2T, C3T, C4T] # karboner tegnet som Fischer-kryss (ribitolkjeden i FAD)
abbreviations: # deler som kan slås sammen til en boks med navn
  - id: adp-3-phosphate
    label: '3′-fosfo-ADP' # teksten i boksen
    level: 1 # 1 = slås sammen først, 2 = bare på det mest forkortede nivået
    atoms: [C1R, C2R, ...] # atomene som skjules; nøyaktig én binding går ut av gruppen
  - id: coa
    label: 'CoA'
    level: 2
    atoms: [...] # alt bortenfor svovelet
```

- **Forkortingsnivå.** Tegnekoden har tre nivåer (`abbreviation: 0 | 1 | 2`): hele molekylet, de største tilskuerdelene som bokser, og bare den delen som reagerer (tioesteren i acetyl-CoA, nikotinamidringen i NAD⁺, fosfatkjeden i ATP). `structureDetail(størrelse, { structure, maxWidth, maxHeight })` velger det minst forkortede nivået som får plass. Boksen henger i den ene bindingen som går ut av gruppen; `at: [x, y]` flytter den om nødvendig.
- **På kartet.** Et molekyl uten forkortelser tegnes alltid helt ut ved stasjonen. Et molekyl med forkortelser (acetyl-CoA, suksinyl-CoA) tegnes i det minst forkortede nivået som får plass på 7,5 × 6 bindingslengder (`mapStructureForm` i `src/map/view.ts`), så det bare er den delen som reagerer som står tegnet ut. Hele molekylet står i detaljpanelet.
- **Karboksylat som «COO⁻».** `compactCarboxylate` skriver karboksylatgrupper slik forelesningens figurer gjør. Gruppene finnes automatisk og trenger ingenting i filen.
- **Par skal ligge likt.** NAD⁺ og NADH, ATP, ADP og AMP, CoA og acetyl-CoA, og naboene i sitronsyresyklusen har samme koordinater for alt som ikke endres. Testene krever det, så flytter du et atom i én fil, må du flytte det i partneren også.
- **Par på kartet.** Standardplasseringen (`anchor="center"`) midtstiller hver tegning på sin egen boks, og da havner ikke de felles atomene i et par på samme sted. Skal to tegninger vises som før og etter, gis begge samme `x`, `y` og `alignAtom` (et atom som svarer til hverandre i de to, f.eks. `C1R` i ATP og ADP, `C2` i pyruvat og `C1Y` i acetyl-CoA). Hvilke atomer som hører sammen for hvert par står i tabellen `ALIGN` i `tests/structures-more.test.ts`.
- **Ladninger og tautomerer.** Fosfat og karboksylsyrer er tegnet deprotonert, aminogrupper protonert (pH ≈ 7). Regelen for hver gruppe står øverst i `structures/reference-more.yaml`, og pH 7-formen står der som SMILES (`physiological.smiles`). InChI skiller ikke tautomerer (laktam/laktim i guanin, amid/iminol) og sier ikke hvilket atom som bærer ladningen; derfor sammenlignes tegningen også med denne SMILES-strengen.
- **Metylgrupper** skrives alltid ut (`show: true`, «CH₃» eller «H₃C»), også i strekformler. En bar strek-ende brukes ikke.
- **Tagger.** I tillegg til glykolysens: `thioester`, `thiol`, `disulfide`, `anhydride`, `phosphate-alpha`/`-beta`/`-gamma`, `leaves-as-co2`, `oxidised`, `trans`, `cis`, `hydride`, `n1`, `n5`, `acetyl`, `succinyl`, `reactive-carbon` og navnene på delene (`adenine`, `ribose`, `nicotinamide`, `isoalloxazine` …). Hele listen står i `src/structure/schema.ts`. `leaves-as-co2` står også på C1 i pyruvat, men gjelder der bare PDH-komplekset: uthev den i det trinnet, ikke på veien til laktat, alanin eller oksaloacetat.
- **Se dem samlet:** `npm run dev` og åpne `/structures-preview.html`. Visningen «forkortingsnivåer» viser hvert nivå ved siden av hverandre, og «galleri» viser en hel gruppe i samme målestokk.

## Kinetikk (`content/concepts/` og `content/kinetics/`)

Kinetikkøvelsen (`#/kinetikk`) har eget innhold som ikke er en del av kartet. Skjemaet står i [`src/kinetics/schema.ts`](../src/kinetics/schema.ts), og filene leses i `src/kinetics/load.ts`. De samme grunnreglene gjelder: alt er `draft`, forelesningen er primærkilde, og det som ikke er forelest, merkes «Ikke fra forelesning». Id-er får prefikset `concept-` eller `exercise-`, så de ikke kolliderer med metabolitter og reaksjoner.

### Begrepskort (`content/concepts/*.yaml`)

```yaml
- id: concept-km # *
  term: { nb: Michaelis-konstanten, en: Michaelis constant, abbr: Km } # * forkortelsen vises først på kortet
  group: kinetics # * enzymes | kinetics | inhibition | regulation | thermodynamics
  week: 12 # * moduluke
  definition: >- # * kort, med egne ord
    Substratkonsentrasjonen som gir halv maksimal hastighet ...
  keywords: # * stikkord i sensorveiledning-stil: det et kort svar bør inneholde
    - '[S] ved ½ Vmax'
  lectureNote: >- # hvor forelesningen forenkler eller avviker, og det som ikke er forelest
    Forenkling: ...
  review: # *
    status: draft
    sources:
      - { source: lecture-enzyme-kinetics, loc: 's. 7–9' }
```

### Hemmere og aktivatorer (`content/kinetics/modifiers.yaml`)

Én innføring per type. `model` velger regnemodellen (`competitive`, `non-competitive`, `uncompetitive`, `k-activator`), og `km` og `vmax` (`increases`, `decreases`, `unchanged`) sier hva som skjer med de tilsynelatende verdiene. Lasteren kontrollerer at teksten stemmer med regnemodellen. `origin` er `lecture` (forelest), `exam` (brukt på eksamen) eller `extra` (læreboktillegg). Typer med `extra` vises bare på lekeplassen, merket «Ikke fra forelesning», og brukes aldri i øvelsene. `keywords` legges til i løsningen på oppgaver med den typen.

### Oppgavemaler (`content/kinetics/exercises.yaml`)

Én mal per oppgavetype (`type`). Malen har oppgaveteksten (`prompt`), løsningsstikkordene (`solution`), en eventuell merknad om konvensjoner (`convention`) og dataene typen trenger. Tallene lages av generatorene i `src/kinetics/generate.ts` fra et frø og er øvingstall, ikke måleverdier. Tall som er fakta (Km for heksokinase og glukokinase, ΔG for de koblede reaksjonene i forelesningene) står i malen med kilde.

Tekstene bruker plassholdere i krøllparentes, for eksempel `{km}` og `{concUnit}`. Hvilke som finnes, står i kommentaren over hver mal. En ukjent plassholder gir feil når innholdet lastes.

Andre felt i malene:

- `solutionTable` (bare `mm-read`): løsningsstikkordene for tabellvarianten, som ikke kan vise til en kurve.
- `hints`: hint til flervalgsdelene, vist når svaret er feil. Nøkkelen er id-en til delen (`affinity`, `spontaneous` …). Hintet skal peke på hva man skal se etter, uten å si hva som er riktig. For `type` i `lb-modifier` er teksten en mal med `{choice}` og `{signature}`, som fylles med navnet og `plotSignature` for alternativet som ble valgt. Et hint til en del som ikke finnes, gir feil når innholdet lastes.
- `review.note` vises under kildene i løsningen. I oppgaver med hemmer eller aktivator vises også notatet til typen fra `modifiers.yaml`. Stikkord som ikke er fra forelesningen, begynner med «Ikke fra forelesning».

## Øv (`content/questions/`)

«Øv» (`#/ov`) har to slags innhold. Det håndskrevne er spørsmålene i eksamensform og områdene de sorteres i. Alt annet («Hva skjer når», «Knutepunkter», «Kort» og «Kartquiz») lages av innholdet til kartet og trenger ingen egne filer: retter du en regulering i `content/reactions/`, er oppgaven rettet. Skjemaet står i [`src/quiz/schema.ts`](../src/quiz/schema.ts), og filene leses i `src/quiz/load.ts`.

### Områder (`content/questions/areas.yaml`)

Et område samler veiene som øves sammen og som vises som én rad i «Hvor står jeg?».

```yaml
- id: area-glycolysis # * begynner med area-
  name: { nb: Glykolysen, en: Glycolysis } # *
  moduleWeek: 13 # * moduluken stoffet foreleses i
  pathways: [glycolysis, anaerobic-glycolysis] # * veier med innhold (active eller drafted)
  review: { status: draft } # *
```

- En vei står i høyst ett område. En vei med innhold som ikke står i noe område, får ingen genererte oppgaver, og `tests/quiz.test.ts` sier fra.
- En reaksjon som står i veier fra flere områder, hører til det området som står først i filen.
- Når en ny vei er skrevet, legges den inn her. Det er alt som trengs for at regulering, knutepunkter og kort lages for den.
- Rekkefølgen i `pathways` brukes bare til visning: deler flere veier i området et trinn, nevner «Knutepunkter» den som står først («glukoneogenesen (og 4 beslektede veier)»).

Tre valgfrie felt retter på det som lages av innholdet. Teksten er biokjemisk innhold og står derfor her, ikke i koden:

```yaml
- id: area-glycogen
  # ...
  conditions: # hvordan betingelsen i «Hva skjer når» skrives for en regulator
    protein-kinase-a: aktiv proteinkinase A # ellers sto det bare «proteinkinase A»
  contested: # reguleringsrader der kildene er uenige
    - by: adp # regulatoren
      reaction: pfk1 # reaksjonen må ha en regulering med denne regulatoren
      note: >- # vises i tilbakemeldingen og på reguleringskortet
        ADP står som aktivator i lærebokfigurene, men ikke i foreleserens punktliste.
  cardNotes: # en linje nederst på baksiden av et kort
    - card: card:irreversible:gluconeogenesis # kortet må finnes og høre til området
      note: >-
        PEP-karboksykinase hører til omvei 1 sammen med pyruvatkarboksylase.
```

- `contested` brukes når fasiten innholdet gir, ikke er entydig: forelesningens figurer og punktlister er uenige, eller reguleringen står bare i lærebøker. «Hva skjer når» godtar da også «påvirkes ikke». Begynn notatet med «Ikke fra forelesning» når det er tilfellet.
- `cardNotes` brukes når svaret innholdet gir, trenger en presisering fra forelesning eller eksamen. Kort-id-ene ser du i testen «tilleggene i områdefilen» eller ved å søke i `src/quiz/cards.ts` etter `card:`.

### Spørsmål (`content/questions/<navn>.yaml`)

```yaml
- id: q-f26bp-effector # * begynner med q-. Endres aldri: fremdriften henger på id-en
  area: area-glycolysis # * område-id
  moduleWeek: 13 # * kan avvike fra områdets uke (integrasjonsspørsmål)
  topic: Fruktose-2,6-bisfosfat # * kort tema over spørsmålet
  type: explain # * explain | list | compare | predict | hub
  points: 4 # * vekttall, hele eller halve
  askedRepeatedly: true # stilt flere ganger på eksamen
  origin: exam-paraphrased # * exam-paraphrased | lecture
  prompt: >- # * med egne ord, aldri ordrett fra en eksamensoppgave
    Forklar kort ...
  need: 2 # bare når oppgaven ber om et antall og listen har flere gyldige svar
  keywords: # * minst to som teller, i sensorveiledning-stil
    - 'Aktiverer fosfofruktokinase-1 (PFK-1), så glykolysen går raskere'
    - text: 'Finnes i brunt fettvev' # et stikkord som ikke står i forelesningene
      lecture: false
      note: 'Ikke fra forelesning: lysbildet nevner ikke hvilket vev.' # * når lecture er false
    - text: 'PFK-1 er det viktigste kontrollenzymet' # oppgaven spør ikke etter dette
      bonus: true
  notExpected: # bare det sensorveiledningene sier uttrykkelig at ikke kreves
    - 'Mekanismen bak hormonvirkningen'
  links: # det spørsmålet handler om. Alle id-ene må finnes
    pathways: []
    reactions: [pfk1, fbpase1]
    enzymes: []
    metabolites: [fructose-2-6-bisphosphate]
  review: # *
    status: draft
    sources: # * forelesningssidene stikkordene er kontrollert mot
      - { source: lecture-glycolysis, loc: 's. 17' }
```

- **Aldri ordrett.** Eksamensoppgaver brukes omskrevet. `origin: exam-paraphrased` sier at spørsmålet bygger på en eksamensoppgave, og `askedRepeatedly` at det er stilt flere ganger (se «Eksamensprofil» i README).
- **Hvert stikkord skal kunne spores** til en forelesningsside i `review.sources`, eller være merket `lecture: false` med et notat som begynner med «Ikke fra forelesning» og sier hvor det kommer fra.
- **Skriv «moduluke N».** «uke N» alene gir feil når innholdet lastes, i spørsmål, stikkord og notater.
- **`notExpected` er ikke en gjetning.** Feltet er for det en sensorveiledning uttrykkelig sier at ikke forventes. Ellers utelates det.
- `links.reactions` gir «Vis på kartet» etter fasiten for reaksjonene som er tegnet, og `links.pathways` gir lenker til banearket. Lenkene bestemmer også hvilke veier spørsmålet teller for i mestringen.
- Poengene studenten får, er andelen avkryssede stikkord ganget med `points`, rundet til nærmeste halve. Del derfor ikke ett poeng i mange små stikkord, og slå ikke flere poeng sammen i ett.
- **Et stikkord som teller, må være noe oppgaven spør etter.** Et fullgodt eksamenssvar skal gi full uttelling. Stikkord som hører med i et godt svar, men som oppgaven ikke ber om, får `bonus: true`: de vises under «I tillegg» og gir ikke trekk om de mangler.
- **`need`** brukes når oppgaven ber om et antall («beskriv to reaksjoner») og listen har flere gyldige svar. Da gir `need` avkryssede full uttelling. Skriv hvert stikkord slik at det er et helt svar (mekanismen sammen med eksempelet), ikke en del av ett.
- **`topic` vises først sammen med stikkordene**, og listen over alle spørsmålene viser bare nummer, område og vekttall. Temaet kan derfor gjerne være presist, men oppgaveteksten må ikke selv røpe et stikkord.

### Det som lages av innholdet

| Del           | Laget av                                                                                         | Regel som hindrer feil                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hva skjer når | `regulation` på reaksjonene                                                                      | Fasiten er det innføringene sier. «Påvirkes ikke» påstås bare om et enzym som selv er regulert på samme måte, som ikke har regulatoren (eller motparten, f.eks. ADP for ATP) som regulator eller deltaker, som ingen tekst nevner sammen med den, og som ikke reguleres av et stoff i et trinn regulatoren styrer (ett ledd nedenfor). Hormoner, regulatorer som virker gjennom et mellomledd, og stoffer innholdet knytter til et hormon (glukose: «høyt blodsukker»), får aldri slike rader. |
| Knutepunkter  | `hub: true`, trinnene i veiene og `junctions`                                                    | Bare trinn som faktisk står i en vei, i den retningen veien kjører dem. Forgreninger til veier som bare er planlagt, vises, men teller ikke.                                                                                                                                                                                                                                                                                                                                                   |
| Kort          | reaksjoner, enzymer (`cofactors`, `subunits`, `isozymes`), `flags`, `reversible`, `compartments` | Et kort lages aldri når spørsmålet har mer enn ett svar i innholdet. Enten presiseres det (kompartment, reaksjonsnavn), eller så utelates det. Isoenzymer står på baksiden. «Irreversible trinn» spørres det bare om i veier med et hastighetsbegrensende eller forpliktende trinn, uten transporttrinn. «Hvor foregår veien» svarer med stedet reaksjonene skjer, ikke membraner som bare krysses.                                                                                            |
| Kartquiz      | layoutfilene til de aktive veiene                                                                | Bare det som er tegnet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Reglene står i `src/quiz/regulation.ts`, `hubs.ts` og `cards.ts`, og `tests/quiz.test.ts` kontrollerer dem mot alt som lages.

Reglene er med vilje strenge. Følgen er at «påvirkes ikke» sjelden er riktig svar i «Hva skjer når»: det påstås bare der innholdet gir grunnlag for det. Vil du ha flere slike rader, må reguleringen i `content/reactions/` si mer, ikke reglene mindre.

Navnene i `aliases` på en metabolitt teller i disse reglene. Glukose har «blodsukker» og «blodglukose» som alias, og derfor regnes «høyt blodsukker gir insulin» som en tekst om glukose.

## Gjennomgått eksempel: PFK-1

Trinn 3 i glykolysen, skrevet ut i alle filene det berører. Eksempelet viser formen. Det som faktisk gjelder, står i filene under `content/`, og alt er utkast til du har kontrollert det.

**1. Metabolittene** (`content/metabolites.yaml`). Substrat og produkt er `main`. ATP og ADP er et par. Regulatorene må også finnes som metabolitter.

```yaml
- id: fructose-6-phosphate
  name: { nb: fruktose-6-fosfat, en: fructose 6-phosphate, abbr: F6P }
  kind: main
  carbons: 6
  review: { status: draft }

- id: fructose-1-6-bisphosphate
  name:
    nb: fruktose-1,6-bisfosfat
    en: fructose 1,6-bisphosphate
    abbr: F1,6BP
  kind: main
  carbons: 6
  review: { status: draft }

- { id: atp, name: { nb: ATP, en: ATP }, kind: currency, pairedWith: adp }
- { id: adp, name: { nb: ADP, en: ADP }, kind: currency, pairedWith: atp }
- { id: amp, name: { nb: AMP, en: AMP }, kind: regulator-only }
- { id: citrate, name: { nb: sitrat, en: citrate }, kind: main, carbons: 6 }

- id: fructose-2-6-bisphosphate
  name:
    nb: fruktose-2,6-bisfosfat
    en: fructose 2,6-bisphosphate
    abbr: F2,6BP
  kind: regulator-only
  review: { status: draft }
```

Navnene med komma står i lang form, så de trenger ikke anførselstegn. Et hormon som står direkte i `regulation.by`, legges inn på samme måte med `kind: signal`.

**2. Enzymet** (`content/enzymes/glycolysis.yaml`). EC-nummer, gener og isoformer er utelatt fordi de ikke er slått opp.

```yaml
- id: pfk1-enzyme
  name: { nb: fosfofruktokinase-1, en: phosphofructokinase-1, abbr: PFK-1 }
  kind: enzyme
  review:
    status: draft
    sources: [{ source: lecture-glycolysis, loc: 's. 16' }]
```

**3. Reaksjonen** (`content/reactions/glycolysis.yaml`).

```yaml
- id: pfk1
  name:
    nb: fosforylering av fruktose-6-fosfat
    en: phosphorylation of fructose 6-phosphate
  enzyme: pfk1-enzyme
  compartment: cytosol
  participants:
    - { m: fructose-6-phosphate, side: in, role: main }
    - { m: atp, side: in, role: co }
    - { m: fructose-1-6-bisphosphate, side: out, role: main }
    - { m: adp, side: out, role: co }
  reversible: false
  core:
    oneLiner: >-
      Fruktose-6-fosfat får en fosfatgruppe til fra ATP. Trinnet er irreversibelt,
      og PFK-1 er det viktigste kontrollenzymet i glykolysen.
    mustKnow:
      - Bruker 1 ATP. Dette er den andre av de to ATP-investeringene.
      - Irreversibelt, og derfor ett av de tre regulerte trinnene.
      - >-
        Ikke forveksle produktet fruktose-1,6-bisfosfat med regulatoren
        fruktose-2,6-bisfosfat.
  regulation:
    - by: amp
      effect: activates
      mechanism: allosteric
      note: Mye AMP betyr at cellen har lite energi.
    - by: fructose-2-6-bisphosphate
      effect: activates
      mechanism: allosteric
      via: >-
        Hormonene virker på PFK-1 gjennom nivået av fruktose-2,6-bisfosfat. Insulin gir
        defosforylert PFK-2/FBPase-2, PFK-2-delen er aktiv, og nivået stiger. Glukagon gir
        fosforylering via proteinkinase A, FBPase-2-delen er aktiv, og nivået faller.
      note: Formidler hormonstyringen av glykolysen.
    - by: atp
      effect: inhibits
      mechanism: allosteric
      note: Mye ATP betyr at cellen har nok energi.
    - by: citrate
      effect: inhibits
      mechanism: allosteric
      note: Mye sitrat betyr at sitronsyresyklusen har nok substrat.
  review:
    status: draft
    sources:
      - { source: lecture-glycolysis, loc: 's. 16, 17, 31, 32 og 33' }
```

Sjekkene som kjøres på denne reaksjonen:

- Alle id-ene (`pfk1-enzyme`, `cytosol`, metabolittene, regulatorene, kilden) må finnes.
- ATP inn må motsvares av ADP ut, fordi de to er merket som par.
- 6 karbon inn og 6 ut, fordi begge hovedstoffene har `carbons`.

**4. Trinnet i veien** (`content/pathways.yaml`). Reaksjonen settes inn på riktig plass. Siden den er irreversibel, kan ingen vei bruke den med `dir: reverse`.

```yaml
steps:
  - { reaction: hexokinase, phase: Investeringsfasen }
  - { reaction: phosphoglucose-isomerase, phase: Investeringsfasen }
  - { reaction: pfk1, phase: Investeringsfasen }
  - ...
```

Sammenhengssjekken krever at hovedproduktet fra trinnet før (fruktose-6-fosfat) er hovedsubstrat her, og at fruktose-1,6-bisfosfat brukes av trinnet etter.

**5. Plasseringen** (`layout/glycolysis.yaml`). Begge stoffene står i `chain`, så reaksjonen trenger ingen egne koordinater. En innføring under `edges` trengs bare for å flytte enzymnavnet:

```yaml
chain: [glucose, glucose-6-phosphate, fructose-6-phosphate, fructose-1-6-bisphosphate, ...]
edges:
  pfk1: { side: left }
```

## Kontroll: fra utkast til sjekket

1. Åpne banearket for veien (`#/ark/<vei>`). Utkast er merket.
2. Sammenlign hver rad med forelesningen og læreboka: substrat, produkt, enzym, kofaktorer, reversibilitet, regulering og punktene under «må kunne». Strukturformlene (`structures/*.yaml`) og uthevingen (`structureChange`) kontrolleres for seg mot forelesningens figurer, og har egen status.
3. Rett det som er feil, i YAML-filen.
4. Sett `status: checked`, legg inn kilden med `loc`, og sett `checkedOn` til dagens dato.
5. Kjør `npm run check`.

Testene fanger feil i struktur og tall: ukjente id-er, baklengs bruk av irreversible trinn, veier som ikke henger sammen, par og karbon som ikke går opp, og nettoregnskap som ikke stemmer. De fanger ikke feil i teksten, feil regulator eller feil klinikk. Det er derfor kontrollen er din.

## Ferdig-definisjon for en vei

En vei er ferdig når alt dette er på plass:

- [ ] Alle metabolitter, enzymer og reaksjoner er lagt inn, med `core.oneLiner` og `mustKnow` på hver reaksjon.
- [ ] Veien har alle trinn i riktig rekkefølge med `times`, og `status: active` (eller `drafted` så lenge den ikke er tegnet på kartet).
- [ ] `net` er skrevet for hånd og stemmer med utregningen.
- [ ] Det finnes en fasittest for utbyttet i `tests/`, med tall som er skrevet uavhengig av innholdsfilene.
- [ ] Reguleringen er lagt inn på de regulerte trinnene, med vev eller isoform der det ikke gjelder overalt.
- [ ] Veien har en layoutfil innenfor sitt reserverte område, og stubber til veiene den grener av til.
- [ ] `npm run check` er grønn, uten advarsler om manglende layout.
- [ ] Hver innføring er enten `checked` med kilde og dato, eller står igjen som utkast med en `review.note` om hva som gjenstår.

## Hva feilmeldingene betyr

| Kode                                       | Betydning                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `yaml-syntax`                              | Filen er ikke gyldig YAML. Se linjenummeret.                                              |
| `unknown-file`                             | Filen ligger et sted lasteren ikke kjenner.                                               |
| `wrong-root`                               | Innholdsfilen er ikke en liste, eller layoutfilen er ikke ett objekt.                     |
| `schema`                                   | Et felt mangler, har feil type eller er feilstavet.                                       |
| `duplicate-id`                             | Samme id er brukt to ganger.                                                              |
| `unknown-reference`                        | En id som nevnes, finnes ikke.                                                            |
| `unpaired-metabolite`                      | `pairedWith` peker ikke tilbake.                                                          |
| `reverse-irreversible`                     | Et trinn kjører en irreversibel reaksjon baklengs.                                        |
| `planned-has-steps`                        | En planlagt vei har trinn.                                                                |
| `active-no-steps`                          | En vei med status `active` eller `drafted` har ingen trinn.                               |
| `drafted-has-layout`                       | En vei med status `drafted` har en layoutfil. Sett `active` når veien skal tegnes.        |
| `no-main-participant`                      | En reaksjon i en vei med trinn mangler hovedstoff på den ene siden.                       |
| `continuity`                               | Et trinn bruker ikke noe hovedprodukt fra trinnet før, eller en `cycle` er ikke lukket.   |
| `conserved-pair`                           | Et par (for eksempel ATP/ADP) går ikke opp i en reaksjon.                                 |
| `carbon-balance`                           | Antall karbon inn og ut er ulikt.                                                         |
| `net-mismatch`                             | `net` stemmer ikke med trinnene, eller et hovedstoff mangler i `net`.                     |
| `highlight-not-participant`                | `structureChange.highlight` nevner et stoff som ikke er hovedstoff i reaksjonen.          |
| `highlight-no-structure`                   | Stoffet har ingen (gyldig) fil i `structures/`.                                           |
| `highlight-unknown-tag`                    | Taggen finnes ikke i strukturformelen til det stoffet.                                    |
| `highlight-no-origin`                      | `numbering: origin` på et trinn der et hovedstoff ikke har opphavsnumre i tegningen.      |
| `layout-missing` (advarsel)                | En aktiv vei har ingen layoutfil og vises ikke på kartet.                                 |
| `layout-node-missing`                      | Et hovedstoff i veien har ingen node.                                                     |
| `layout-node-unused`, `layout-edge-unused` | Layouten har en node eller kant veien ikke bruker.                                        |
| `layout-node-duplicate`                    | En node er plassert to ganger.                                                            |
| `layout-node-unplaced`                     | En node kan ikke få en posisjon (mangler `at` eller `beside`, eller `beside` går i ring). |
| `layout-file-name`                         | Layoutfilen heter noe annet enn veien den inneholder.                                     |
| `layout-edge-skipped` (advarsel)           | Et trinn tegnes ikke på kartet fordi et hovedstoff mangler node.                          |
