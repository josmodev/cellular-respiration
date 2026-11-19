# Masterplan for kartet

Skisse av hele det ferdige kartet, med et reservert område for hver vei. Poenget er at ingenting skal måtte flyttes når nye veier bygges: plasseringen er en huskeknagg. Koordinatene står i `layout/world.yaml`, og selve celletegningen (cellens form, mitokondriet og organellene) i `layout/cell.yaml`. Denne filen forklarer tanken bak.

## Skisse

Verden er 7200 × 5700 enheter. Rutenettet er 20. Nord er opp, og y øker nedover.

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
║ (etanol)                        laktat          ║ ║   cristae (folder fra bunnen)   ║ ║
║                          (peroksisom)           ║ ╚═════════════════════════════════╝ ║
║  ╭───────────────╮                              ╚═════════════════════════════════════╝
║  │  CELLEKJERNE  │ ru ER      sentrosom     Golgi-apparatet     lysosomer             ║
║  ╰───────────────╯ glatt ER                 vesikler            små mitokondrier      ║
╚══════════════════════════════════════════════════════════════════════════════════════╝
```

Skissen er ikke i målestokk. Glykolysen står lenger til venstre og mitokondriet lenger ned enn tegnet her. Det glatte ER-et med plass til glukose-6-fosfatase ligger i korridoren mellom pentosefosfatveien og mitokondriet (ikke tegnet i skissen).

## Faste valg

- **Glykolysen går loddrett ned i cytosol**, venstre for midten, med glukose øverst under plasmamembranen og pyruvat nederst. Dihydroksyacetonfosfat henger på vestsiden i høyde med glyseraldehyd-3-fosfat.
- **Vest for glykolysen** ligger det som grener av fra de øverste trinnene: glykogen ved glukose-6-fosfat, galaktose, regulering av fruktose-2,6-bisfosfat, fruktose og lipidsyntese ved triosene, 2,3-BPG-shunten og aminosyrene lenger ned.
- **Øst for glykolysen** ligger returen og det oksidative: glukoneogenesen som returspor tett inntil glykolysen, pentosefosfatveien ut fra glukose-6-fosfat, og mitokondriet nede til høyre.
- **Pyruvat er porten til mitokondriet.** Fra pyruvat går det én gren sørvest til laktat (anaerobt) og én rett øst gjennom begge membranene til PDH, som ligger rett innenfor.
- **Mitokondriet** tegnes med ytre membran, intermembranrom, indre membran og matriks. Intermembranrommet er bredest øverst, fordi elektrontransportkjeden står på rekke langs oversiden av den indre membranen og pumper H⁺ opp dit.
- **Oksidativ fosforylering står på den rette strekningen øverst i den indre membranen**, lest fra vest mot øst som i forelesningens figurer: kompleks I, kompleks II (på matrikssiden), koenzym Q i membranen, kompleks III, cytokrom c på siden mot intermembranrommet, kompleks IV, og så ATP-syntesen (fosfattranslokasen, ATP-syntasen, ADP/ATP-translokasen) og frikoplingen (UCP-1 og 2,4-dinitrofenol) østligst. Membranen er y = 2220: over den er intermembranrommet, under den matriks. Bygget.
- **Skytlene for cytosolisk NADH ligger rundt det nordvestre hjørnet av mitokondriet**, mellom glykolysen og elektrontransportkjeden. Malat-aspartat-skyttelen går i en sløyfe rundt hjørnet, og glyserol-3-fosfat-skyttelen ligger inne i sløyfen. En prikket ledestrek fra hver skyttel viser hvor elektronene kommer inn i kjeden: NADH til kompleks I, eller QH₂ til koenzym Q utenom kompleks I. Bygget.
- **Sitronsyresyklusen er en ring** midt i matriks. PDH ligger ved inngangen i vest, β-oksidasjonen under PDH, og begge ender i acetyl-CoA på vestsiden av ringen.
- **Ureasyklusen ligger på tvers av mitokondriemembranene** nede til høyre, med én halvdel i matriks og én i cytosol.

## Reserverte områder

Rektangler er `[x, y, bredde, høyde]` i verdenskoordinater, slik de står i `layout/world.yaml`.

| Vei (id)                       | Område                     | Hvor                                                           |
| ------------------------------ | -------------------------- | -------------------------------------------------------------- |
| `membrane-transport`           | `[1400, 230, 800, 250]`    | På tvers av plasmamembranen, rett over glukose                 |
| `glycolysis`                   | `[1300, 520, 1100, 2400]`  | Loddrett i cytosol. Bygget                                     |
| `anaerobic-glycolysis`         | `[1300, 2940, 700, 260]`   | Laktat, sørvest for pyruvat. Bygget                            |
| `gluconeogenesis`              | `[2420, 520, 460, 2400]`   | Returspor langs østsiden av glykolysen, på de samme stasjonene |
| `galactose-metabolism`         | `[320, 540, 900, 170]`     | Øverst i vest, inn mot glukose-6-fosfat                        |
| `glycogen-metabolism`          | `[320, 750, 900, 250]`     | Vest for glukose-6-fosfat                                      |
| `f26bp-regulation`             | `[320, 1040, 900, 190]`    | Vest for fruktose-6-fosfat                                     |
| `lipid-synthesis`              | `[320, 1460, 900, 220]`    | Vest for dihydroksyacetonfosfat                                |
| `fructose-metabolism`          | `[320, 1720, 900, 190]`    | Sørvest for triosene                                           |
| `2-3-bpg-shunt`                | `[320, 1950, 900, 190]`    | Vest for 1,3-bisfosfoglyserat og 3-fosfoglyserat               |
| `amino-acid-metabolism`        | `[320, 2180, 900, 380]`    | Vest for nedre del av glykolysen                               |
| `pentose-phosphate-pathway`    | `[2960, 520, 1500, 700]`   | Øst for glukose-6-fosfat                                       |
| `oxphos`                       | `[3580, 1980, 2260, 660]`  | Den rette strekningen øverst i den indre membranen. Bygget     |
| `oxphos-succinate`             | `[3760, 2240, 300, 300]`   | Kompleks II, inne i `oxphos`. Bygget                           |
| `atp-synthesis`                | `[4960, 1980, 640, 660]`   | ATP-syntasen og translokasene, inne i `oxphos`. Bygget         |
| `uncoupling`                   | `[5620, 1980, 220, 660]`   | UCP-1 og 2,4-dinitrofenol, østligst i `oxphos`. Bygget         |
| `malate-aspartate-shuttle`     | `[2880, 1810, 690, 810]`   | Rundt det nordvestre hjørnet av mitokondriet. Bygget           |
| `glycerol-3-phosphate-shuttle` | `[2900, 1920, 480, 400]`   | Inne i sløyfen til malat-aspartat-skyttelen. Bygget            |
| `pyruvate-oxidation`           | `[3160, 2640, 760, 320]`   | I matriks, rett innenfor der pyruvat kommer inn. Bygget        |
| `tca-cycle`                    | `[4000, 2640, 1100, 1200]` | Ring midt i matriks. Bygget                                    |
| `beta-oxidation`               | `[3160, 3080, 760, 1040]`  | I matriks, under PDH                                           |
| `urea-cycle`                   | `[5250, 3300, 1500, 900]`  | På tvers av membranene nede til høyre                          |
| `anaplerosis`                  | `[3160, 2970, 830, 100]`   | Korridoren mellom PDH og β-oksidasjonen. Bygget                |
| `fatty-acid-synthesis`         | `[4600, 520, 1400, 1000]`  | I cytosol over mitokondriet. Sitratskyttelen skal ligge her    |
| `ketogenesis`                  | `[5200, 2680, 800, 260]`   | Ketonlegemene, i matriks øst for sitronsyresyklusen            |
| `heme-synthesis`               | `[5200, 2960, 620, 260]`   | I matriks øst for sitronsyresyklusen, under ketonlegemene      |

`pyruvate-oxidation`, `tca-cycle` og `anaplerosis` er bygget. De fire siste radene kom med sitronsyresyklusen. Fettsyresyntesen og ketonlegemene var holdt av uten id (se under) og ble soner da veiene fikk id. Området for ketonlegemene var `[5200, 2560, 800, 640]`. Den nederste delen av det er gitt til hemsyntesen, som ikke var med i den første planen, og de øverste 120 enhetene til oksidativ fosforylering (strukturformlene under ATP-syntasen og navnet på matriks).

Oksidativ fosforylering og skytlene kom med moduluke 14. Området for `oxphos` var `[3400, 2100, 2600, 340]`, en stripe over membranen. Det er nå hele intermembranrommet over den rette strekningen og øverste del av matriks, og begynner der den rette strekningen begynner. De tre delene av den (`within: oxphos` i `world.yaml`) og glyserol-3-fosfat-skyttelen (`within: malate-aspartate-shuttle`) er delområder: de ligger inne i området til en større vei og har ikke eget veikort når hele cellen vises. Skytlene var holdt av uten id som `[2560, 2000, 600, 500]`. De ble lagt litt lenger øst, helt inntil mitokondriet, fordi korridoren vest for x = 2880 er holdt av til glukoneogenesen.

Områder som er holdt av, men som ikke har fått id ennå (de står derfor ikke i `world.yaml`):

- **Etanol:** `[320, 2600, 900, 300]`, nede til venstre i cytosol.
- **Organsamspill (Cori-syklus, lever mot muskel):** ekstracellulærrommet langs toppen.

Etanol står også som `reserved` i `layout/cell.yaml`, slik at testen holder organellene unna området. På kartet tegnes det som en svakt prikket ramme med navnet i kursiv, i nivået «celle». Det kan ikke velges.

Forslag til to nye, små områder på organellene. De står som `proposedZones` i `layout/cell.yaml` og flyttes til `zones` i `world.yaml` når veiene får id. På kartet tegnes de som prikkede rammer i aksentfargen, merket «(forslag)»:

- **Glukose-6-fosfatase (`er-g6pase`):** `[3040, 1300, 520, 330]`, på tvers av en rett, utvidet cisterne i det glatte ER-et, øst for toppen av glukoneogenesen og under pentosefosfatveien.
- **Peroksisomal β-oksidasjon (`peroxisomal-oxidation`):** `[2270, 3140, 480, 290]`, inne i det store peroksisomet, rett vest for β-oksidasjonen i mitokondriet.

## Celletegningen

Cellen er en levercelle (hepatocytt), tegnet som bakgrunn bak veiene. Organellene er kulisser: de kan ikke velges, og de er skjult for skjermlesere. Alt er tall og navn i `layout/cell.yaml`. Formene regnes ut av `src/cell/`.

- **Verden vokste bare nedover** (fra 4800 til 5700). Ingen koordinat og ingen sone flyttet seg. Den nye stripen nederst har cellekjernen med ru og glatt ER, sentrosomet, Golgi-apparatet, lysosomer og små mitokondrier, og gir plass til cristae nederst i det store mitokondriet.
- **Kompartmentene i `world.yaml` beholder `rect`**, men det er nå den logiske boksen (det man flyr til). Formen som tegnes, kommer fra `cell.yaml`.
- **Det store mitokondriet og det store peroksisomet er forstørret** for å gi plass til veiene. De små mitokondriene viser omtrent riktig størrelse.
- **Indre mitokondriemembran er rett på y = 2220** fra x 3560 til 5840, der elektrontransportkjeden skal stå. Cristae kommer nedenfra og når ikke inn i noen sone.
- **Plassholder som skal bort:** GLUT i plasmamembranen over glukose (med navnet «GLUT (glukosetransportør)») fjernes fra `cell.yaml` når `membrane-transport` bygges. Den er stiplet på kartet og merket `placeholder: true`, og vises først fra «reaksjon» (`lod: near`), fordi merket «fra blodet» står oppå den lenger ute. Plassholderne for kompleks I–IV og ATP-syntase er borte: de tegnes nå av veiene selv (`protein` i `layout/oxphos.yaml` og filene ved siden av), med formene i `src/cell/proteins.ts`.
- **Navnet på matriks** står rett under raden med stasjoner i oksidativ fosforylering, øst for stubben til ketogenesen. Lenger vest ville det ligget under veikortet for oksidativ dekarboksylering når hele cellen vises, og lenger opp oppå stasjonene når kartet er zoomet halvveis ut.
- **Navn på proteiner** i tegningen (GLUT, porin, V-ATPase, og forslaget «glukose-6-fosfatase») er merket `hide: enzymes` og tas bort mens enzymnavnene er skjult med «Skjul navn».
- **Trange steder:** to Golgi-render ligger 0,8 enheter fra hverandre, og området for oksidativ fosforylering går helt opp til den ytre membranen over den rette strekningen. `tests/cell-art.test.ts` sjekker at hver sone og hvert reserverte område ligger i riktig rom, at ingen organell eller ribosom ligger i dem, at membraner ikke overlapper, og at ingen sving er skarpere enn lipidene kan følge. Kjør testen etter enhver endring i `cell.yaml`.
- **Fagstoffet som følger tegningen** står i `content/facts.yaml`, ikke i grensesnittet: linjen om at hele celletegningen er et tillegg, forklaringene i tegnforklaringen (enkel og dobbel membran, ribosomene på ru ER, kjerneporen, at tegningen er et snitt) og tallene under «Virkelige størrelser». Alt er utkast med `lecture: false` og vises merket «Ikke fra forelesning». Hvilke fakta som vises hvor, står under `facts` i `layout/cell.yaml`, og kontrollen melder fra hvis en id ikke finnes.
- **Lar tegningen seg ikke bygge** av tallene i `cell.yaml`, tegner kartet kompartmentene som rektangler, og feilen står i listen over problemer (`npm run check` stopper på den).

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
| Atom (`atom`)     | over ca. 1,2  | Strukturformler ved stasjonene, og fosfolipidene i hver membran      |

Membranene følger de samme nivåene: én strek i «celle», et bånd som blir tykkere i «vei», to mørke hodelag med lyst indre i «reaksjon», og hvert fosfolipid i «atom». Tykkelsen er en jevn funksjon av zoomen (`membraneWidth` i `src/map/lod.ts`), så ingenting hopper når nivået skifter. De enkelte fosfolipidene tegnes bare når utsnittet er lite nok (`LIPID_MAX_AREA`): i et vindu på 1440 × 900 er det hele nivået «atom», i et større vindu står det tofargede båndet til man har zoomet litt lenger inn.

Overgangene har hysterese, slik at kartet ikke blinker når man står på en grense.
