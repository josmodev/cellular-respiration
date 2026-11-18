# 3D-strukturer av enzymer og hormoner

Hvordan 3D-visningen virker, hvordan oppslagene i `proteins/` er skrevet, og hvordan du kontrollerer dem. Alt er utkast til du har sett over det.

## Hva som vises

Detaljpanelet for et trinn har en del som heter «3D-struktur» når enzymet har et oppslag. Det samme gjelder panelet for insulin og glukagon. Hvert oppslag er et kort med navn, oppføring i databasen, metode, oppløsning, organisme, antall kjeder og en setning om hva du bør se etter.

Kortet henter ingenting fra nettet av seg selv. Først når du trykker **Vis 3D-struktur**, lastes visningsprogrammet og koordinatene. Da kan du:

- dra for å dreie, rulle eller knipe for å zoome, og bruke piltastene, `+`, `-` og `0` når 3D-flaten har fokus
- bytte mellom **Bånd** (kjeden som bånd, med helikser og β-tråder) og **Overflate**
- fargelegge etter **Kjede** eller **Sekundærstruktur** (α-heliks, β-flak, annet)
- slå **Ligander** av og på (substrater, kofaktorer, ioner)
- trykke på en ligand eller et aktivt sete under «Finn i strukturen» for å zoome inn. For en ligand tegnes aminosyrene rundt og bindingene til dem. Nærbilder vises alltid som bånd: velger du **Overflate** mens du er zoomet inn, zoomer visningen ut igjen
- peke på et atom for å se hvilken aminosyre det hører til
- åpne **Fullskjerm**, **Nullstill** visningen eller **Lukk 3D**

Høyst to 3D-visninger er åpne samtidig. Åpner du en tredje, lukkes den eldste. Det holder minnebruken nede på telefon.

Alle oppslagene kan sees samlet på `/protein-preview.html` når du kjører `npm run dev`.

## Hvor dataene kommer fra

| Kilde                                           | Hva                                                         | Lisens    |
| ----------------------------------------------- | ----------------------------------------------------------- | --------- |
| RCSB Protein Data Bank (`models.rcsb.org`)      | Målte strukturer, hentet som BinaryCIF (0,2–2,5 MB)         | CC0 1.0   |
| AlphaFold Protein Structure Database (EMBL-EBI) | Forutsagte modeller av én kjede, som reserve                | CC BY 4.0 |
| Mol\* (`molstar`, MIT)                          | Visningsprogrammet. Ligger i appen, hentes ved første klikk | MIT       |

- Koordinatfilene ligger ikke i repoet. De hentes fra databasen hver gang (nettleseren kan mellomlagre dem).
- Uten nett viser kortet en forklaring og en lenke til oppføringen. Resten av kartet virker som før.
- Forespørslene sendes uten informasjonskapsler og uten henvisning til siden de kommer fra. Databasen ser likevel IP-adressen din og hvilken oppføring du ber om, som ved et vanlig besøk på siden deres.
- En AlphaFold-modell er regnet ut av et dataprogram og er ikke målt. Den viser én kjede uten ligander. Kortet sier det tydelig når den er valgt.

## Skrive et oppslag (`proteins/*.yaml`)

Én fil per område, og hver fil er en liste. Skjemaet står i [`src/protein/schema.ts`](../src/protein/schema.ts). Felt merket med stjerne er påkrevd.

```yaml
- id: gapdh # * unik blant strukturene
  target: { enzyme: gapdh-enzyme } # * enzym-id, eventuelt med isozymes: [...], eller { metabolite: insulin }
  name: { nb: ..., en: ..., abbr: GAPDH } # *
  components: # * én innføring per type kjede
    - { label: ..., gene: GAPDH, uniprot: P04406, chains: [O, P, Q, R] }
  pdb: # målt struktur
    id: 1U8F # * fire tegn, store bokstaver
    method: x-ray # * x-ray | cryo-em | nmr
    resolution: 1.75 # ångström, påkrevd unntatt for NMR
    organism: Homo sapiens # *
    assembly: '1' # biologisk enhet hos RCSB. Utelatt = filen slik den er deponert
    chainCount: 4 # * antall kjeder i det som vises
    note: ... # forbehold: mutasjoner, annen art, manglende deler
    verifiedAt: https://www.rcsb.org/structure/1U8F # *
  alphafold: # forutsagt modell, valgfri
    uniprot: P04406 # *
    organism: Homo sapiens # *
    verifiedAt: https://alphafold.ebi.ac.uk/entry/P04406 # *
  ligands: # det som er verdt å finne i strukturen
    - comp: NAD # * komponent-id i PDB
      name: { nb: NAD⁺, en: NAD⁺ } # *
      role: cofactor # * substrate | product | substrate-analog | cofactor | metal-ion | allosteric-effector | inhibitor | other
      note: ...
  highlights: # aminosyrer som kan utheves
    - id: active-site # *
      label: Aktivt sete (Cys152, kjede P) # *
      ranges: [{ chain: P, from: 152, to: 152 }] # * nummerering som i PDB-filen
      note: ...
  caption: ... # * én til to setninger om hva man bør se etter
  review: # *
    status: draft
    sources: [{ source: rcsb-pdb, loc: 1U8F }, { source: uniprot, loc: P04406 }]
    note: 'Ikke fra forelesning: ...'
```

Regler:

- **Slå opp, aldri gjett.** PDB-id, UniProt-nummer, metode, oppløsning, organisme, kjeder og ligander hentes fra databasene. Feltet `verifiedAt` er siden du kontrollerte mot.
- **Menneske først.** Velg en human struktur med god oppløsning og gjerne med substrat eller kofaktor bundet. Finnes ingen, bruk en homolog, skriv arten i `organism`, og forklar det i `pdb.note`.
- **Selve strukturen er ikke forelesningsstoff.** `review.note` begynner med «Ikke fra forelesning», og sier hva forelesningen eventuelt dekker. Testene krever det.
- **Vær forsiktig i `caption`.** Skriv det du kan se i strukturen eller har fra kilden. Påstander om hvilket sete som er hvilket hører hjemme i `note` med forbehold når de ikke er slått opp.
- **Nummerering.** `ranges` bruker numrene i PDB-filen. De er ofte én lavere enn UniProts numre, fordi filen ikke teller med den første aminosyren. Skriv forskjellen i `note`.
- `target.enzyme` kan peke på et enzym som ikke er lagt inn ennå. Da gir valideringen en advarsel, og strukturen vises bare i forhåndsvisningen.

## Slik ble oppslagene kontrollert

Oppslagene ble gjort i november 2026:

1. UniProt-nummer, gennavn og henvisninger til PDB fra UniProts REST-API, for det humane proteinet.
2. Metode, oppløsning, organisme, kjeder, ligander og biologisk enhet fra RCSBs data-API for hver valgt oppføring.
3. Hvor ligandene sitter (hvilken kjede, hvor langt fra hverandre) regnet ut fra koordinatene.
4. Aktive seter fra UniProt, kontrollert mot aminosyren som faktisk står på det nummeret i PDB-filen.
5. Hver struktur åpnet i visningen: antall kjeder stemte med `chainCount`, og alle ligander og uthevinger ble funnet.

Etterpå ble alle 34 oppslagene kontrollert en gang til, uavhengig av den første runden:

- Hver PDB-id ble slått opp på nytt hos RCSB og hvert UniProt-nummer hos UniProt: proteinet, organismen, metoden, oppløsningen, kjedene i den biologiske enheten og ligandene stemte for alle. Ingen oppføring ble byttet ut.
- Isoformene av pyruvatkinase ble kontrollert mot sekvensen: 3BJF inneholder M2-segmentet og 3SRF M1-segmentet.
- Hvor ligandene sitter, ble målt på nytt i koordinatfilene. Det førte til én retting: i PFK-1 ligger fruktose-1,6-bisfosfat 37 Å fra fruktose-6-fosfat og ikke i det aktive setet, så det er ikke lenger merket som «produkt».
- Sidetallene i forelesningene ble sammenlignet med lysbildene.

Det som ikke er kontrollert, er om teksten i `caption` og `note` stemmer med læreboka, og om du er enig i hva som er verdt å se etter. Det er din kontroll.

## Kontroll: fra utkast til sjekket

1. Åpne `/protein-preview.html` og gå gjennom kortene.
2. Åpne lenken til RCSB eller AlphaFold DB og sammenlign metode, oppløsning og organisme.
3. Les `caption` og merknaden, og se om du finner det som beskrives i 3D-visningen.
4. Rett det som er feil, i YAML-filen. Sett `status: checked` med kilde og `checkedOn` når du er fornøyd.
5. Kjør `npm run check`.

## Hva som ikke er med

- Hele PDH-komplekset og hele α-ketoglutarat-dehydrogenasekomplekset finnes ikke som én struktur med atomdetaljer. De vises del for del (E1, kjernen av E2 og E3).
- E3-bindende protein (PDHX) i PDH-komplekset har ikke eget oppslag.
- Bare leverformen av PFK-1 er med. Muskelformen finnes bare i lav oppløsning.
- Insulin og glukagon vises som ferdige hormoner. Reseptorene er ikke med.
- Enzymene i elektrontransportkjeden, glukoneogenesen og de andre veiene er ikke slått opp ennå.
