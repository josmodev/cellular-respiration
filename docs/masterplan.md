# Masterplan for kartet

Skisse av hele det ferdige kartet, med et reservert område for hver vei. Poenget er at ingenting skal måtte flyttes når nye veier bygges: plasseringen er en huskeknagg. Koordinatene står i `layout/world.yaml`, og selve celletegningen (cellens form, mitokondriet og organellene) i `layout/cell.yaml`. Denne filen forklarer tanken bak.

## Skisse

Verden er 7200 × 6500 enheter. Rutenettet er 20. Nord er opp, og y øker nedover.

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

Skissen er ikke i målestokk. Glykolysen står lenger til venstre og mitokondriet lenger ned enn tegnet her. Det glatte ER-et med glukose-6-fosfatase ligger i korridoren mellom pentosefosfatveien og mitokondriet (ikke tegnet i skissen).

## Faste valg

- **Glykolysen går loddrett ned i cytosol**, venstre for midten, med glukose øverst under plasmamembranen og pyruvat nederst. Dihydroksyacetonfosfat henger på vestsiden i høyde med glyseraldehyd-3-fosfat.
- **Vest for glykolysen** ligger det som grener av fra de øverste trinnene: glykogen ved glukose-6-fosfat, galaktose, regulering av fruktose-2,6-bisfosfat, fruktose og lipidsyntese ved triosene, 2,3-BPG-shunten og aminosyrene lenger ned.
- **Øst for glykolysen** ligger returen og det oksidative: glukoneogenesen som returspor tett inntil glykolysen, pentosefosfatveien ut fra glukose-6-fosfat, og mitokondriet nede til høyre.
- **Pyruvat er porten til mitokondriet.** Fra pyruvat går det én gren sørvest til laktat (anaerobt) og én rett øst gjennom begge membranene til PDH, som ligger rett innenfor.
- **Mitokondriet** tegnes med ytre membran, intermembranrom, indre membran og matriks. Intermembranrommet er bredest øverst, fordi elektrontransportkjeden står på rekke langs oversiden av den indre membranen og pumper H⁺ opp dit.
- **Oksidativ fosforylering står på den rette strekningen øverst i den indre membranen**, lest fra vest mot øst som i forelesningens figurer: kompleks I, kompleks II (på matrikssiden), koenzym Q i membranen, kompleks III, cytokrom c på siden mot intermembranrommet, kompleks IV, og så ATP-syntesen (fosfattranslokasen, ATP-syntasen, ADP/ATP-translokasen) og frikoplingen (UCP-1 og 2,4-dinitrofenol) østligst. Membranen er y = 2220: over den er intermembranrommet, under den matriks. Bygget.
- **Skytlene for cytosolisk NADH ligger rundt det nordvestre hjørnet av mitokondriet**, mellom glykolysen og elektrontransportkjeden. Malat-aspartat-skyttelen går i en sløyfe rundt hjørnet, og glyserol-3-fosfat-skyttelen ligger inne i sløyfen. En prikket ledestrek fra hver skyttel viser hvor elektronene kommer inn i kjeden: NADH til kompleks I, eller QH₂ til koenzym Q utenom kompleks I. Bygget.
- **Glukoneogenesen tegnes bare der den går utenom glykolysen**, som tre «øyne» slik forelesningens figur av de to veiene viser dem. De sju reversible trinnene er glykolysens egne piler, og tegnes ikke en gang til: velges glukoneogenesen (eller moduluke 14), peker det store pilhodet på dem oppover, og heksokinase, PFK-1 og pyruvatkinase står nedtonet. Omgåelsene står i returløpet øst for glykolysen, mellom stiplede kopier av glykolysens stasjoner i samme høyde som stasjonene: FBPase-1 ved siden av PFK-1 med reguleringsmerkene mellom de to sporene, og PEP-karboksykinase i høyde med fosfoenolpyruvat. Glukose-6-fosfatase står i ER-lumen, i den utvidede cisternen i det glatte ER-et. Bygget.
- **Omgåelsen av pyruvatkinase går gjennom mitokondriet.** Pyruvat går inn på linjen til PDH, og pyruvatkarboksylase er linjen som alt er tegnet som anaplerose. Malat kommer ut igjen gjennom en egen transportør rett under den i malat-aspartat-skyttelen, til skyttelens stasjon for malat i cytosol. De to malatdehydrogenasene er tegnet på ringen og i skyttelen, og står i glukoneogenesen som prikkede streker med veiens egne trinnummer. Laktatveien (PEP-karboksykinase i mitokondriet) ligger i matriks under linjen til pyruvatkarboksylase, og fosfoenolpyruvat kommer ut under linjen der pyruvat går inn.
- **Inngangene:** laktat er pilen fra anaerob glykolyse (baklengs), alanin kommer inn til pyruvat rett nedenfra, og glyserol kommer inn ved dihydroksyacetonfosfat i returløpet. Organsamspillet (Cori-syklusen og glukose-alanin-syklusen) tegnes ikke i cellen: det står som stubber, «fra muskel» ved laktat og alanin og «til blodet og muskel» ved glukosen som forlater ER.
- **Glykogenmetabolismen står vest for glukose-6-fosfat** som to motsatte spor mellom glukose-1-fosfat og glykogenkornet, slik forelesningens figurer viser dem: syntesen øverst mot vest (fosfoglukomutase, UDP-glukose-pyrofosforylase, glykogensyntase), nedbrytningen nederst mot øst (glykogenfosforylase). Fosfoglukomutase er ett trinn, brukt begge veier. Glykogenet er stasjonen, tegnet som et korn av forgrenede kjeder. Mellom sporene står signalkaskaden: glukagon og adrenalin → cAMP → proteinkinase A → fosforylasekinase → glykogenfosforylase a, proteinkinase A → glykogensyntase b, og insulin → proteinfosfatase 1 → motsatt. Merkene på enzymene er de allosteriske effektorene. Forgreningen og avgreningen går fra kornet til en kopi av glykogen vest for det, og avgreningen ender i glukose i stripen vest for reguleringen av fruktose-2,6-bisfosfat. Leverens glykogenolyse ender i glukose-6-fosfatase i ER-lumen, glukoneogenesens trinn. Bygget.
- **Pentosefosfatveien står øst for glukose-6-fosfat**, over det glatte ER-et. Den oksidative fasen er én vannrett linje fra glukose-6-fosfat i glykolysen, over toppen av returløpet til glukoneogenesen og inn i området: glukose-6-fosfat → 6-fosfoglukonolakton → 6-fosfoglukonat → ribulose-5-fosfat, med reguleringsmerkene NADPH og NADP⁺ på romben for glukose-6-fosfat-dehydrogenase og buene med NADP⁺ → NADPH under linjen. Den ikke-oksidative fasen fortsetter østover, lagt ut som foreleserens figurer av den: akseptorkjeden ribose-5-fosfat → sedoheptulose-7-fosfat → erytrose-4-fosfat på samme rad, og hvert karbonbytte (transketolase, transaldolase, transketolase) som et kryss med to stoffer inn og to ut og karbonregnskapet under enzymnavnet. Fruktose-6-fosfat og glyseraldehyd-3-fosfat står som stiplede kopier av glykolysens stasjoner. Trinnene er nummerert 1–8, som i forelesningen. Bygget.
- **Reguleringen av fruktose-2,6-bisfosfat** står vest for fruktose-6-fosfat: de to halvdelene av PFK-2/FBPase-2 er to piler i et «øye» mellom fruktose-6-fosfat og fruktose-2,6-bisfosfat, med insulin og glukagon som reguleringsmerker på hver av dem. Virkningen på PFK-1 og FBPase-1 står som reguleringsmerker der. Bygget.
- **Sitronsyresyklusen er en ring** midt i matriks. PDH ligger ved inngangen i vest, β-oksidasjonen under PDH, og begge ender i acetyl-CoA på vestsiden av ringen.
- **Nedbrytningen av fettsyrer går langs vestveggen av mitokondriet og inn i matriks**, i de tre trinnene forelesningen og eksamen bruker. Aktiveringen står i cytosol helt inntil den ytre membranen, mellom peroksisomet og ru ER: fettsyre → acyl-CoA, med acyl-CoA-syntetase som et perifert enzym på cytosolsiden av den ytre membranen og pyrofosfatasen hengende under PPᵢ. Karnitinskyttelen går over begge membranene: CPT-I i den ytre (romben for kontrollpunktet, med malonyl-CoA og AMP som en liten kaskade over), acylkarnitin i intermembranrommet, translokasen i den indre (karnitin ut), og CPT-II på matrikssiden. β-oksidasjonen er en firkantet sløyfe i matriks som gjentas: de fire reaksjonene rundt, og tiolasen tilbake til acyl-CoA. «×7» og «×6» er rundene for palmitoyl-CoA. Acetyl-CoA går til en stiplet kopi over sløyfen, og prikkede ledestreker viser at acetyl-CoA går til ringen, FADH₂ til koenzym Q og NADH til kompleks I. Bygget.
- **Ketogenesen står øst for ringen**, i den østre delen av matriks mellom ringen og den indre membranen. Tiolasen går fra acetyl-CoA opp over navnet, østover over toppen av ringen og ned til acetoacetyl-CoA. Veien går rundt en firkant: ned til HMG-CoA, østover til acetoacetat og opp til β-hydroksybutyrat inntil membranen, og acetonet grener av fra acetoacetat ned mot sørøst. Ketonlegemene brukes ikke i leveren: en stubb fra β-hydroksybutyrat går ut over membranene «til muskel, hjerte og hjerne» (bruken av ketonlegemer er skrevet, men tegnes ikke i levercellen). Bygget.
- **Ureasyklusen ligger på tvers av mitokondriemembranene** nede til høyre, med én halvdel i matriks og én i cytosol.

## Reserverte områder

Rektangler er `[x, y, bredde, høyde]` i verdenskoordinater, slik de står i `layout/world.yaml`.

| Vei (id)                                                             | Område                                             | Hvor                                                                                                |
| -------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `membrane-transport`                                                 | `[1400, 230, 800, 250]`                            | På tvers av plasmamembranen, rett over glukose                                                      |
| `glycolysis`                                                         | `[1300, 520, 1100, 2400]`                          | Loddrett i cytosol. Bygget                                                                          |
| `anaerobic-glycolysis`                                               | `[1300, 2940, 440, 260]`                           | Laktat, sørvest for pyruvat. Bygget                                                                 |
| `gluconeogenesis`                                                    | `[2420, 520, 460, 2400]`                           | Returløp langs østsiden av glykolysen: omgåelsene. Bygget                                           |
| `gluconeogenesis` (ekstra)                                           | `[3040, 1300, 520, 330]`                           | Glukose-6-fosfatase, på tvers av en cisterne i glatt ER                                             |
| `gluconeogenesis-from-glycerol`                                      | `[2440, 1700, 440, 420]`                           | Glyserol inn ved DHAP, inne i returløpet. Bygget                                                    |
| `gluconeogenesis-from-alanine`                                       | `[1760, 2940, 240, 260]`                           | Alanin, rett under pyruvat. Bygget                                                                  |
| `gluconeogenesis-from-lactate`                                       | `[3090, 3070, 830, 240]`                           | PEP-karboksykinase i matriks, under anaplerosen. Bygget                                             |
| `galactose-metabolism`                                               | `[320, 540, 900, 170]`                             | Øverst i vest, inn mot glukose-6-fosfat                                                             |
| `glycogenolysis`                                                     | `[180, 720, 1100, 310]`                            | Vest for glukose-6-fosfat: hele glykogenmetabolismen. Bygget                                        |
| `glycogenesis`, `glycogen-debranching`, `glycogenolysis-liver`       | samme (`within`)                                   | Inne i området til glykogenolysen. Bygget                                                           |
| `glycogenolysis` (ekstra)                                            | `[180, 1030, 140, 210]`                            | Stripen vest for `f26bp-regulation`: avgreningen ender i glukose                                    |
| `f26bp-regulation`                                                   | `[320, 1040, 900, 190]`                            | Vest for fruktose-6-fosfat. Bygget                                                                  |
| `lipid-synthesis`                                                    | `[320, 1460, 900, 220]`                            | Vest for dihydroksyacetonfosfat                                                                     |
| `fructose-metabolism`                                                | `[320, 1720, 900, 190]`                            | Sørvest for triosene                                                                                |
| `2-3-bpg-shunt`                                                      | `[320, 1950, 900, 190]`                            | Vest for 1,3-bisfosfoglyserat og 3-fosfoglyserat                                                    |
| `direct-deamination`                                                 | `[2020, 2930, 860, 210]`                           | Cytosol under linjen fra pyruvat, over peroksisomet (`partOf` aminosyremetabolismen). Bygget        |
| `pentose-phosphate-pathway`                                          | `[2960, 520, 1800, 700]`                           | Øst for glukose-6-fosfat, over det glatte ER-et. Bygget                                             |
| `pentose-phosphate-oxidative-phase`, `-non-oxidative-phase`          | samme (`within`)                                   | De to fasene, inne i området til hele veien. Bygget                                                 |
| `oxphos`                                                             | `[3580, 1980, 2260, 660]`                          | Den rette strekningen øverst i den indre membranen. Bygget                                          |
| `oxphos-succinate`                                                   | `[3760, 2240, 300, 300]`                           | Kompleks II, inne i `oxphos`. Bygget                                                                |
| `atp-synthesis`                                                      | `[4960, 1980, 640, 660]`                           | ATP-syntasen og translokasene, inne i `oxphos`. Bygget                                              |
| `uncoupling`                                                         | `[5620, 1980, 220, 660]`                           | UCP-1 og 2,4-dinitrofenol, østligst i `oxphos`. Bygget                                              |
| `malate-aspartate-shuttle`                                           | `[2880, 1810, 690, 810]`                           | Rundt det nordvestre hjørnet av mitokondriet. Bygget                                                |
| `glycerol-3-phosphate-shuttle`                                       | `[2900, 1920, 480, 400]`                           | Inne i sløyfen til malat-aspartat-skyttelen. Bygget                                                 |
| `pyruvate-oxidation`                                                 | `[3160, 2640, 760, 320]`                           | I matriks, rett innenfor der pyruvat kommer inn. Bygget                                             |
| `tca-cycle`                                                          | `[4000, 2640, 1100, 1200]`                         | Ring midt i matriks. Bygget                                                                         |
| `beta-oxidation`                                                     | `[3120, 3680, 880, 440]`                           | I matriks, under sporet til laktatveien: sløyfen. Kortet står nederst i matriks (`labelAt`). Bygget |
| `fatty-acid-activation`                                              | `[2770, 3490, 160, 430]`                           | Cytosol inntil den ytre membranen (`partOf` β-oksidasjonen). Bygget                                 |
| `carnitine-shuttle`                                                  | `[2940, 3460, 400, 220]`                           | Over begge membranene på vestveggen (`partOf`). Bygget                                              |
| `amino-acid-metabolism`                                              | `[5110, 3295, 570, 300]`                           | Matriks øst for α-ketoglutarat: glutamatdehydrogenase og NH₄⁺. Bygget                               |
| `amino-acid-metabolism` (ekstra)                                     | `[5680, 3295, 380, 200]`                           | Glutamat, over ureasyklusen                                                                         |
| `urea-cycle`                                                         | `[6080, 3295, 960, 845]`                           | Sløyfen over østveggen av mitokondriet, cytosol-delen. Bygget                                       |
| `urea-cycle` (ekstra)                                                | `[5680, 3500, 380, 640]`, `[5300, 3700, 380, 440]` | Matriks-delen av sløyfen og karbamylfosfat                                                          |
| `aspartate-argininosuccinate-shunt`, `urea-synthesis-from-glutamate` | samme som `urea-cycle` (`within`)                  | Uten egne streker: alle trinnene er tegnet av andre veier. Bygget                                   |
| `anaplerosis`                                                        | `[3160, 2970, 830, 100]`                           | Korridoren mellom PDH og β-oksidasjonen. Bygget                                                     |
| `fatty-acid-synthesis`                                               | `[4780, 520, 1220, 1000]`                          | I cytosol over mitokondriet. Sitratskyttelen skal ligge her                                         |
| `ketogenesis`                                                        | `[5440, 2650, 660, 640]`                           | Ketonlegemene, i matriks øst for sitronsyresyklusen. Bygget                                         |
| `acetone-formation`                                                  | samme (`within`)                                   | Acetonet, inne i området til ketogenesen. Bygget                                                    |
| `heme-synthesis`                                                     | `[5120, 3600, 160, 100]`                           | I matriks mellom ringen og karbamylfosfat, ved stubben «til hemsyntese». Antydning                  |

`pyruvate-oxidation`, `tca-cycle` og `anaplerosis` er bygget. De fire siste radene kom med sitronsyresyklusen. Fettsyresyntesen og ketonlegemene var holdt av uten id (se under) og ble soner da veiene fikk id. Området for ketonlegemene var `[5200, 2560, 800, 640]`. Den nederste delen av det er gitt til hemsyntesen, som ikke var med i den første planen, og de øverste 120 enhetene til oksidativ fosforylering (strukturformlene under ATP-syntasen og navnet på matriks).

Oksidativ fosforylering og skytlene kom med moduluke 14. Området for `oxphos` var `[3400, 2100, 2600, 340]`, en stripe over membranen. Det er nå hele intermembranrommet over den rette strekningen og øverste del av matriks, og begynner der den rette strekningen begynner. De tre delene av den (`within: oxphos` i `world.yaml`) og glyserol-3-fosfat-skyttelen (`within: malate-aspartate-shuttle`) er delområder: de ligger inne i området til en større vei og har ikke eget veikort når hele cellen vises. Skytlene var holdt av uten id som `[2560, 2000, 600, 500]`. De ble lagt litt lenger øst, helt inntil mitokondriet, fordi korridoren vest for x = 2880 er holdt av til glukoneogenesen.

Glukoneogenesen kom også med moduluke 14. Returløpet ligger i området som var holdt av til det. Tre av områdene rundt ga fra seg plass: den østre delen av området til anaerob glykolyse (x 1760–2000, der ingenting sto) ble området for alanin, de øverste 240 enhetene av området til β-oksidasjonen ble sporet til laktatveien, og forslaget på det glatte ER-et ble et ekstra område for glukoneogenesen selv. Områdene til variantene og det ekstra området hører til glukoneogenesen (`partOf` i `world.yaml`, eller `within` for glyserol, som ligger inne i returløpet) og har ikke egne veikort: kortet til glukoneogenesen er inngangen. Stubben «til glukoneogenesen» ved oksaloacetat på ringen står som før: veien fortsetter fra stiplede kopier av oksaloacetat ved vestveggen, og stubben er inngangen dit.

Nedbrytningen av fettsyrer og ketonlegemene kom også med moduluke 14. Området til β-oksidasjonen var `[3160, 3320, 760, 800]`. Sløyfen ligger i den nedre delen av det, og området er flyttet dit og litt mot vest, til den indre membranen (`[3120, 3680, 880, 440]`): over den står ledestrekene og kopien av acetyl-CoA, som ikke trenger eget område. Aktiveringen og karnitinskyttelen har fått egne områder langs vestveggen (`partOf: beta-oxidation`, uten egne veikort). Cristae kommer nedenfra og når ikke inn i noen av dem. Området øst for ringen er delt på nytt: ketonlegemene fikk den østre delen inntil membranen (`[5440, 2650, 660, 640]`), der det er fritt for stubben fra sitrat og navnene på isositrat og α-ketoglutarat, og hemsyntesen (ikke tegnet) et mindre område i vest (`[5140, 2920, 280, 260]`). Stubbene «til ketogenese» og «fra β-oksidasjon» ved acetyl-CoA er borte: der går det nå tiolasen og en ledestrek. Porinen og bæreren som sto i membranene der karnitinskyttelen går, og navnet «mikrotubulus», er flyttet litt ned, og porinen på østveggen litt opp, over stubben fra β-hydroksybutyrat (layout/cell.yaml). Navnet på den indre membranen på østveggen er flyttet ned under acetonet (layout/world.yaml). Ribosomene ligger som før.

Glykogenmetabolismen kom også med moduluke 14. Området var `[320, 750, 900, 250]`, holdt av til den planlagte samleveien `glycogen-metabolism`, som er tatt ut: de fire veiene som er skrevet (glykogensyntesen, glykogenolysen, avgreningen og glykogenolysen i lever), har tatt det over. Det var for lite til to spor med en signalkaskade mellom seg, og er utvidet inn i ledig cytosol på tre kanter: 140 mot vest (mot plasmamembranen), 60 mot øst (korridoren mot glykolysen) og 30 opp og ned (luken mot galaktose og reguleringen av fruktose-2,6-bisfosfat). I tillegg har glykogenolysen et ekstra område (`partOf`) i den smale stripen vest for reguleringen av fruktose-2,6-bisfosfat, der avgreningen ender i glukose. Ingen andre områder flyttet seg. Stubben «til glykogen» ved glukose-6-fosfat er borte: der går det nå ekte linjer.

Pentosefosfatveien kom også med moduluke 14. Området var `[2960, 520, 1500, 700]`. Den oksidative fasen står på én vannrett linje, og på en vannrett linje er stasjonsnavnene lange i retningen linjen går: navn, enzymnavn og kofaktorbuer trenger 360–400 enheter mellom stasjonene, mot 240 ellers. Området er derfor utvidet 300 mot øst, inn i den vestre delen av området til fettsyresyntesen (`[4600, 520, 1400, 1000]` → `[4780, 520, 1220, 1000]`). Fettsyresyntesen er ikke tegnet, og ingenting annet flyttet seg. De to fasene ligger i området (`within`) og har ikke egne veikort. Stubben «til pentosefosfatveien» ved glukose-6-fosfat er borte: der går det nå en ekte linje. Sukkerne i den ikke-oksidative fasen står med forkortelsen (Ru5P, R5P …) i nivået «vei» og med navnet lenger inne (`short: mid`). Ribose-5-fosfat har ingen stubb til nukleotidsyntesen: det finnes ingen vei for den å peke på ennå, og den har ikke noe reservert område.

Aminosyrene og ureasyklusen kom med moduluke 15 (del 1). Området til aminosyremetabolismen var `[320, 2180, 900, 380]` i cytosol vest for glykolysen, der antydningen «aminosyrer» sto. Glutamatdehydrogenase og NH₄⁺ står nå i matriks øst for α-ketoglutarat, og glutamat i et ekstra område over ureasyklusen. Den direkte deamineringen er en liten figur i cytosol under linjen fra pyruvat (`partOf` aminosyremetabolismen). Ureasyklusen var `[5250, 3300, 1500, 900]` med en antydning, og er nå en sløyfe over østveggen av mitokondriet med matriks i vest og cytosol i øst; matriks-delen og karbamylfosfat er ekstra områder. Shunten og ureasyntesen fra glutamat har ingen egne streker og ligger i området til ureasyklusen (`within`). Hemsyntesen (ikke tegnet) har fått et lite område mellom ringen og karbamylfosfat og står fortsatt som antydning med familien nitrogen. I nivået «celle» er aminosyremetabolismen en kort strek østover fra α-ketoglutarat med navnet «aminosyrer» i cytosol (over den direkte deamineringen), og ureasyklusen en lukket sløyfe med navnet rett under. Stubben «til og fra aminosyrer» ved α-ketoglutarat er borte, og stubben «til hemsyntese» er kortet inn. Lipidene og kolesterolet er ikke tegnet ennå; antydningene deres står.

Nysyntesen av puriner kom med moduluke 16. Den står loddrett i cytosol mellom mitokondriet og cellemembranen, over ureasyklusen (`[6300, 1500, 740, 1380]`): PRPP, IMP og grenene til AMP og GMP, alle i området til purinsyntesen (`within`). Stripen var fri, men hadde to lysosomer, som er tatt bort, og et peroksisom, som er flyttet litt opp. I nivået «celle» heter veien «puriner». Nedbrytningen til urinsyre står i cytosol sør for mitokondriet (`[4530, 4840, 1900, 600]`): AMP via adenosin og via IMP, og GMP, i samme område (`within`). Tre lysosomer og ett av de små mitokondriene er tatt bort der. De fem andre nukleotidveiene står i en stripe nederst i cytosol, som kom til da cellen ble gjort 800 høyere: nysyntesen av pyrimidiner i én vannrett rad (`[2940, 5550, 3860, 360]`), tymidylat (`[4640, 5920, 1140, 240]`), deoksyribonukleotider (`[2980, 5990, 1480, 190]`), gjenbruk av puriner (`[560, 5600, 1060, 440]`) og kinasene (`[1740, 5600, 1180, 440]`). Dihydroorotatdehydrogenase står i raden, med en merknad om at trinnet skjer i mitokondriet. Karbamylfosfat finnes nå både i matriks (ureasyklusen) og i cytosol (pyrimidinene), så stasjonen i ureasyklusen heter `carbamoyl-phosphate@matrix`. Stripen har også fått ett lysosom og ett lite mitokondrie.

Områder som er holdt av, men som ikke har fått id ennå (de står derfor ikke i `world.yaml`):

- **Etanol:** `[320, 2600, 900, 300]`, nede til venstre i cytosol.
- **Organsamspill (Cori-syklus, lever mot muskel):** ekstracellulærrommet langs toppen. Cori-syklusen er skrevet (`cori-cycle`), men tegnes ikke i cellen: den står som stubber ved laktat og ved glukosen som forlater ER.

Etanol står også som `reserved` i `layout/cell.yaml`, slik at testen holder organellene unna området. På kartet tegnes det som en svakt prikket ramme med navnet i kursiv, i nivået «celle». Det kan ikke velges.

Forslag til et nytt, lite område på en organell. Det står som `proposedZones` i `layout/cell.yaml` og flyttes til `zones` i `world.yaml` når veien får id. På kartet tegnes det som en prikket ramme i aksentfargen, merket «(forslag)». Forslaget for glukose-6-fosfatase på det glatte ER-et sto også her til glukoneogenesen ble tegnet:

- **Peroksisomal β-oksidasjon (`peroxisomal-oxidation`):** `[2270, 3140, 480, 290]`, inne i det store peroksisomet, rett vest for β-oksidasjonen i mitokondriet.

## Celletegningen

Cellen er en levercelle (hepatocytt), tegnet som bakgrunn bak veiene. Organellene er kulisser: de kan ikke velges, og de er skjult for skjermlesere. Alt er tall og navn i `layout/cell.yaml`. Formene regnes ut av `src/cell/`.

- **Verden vokste bare nedover** (fra 4800 til 5700, og med moduluke 16 til 6500). Ingen koordinat og ingen sone flyttet seg. Den nye stripen nederst har cellekjernen med ru og glatt ER, sentrosomet, Golgi-apparatet, lysosomer og små mitokondrier, og gir plass til cristae nederst i det store mitokondriet.
- **Kompartmentene i `world.yaml` beholder `rect`**, men det er nå den logiske boksen (det man flyr til). Formen som tegnes, kommer fra `cell.yaml`.
- **Det store mitokondriet og det store peroksisomet er forstørret** for å gi plass til veiene. De små mitokondriene viser omtrent riktig størrelse.
- **Indre mitokondriemembran er rett på y = 2220** fra x 3560 til 5840, der elektrontransportkjeden skal stå. Cristae kommer nedenfra og når ikke inn i noen sone.
- **Plassholder som skal bort:** GLUT i plasmamembranen over glukose (med navnet «GLUT (glukosetransportør)») fjernes fra `cell.yaml` når `membrane-transport` bygges. Den er stiplet på kartet og merket `placeholder: true`, og vises først fra «reaksjon» (`lod: near`), fordi merket «fra blodet» står oppå den lenger ute. Plassholderne for kompleks I–IV og ATP-syntase er borte: de tegnes nå av veiene selv (`protein` i `layout/oxphos.yaml` og filene ved siden av), med formene i `src/cell/proteins.ts`.
- **Navnet på matriks** står rett under raden med stasjoner i oksidativ fosforylering, øst for stubben til ketogenesen. Lenger vest ville det ligget under veikortet for oksidativ dekarboksylering når hele cellen vises, og lenger opp oppå stasjonene når kartet er zoomet halvveis ut.
- **Navn på proteiner** i tegningen (GLUT, porin og V-ATPase) er merket `hide: enzymes` og tas bort mens enzymnavnene er skjult med «Skjul navn».
- **ER-lumen er et kompartment på kartet** (`er-lumen` i `world.yaml`): den utvidede cisternen i det glatte ER-et, der glukose-6-fosfatase virker. Navnet står under cisternen. Transporten av glukose-6-fosfat inn og glukose ut er ikke med i innholdet, og står som en prikket ledestrek og en stubb.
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
- To veier som deler et trinn, tegner det én gang. Den andre veien fører trinnet opp under `shared`. Har den egne stiplede kopier (`ghosts`) av substrat og produkt, får de en prikket strek med veiens trinnummer mellom seg. Med `sharedJoins` kan den ene enden være stasjonen selv. En variant av en vei kan låne kopiene til veien den hører til (`ghostsFrom`).
- En kopi har ingen strukturformel, om ikke layouten ber om det (`structure` på kopien). Det brukes der et trinn går mellom to kopier, som omgåelsene i glukoneogenesen.
- Når en tegnet vei er valgt, tegnes trinnene dens i veiens retning og alle andre trinn nedtonet. Slik ser man retningen også der to veier deler spor.
- Et reversibelt trinn har et hode i hver ende. Der retningen må være umiskjennelig og de to endene står tett ved samme tegn (suksinat og fumarat under kompleks II), tegnes hodet tilbake lite og blekt (`returnHead: faint`).
- En stasjon der forkortelsen står i stedet for navnet (`short`), får en kortere blank etikett når navnene er skjult, så etiketten ikke ligger over sporet eller tegnet ved siden av.
- Kommer et nytt trinn inn til en stasjon fra en side der ingen andre pilhoder står, kan det holdes utenfor tellingen av trange stasjoner (`crowd: false`), så pilhodene som sto der fra før, ikke endrer størrelse.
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

## Tilpass med en moduluke valgt

«Tilpass» viser det uken har tegnet. Får alt plass samlet i nivået «vei», vises alt. Ellers vises den største sammenhengende blokken av ukens veier som får plass (`src/map/fit.ts`): veier som hører sammen (`within` og `partOf` i `world.yaml`), regnes som én enhet, og blokken vokser fra enheten man står ved (når kartet åpnes: ukens første) til naboene så lenge alt får plass. Er enheten for stor alene, er det den største blokken rundt en av naboene. I moduluke 14 i et vindu på 1280 × 720 er det elektrontransportkjeden med skytlene. Får ingen blokk plass (telefon), vises starten av veien man står ved, som når man velger veien. Uten ukevalg er «Tilpass» som før.
