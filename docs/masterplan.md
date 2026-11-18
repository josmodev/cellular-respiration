# Masterplan for kartet

Skisse av hele det ferdige kartet, med et reservert område for hver vei. Poenget er at ingenting skal måtte flyttes når nye veier bygges: plasseringen er en huskeknagg. Koordinatene står i `layout/world.yaml`. Denne filen forklarer tanken bak.

## Skisse

Verden er 7200 × 4800 enheter. Rutenettet er 20. Nord er opp, og y øker nedover.

```
 EKSTRACELLULÆRROMMET                [membrantransport: GLUT, MCT]
╔══════════════════════════════════ plasmamembranen ═══════════════════════════════════╗
║ CYTOSOL                                │                                             ║
║                                     glukose                                          ║
║ ┌─────────────┐                        │        ┌──────────────────┐ ┌─────────────┐ ║
║ │  glykogen   │┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ G6P ┄┄┄┄┄┄│ pentosefosfat-   │ │ (fettsyre-  │ ║
║ └─────────────┘                        │   G    │ veien            │ │  syntese)   │ ║
║ ┌──────┐ ┌─────────┐                   │   L    └──────────────────┘ └─────────────┘ ║
║ │galak-│ │ F2,6BP  │┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ F6P  U                                         ║
║ │tose  │ └─────────┘                   │   K                                         ║
║ └──────┘                            F1,6BP O                                         ║
║ ┌─────────────┐                       ╱│   N    ╔════════════ ytre membran ════════╗ ║
║ │  fruktose   │┄┄┄┄┄┄┄┄┄┄┄┄┄┄ DHAP ⇄ G3P  E    ║ INTERMEMBRANROMMET                ║ ║
║ └─────────────┘                        │   O    ║   ↑H⁺    ↑H⁺    ↑H⁺        ↓H⁺    ║ ║
║ ┌───────┐ ┌─────────┐                  │   G    ║ ╔═ I ═ II ═ III ═ IV ═ ATP-syntase ═╗
║ │ lipid │ │ 2,3-BPG │┄┄┄┄┄┄┄┄┄┄┄┄ 1,3-BPG  E    ║ ║ MATRIKS         indre membran   ║ ║
║ └───────┘ └─────────┘                  │   N    ║ ║                 (ketonlegemer)  ║ ║
║ ┌─────────────┐                       3PG  E  (skytler)                             ║ ║
║ │ aminosyrer  │┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │   S    ║ ║ ┌─────┐       ╭──────────╮      ║ ║
║ │             │                       2PG  E    ║ ║ │ PDH │──────►│ sitron-  │      ║ ║
║ └─────────────┘                        │        ║ ║ └─────┘       │ syre-    │      ║ ║
║                                       PEP       ║ ║ ┌─────────┐   │ syklusen │ ┌────╫─╫──────┐
║                                        │        ║ ║ │ β-oksi- │   ╰──────────╯ │ ureasyklus  │
║                                     pyruvat ┄┄┄┄╫┄╫►│ dasjon  │                └────╫─╫──────┘
║                                      ╱          ║ ║ └─────────┘                     ║ ║
║ (etanol)                        laktat          ║ ╚═════════════════════════════════╝ ║
║                                                 ╚═════════════════════════════════════╝
╚══════════════════════════════════════════════════════════════════════════════════════╝
```

Skissen er ikke i målestokk. Glykolysen står lenger til venstre og mitokondriet lenger ned enn tegnet her.

## Faste valg

- **Glykolysen går loddrett ned i cytosol**, venstre for midten, med glukose øverst under plasmamembranen og pyruvat nederst. Dihydroksyacetonfosfat henger på vestsiden i høyde med glyseraldehyd-3-fosfat.
- **Vest for glykolysen** ligger det som grener av fra de øverste trinnene: glykogen ved glukose-6-fosfat, galaktose, regulering av fruktose-2,6-bisfosfat, fruktose og lipidsyntese ved triosene, 2,3-BPG-shunten og aminosyrene lenger ned.
- **Øst for glykolysen** ligger returen og det oksidative: glukoneogenesen som returspor tett inntil glykolysen, pentosefosfatveien ut fra glukose-6-fosfat, og mitokondriet nede til høyre.
- **Pyruvat er porten til mitokondriet.** Fra pyruvat går det én gren sørvest til laktat (anaerobt) og én rett øst gjennom begge membranene til PDH, som ligger rett innenfor.
- **Mitokondriet** tegnes med ytre membran, intermembranrom, indre membran og matriks. Intermembranrommet er bredest øverst, fordi elektrontransportkjeden står på rekke langs oversiden av den indre membranen og pumper H⁺ opp dit.
- **Sitronsyresyklusen er en ring** midt i matriks. PDH ligger ved inngangen i vest, β-oksidasjonen under PDH, og begge ender i acetyl-CoA på vestsiden av ringen.
- **Ureasyklusen ligger på tvers av mitokondriemembranene** nede til høyre, med én halvdel i matriks og én i cytosol.

## Reserverte områder

Rektangler er `[x, y, bredde, høyde]` i verdenskoordinater, slik de står i `layout/world.yaml`.

| Vei (id)                    | Område                     | Hvor                                                           |
| --------------------------- | -------------------------- | -------------------------------------------------------------- |
| `membrane-transport`        | `[1400, 230, 800, 250]`    | På tvers av plasmamembranen, rett over glukose                 |
| `glycolysis`                | `[1300, 520, 1100, 2400]`  | Loddrett i cytosol. Bygget                                     |
| `anaerobic-glycolysis`      | `[1300, 2940, 700, 260]`   | Laktat, sørvest for pyruvat. Bygget                            |
| `gluconeogenesis`           | `[2420, 520, 460, 2400]`   | Returspor langs østsiden av glykolysen, på de samme stasjonene |
| `galactose-metabolism`      | `[320, 540, 900, 170]`     | Øverst i vest, inn mot glukose-6-fosfat                        |
| `glycogen-metabolism`       | `[320, 750, 900, 250]`     | Vest for glukose-6-fosfat                                      |
| `f26bp-regulation`          | `[320, 1040, 900, 190]`    | Vest for fruktose-6-fosfat                                     |
| `lipid-synthesis`           | `[320, 1460, 900, 220]`    | Vest for dihydroksyacetonfosfat                                |
| `fructose-metabolism`       | `[320, 1720, 900, 190]`    | Sørvest for triosene                                           |
| `2-3-bpg-shunt`             | `[320, 1950, 900, 190]`    | Vest for 1,3-bisfosfoglyserat og 3-fosfoglyserat               |
| `amino-acid-metabolism`     | `[320, 2180, 900, 380]`    | Vest for nedre del av glykolysen                               |
| `pentose-phosphate-pathway` | `[2960, 520, 1500, 700]`   | Øst for glukose-6-fosfat                                       |
| `oxphos`                    | `[3400, 2100, 2600, 340]`  | Langs oversiden av den indre membranen                         |
| `pyruvate-oxidation`        | `[3160, 2640, 760, 320]`   | I matriks, rett innenfor der pyruvat kommer inn                |
| `tca-cycle`                 | `[4000, 2640, 1100, 1200]` | Ring midt i matriks                                            |
| `beta-oxidation`            | `[3160, 3080, 760, 1040]`  | I matriks, under PDH                                           |
| `urea-cycle`                | `[5250, 3300, 1500, 900]`  | På tvers av membranene nede til høyre                          |

Områder som er holdt av, men som ikke har fått id ennå (de står derfor ikke i `world.yaml`):

- **Fettsyresyntese og sitratskyttelen:** `[4600, 520, 1400, 1000]`, i cytosol over mitokondriet.
- **Malat-aspartat- og glyserol-3-fosfat-skyttelen:** `[2560, 2000, 600, 500]`, i korridoren mellom glykolysen og mitokondriets vestside.
- **Ketonlegemer:** `[5200, 2560, 800, 640]`, i matriks øst for sitronsyresyklusen.
- **Etanol:** `[320, 2600, 900, 300]`, nede til venstre i cytosol.
- **Organsamspill (Cori-syklus, lever mot muskel):** ekstracellulærrommet langs toppen.

## Regler for layouten

- Hver vei har én fil, `layout/<vei-id>.yaml`, med lokale koordinater og ett `origin`. Å flytte en vei er å endre ett tallpar.
- Bare hovedstoffene plasseres for hånd. Enzymnavn, kofaktorbuer, trinnummer og reguleringsmerker plasseres av kartet ut fra kanten.
- På en kant som går nedover står enzymnavnet på vestsiden og kofaktorbuen på østsiden. Stasjonsnavn står på østsiden. Stubber til andre veier går ut i stasjonshøyde, der det er ledig.
- `route` på en kant: `straight` er rett linje (via eventuelle `via`-punkter), `arc` er en myk S-kurve som forlater og ankommer langs hovedretningen, `ortho` er en vinkel med avrundet hjørne.
- Reaksjoner med to hovedprodukter (aldolase) tegnes som en gaffel: hovedsporet går til neste stasjon i kjeden, og grenen til det andre produktet går ut fra samme stasjon.
- En vei som ikke er bygget, vises som stiplet ramme når man zoomer helt ut, og som grå stubb der den kobles til en stasjon.
- Avstanden mellom stasjonene er 240. Det gir plass til enzymnavn, kofaktorbue og reguleringsmerker mellom to stasjoner på nærmeste zoomnivå. `tests/layout.test.ts` sjekker at stasjoner og etiketter ikke overlapper.
- Juster plasseringer i layoutmodus: `npm run dev` og åpne `/?layout=1`. Dra stasjonene, og kopier YAML-en inn i layoutfilen.

## Zoomnivåer

| Nivå              | Zoom          | Viser                                                                |
| ----------------- | ------------- | -------------------------------------------------------------------- |
| Celle (`far`)     | under ca. 0,2 | Kompartmenter, veienes navn og nettoligning, planlagte områder       |
| Vei (`mid`)       | 0,2 til 0,8   | Stasjoner med navn, linjer med pilretning og trinnummer, stubber     |
| Reaksjon (`near`) | over ca. 0,8  | Enzymnavn, kofaktorbuer, reguleringsmerker, forkortelser, «×2»-merke |

Overgangene har hysterese, slik at kartet ikke blinker når man står på en grense.
