// Skjema for 3D-strukturer av enzymer, enzymkomplekser og hormoner (proteins/*.yaml).
//
// En innføring sier hvilken oppføring i Protein Data Bank (PDB) eller AlphaFold DB som
// viser proteinet, og hva man bør se etter. Koordinatene ligger ikke i repoet: de hentes
// fra RCSB eller AlphaFold DB først når brukeren ber om 3D-visningen.
//
// Alt her er slått opp (UniProt, RCSB, AlphaFold DB) og er utkast til studenten har
// kontrollert det. Feltene er strenge, slik at en skrivefeil i en YAML-nøkkel gir feil.
import { z } from 'zod'
import { Id, Name, Review } from '../model/schema'

const Nb = z.string().min(1)

/** Klassisk PDB-id: fire tegn, først et siffer, store bokstaver. F.eks. `1CZA`. */
export const PDB_ID_PATTERN = /^[1-9][A-Z0-9]{3}$/
/** UniProt-aksesjonsnummer slik UniProt selv definerer mønsteret. F.eks. `P19367`. */
export const UNIPROT_PATTERN =
  /^([OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2})$/
/** Id for en kjemisk komponent i PDB (ligand, ion, modifisert aminosyre). F.eks. `ATP`, `A1JEB`. */
export const CHEM_COMP_PATTERN = /^[A-Z0-9]{1,5}$/
/** Kjede-id slik forfatterne har satt den (auth_asym_id). F.eks. `A`, `0`, `AA`. */
export const CHAIN_PATTERN = /^[A-Za-z0-9]{1,4}$/

export const PdbId = z
  .string()
  .regex(PDB_ID_PATTERN, 'PDB-id skrives med fire tegn og store bokstaver, f.eks. "1CZA"')
export const UniProtId = z
  .string()
  .regex(UNIPROT_PATTERN, 'UniProt-aksesjonsnummer skrives som f.eks. "P19367"')
const ChemComp = z
  .string()
  .regex(CHEM_COMP_PATTERN, 'komponent-id skrives med store bokstaver og tall, f.eks. "ATP"')
const Chain = z.string().regex(CHAIN_PATTERN, 'kjede-id skrives som i PDB-filen, f.eks. "A"')
const HttpsUrl = z.string().regex(/^https:\/\/\S+$/, 'lenken må være en https-adresse')

/**
 * Hva strukturen hører til i resten av innholdet: et enzym (eventuelt bestemte isoenzymer)
 * eller en metabolitt (hormonene ligger som metabolitter med `kind: signal`).
 */
export const ProteinTarget = z
  .strictObject({
    /** Enzym-id fra content/enzymes/. */
    enzyme: Id.optional(),
    /** Isoenzym-id-er innenfor enzymet. Tom liste = gjelder enzymet som helhet. */
    isozymes: z.array(Id).default([]),
    /** Metabolitt-id fra content/metabolites.yaml (hormoner). */
    metabolite: Id.optional(),
  })
  .refine((t) => (t.enzyme === undefined) !== (t.metabolite === undefined), {
    message: 'oppgi enten enzyme eller metabolite (ikke begge)',
  })
  .refine((t) => t.isozymes.length === 0 || t.enzyme !== undefined, {
    message: 'isozymes krever enzyme',
  })

/** Én type polypeptidkjede i strukturen (en «entity» i PDB). */
export const ProteinComponent = z.strictObject({
  /** Hva kjeden er, slik det skal stå i listen: «E1α», «A-kjeden». */
  label: Nb,
  /** Gennavn fra UniProt. */
  gene: z.string().min(1).optional(),
  /** UniProt-aksesjonsnummer for proteinet kjeden kommer fra. */
  uniprot: UniProtId.optional(),
  /** Kjede-id-ene (auth_asym_id) i den viste modellen. */
  chains: z.array(Chain).min(1),
})

/** Eksperimentelt bestemt struktur i Protein Data Bank. */
export const PdbModel = z
  .strictObject({
    id: PdbId,
    method: z.enum(['x-ray', 'cryo-em', 'nmr']),
    /** Oppløsning i ångström, slik RCSB oppgir den. Utelates for NMR. */
    resolution: z.number().positive().optional(),
    /** Organismen proteinet i oppføringen kommer fra (vitenskapelig navn). */
    organism: z.string().min(1),
    /**
     * Hvilken biologisk enhet (assembly) som vises, med RCSBs nummer. Utelatt = modellen
     * slik den er deponert.
     */
    assembly: z
      .string()
      .regex(/^[1-9][0-9]*$/, 'assembly er RCSBs nummer, f.eks. "1"')
      .optional(),
    /** Antall polypeptidkjeder i det som vises, slik RCSB oppgir det for enheten. */
    chainCount: z.number().int().positive(),
    /** Forbehold om selve oppføringen: mutasjoner, manglende domener, annen art. */
    note: Nb.optional(),
    /** Siden opplysningene er kontrollert mot. */
    verifiedAt: HttpsUrl,
  })
  .refine((m) => m.method === 'nmr' || m.resolution !== undefined, {
    message: 'resolution er påkrevd for x-ray og cryo-em',
  })

/** Forutsagt modell i AlphaFold DB. Reserve når det ikke finnes en god eksperimentell struktur. */
export const AlphaFoldModel = z.strictObject({
  /** UniProt-aksesjonsnummeret modellen er laget for (oppføringen heter AF-<nummer>-F1). */
  uniprot: UniProtId,
  /** Organismen sekvensen kommer fra. */
  organism: z.string().min(1),
  verifiedAt: HttpsUrl,
})

/** Et lite molekyl eller ion i strukturen som det er verdt å se på. */
export const ProteinLigand = z.strictObject({
  /** Komponent-id i PDB, f.eks. `ATP`. Må finnes i den viste oppføringen. */
  comp: ChemComp,
  name: Name,
  role: z.enum([
    'substrate',
    'product',
    'substrate-analog',
    'cofactor',
    'metal-ion',
    'allosteric-effector',
    'inhibitor',
    'other',
  ]),
  note: Nb.optional(),
})

/** Et sammenhengende utsnitt av én kjede, med forfatternes nummerering (auth_seq_id). */
export const ResidueRange = z
  .strictObject({
    chain: Chain,
    from: z.number().int(),
    to: z.number().int(),
  })
  .refine((r) => r.to >= r.from, { message: 'to kan ikke være mindre enn from' })

/** Aminosyrer som kan utheves i visningen: en kjede, et domene eller et aktivt sete. */
export const ProteinHighlight = z.strictObject({
  /** Unik innenfor innføringen. */
  id: Id,
  label: Nb,
  ranges: z.array(ResidueRange).min(1),
  note: Nb.optional(),
})

export const ProteinEntry = z
  .strictObject({
    /** Unik blant proteinstrukturene. Brukes i lenker og i forhåndsvisningen. */
    id: Id,
    target: ProteinTarget,
    name: Name,
    /** Kjedene i strukturen, én innføring per type kjede. */
    components: z.array(ProteinComponent).min(1),
    pdb: PdbModel.optional(),
    alphafold: AlphaFoldModel.optional(),
    ligands: z.array(ProteinLigand).default([]),
    highlights: z.array(ProteinHighlight).default([]),
    /** Én til to setninger om hva man bør se etter. */
    caption: Nb,
    review: Review,
  })
  .refine((entry) => entry.pdb !== undefined || entry.alphafold !== undefined, {
    message: 'oppgi minst én av pdb og alphafold',
  })
  .superRefine((entry, ctx) => {
    const unique = (
      values: readonly string[],
      path: (index: number) => PropertyKey[],
      what: string,
    ) => {
      const seen = new Set<string>()
      values.forEach((value, index) => {
        if (seen.has(value)) {
          ctx.addIssue({
            code: 'custom',
            path: path(index),
            message: `«${value}» er brukt to ganger i ${what}`,
          })
        }
        seen.add(value)
      })
    }
    unique(
      entry.ligands.map((l) => l.comp),
      (i) => ['ligands', i, 'comp'],
      'ligands',
    )
    unique(
      entry.highlights.map((h) => h.id),
      (i) => ['highlights', i, 'id'],
      'highlights',
    )
    // En utheving må peke på en kjede som er ført opp i components.
    const chains = new Set(entry.components.flatMap((c) => c.chains))
    entry.highlights.forEach((highlight, h) => {
      highlight.ranges.forEach((range, r) => {
        if (!chains.has(range.chain)) {
          ctx.addIssue({
            code: 'custom',
            path: ['highlights', h, 'ranges', r, 'chain'],
            message: `kjeden «${range.chain}» står ikke i components`,
          })
        }
      })
    })
    // Ligander og uthevinger viser til den eksperimentelle oppføringen.
    if (entry.pdb === undefined && (entry.ligands.length > 0 || entry.highlights.length > 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['pdb'],
        message:
          'ligands og highlights krever en PDB-oppføring (en AlphaFold-modell har ingen ligander)',
      })
    }
  })

export type ProteinTarget = z.infer<typeof ProteinTarget>
export type ProteinComponent = z.infer<typeof ProteinComponent>
export type PdbModel = z.infer<typeof PdbModel>
export type AlphaFoldModel = z.infer<typeof AlphaFoldModel>
export type ProteinLigand = z.infer<typeof ProteinLigand>
export type ResidueRange = z.infer<typeof ResidueRange>
export type ProteinHighlight = z.infer<typeof ProteinHighlight>
export type ProteinEntry = z.infer<typeof ProteinEntry>
