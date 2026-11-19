// Ett felles format for alt som kan være galt med innholdet: YAML-feil, skjemafeil
// og brudd på reglene i validate.ts. Meldingene vises både i testutskrift og i appen.

export type Severity = 'error' | 'warning'

export type ProblemCode =
  // lasting
  | 'yaml-syntax'
  | 'unknown-file'
  | 'wrong-root'
  | 'schema'
  // validering
  | 'duplicate-id'
  | 'unknown-reference'
  | 'unpaired-metabolite'
  | 'reverse-irreversible'
  | 'planned-has-steps'
  | 'active-no-steps'
  | 'drafted-has-layout'
  | 'no-main-participant'
  | 'continuity'
  | 'conserved-pair'
  | 'carbon-balance'
  | 'net-mismatch'
  | 'highlight-not-participant'
  | 'highlight-no-structure'
  | 'highlight-unknown-tag'
  | 'highlight-no-origin'
  | 'align-not-participant'
  | 'align-unknown-atom'
  | 'cofactor-no-structure'
  | 'layout-structure-atom'
  | 'layout-missing'
  | 'layout-node-missing'
  | 'layout-node-unused'
  | 'layout-node-duplicate'
  | 'layout-node-unplaced'
  | 'layout-edge-unused'
  | 'layout-edge-skipped'
  | 'layout-shared'
  | 'layout-lead'
  | 'layout-protein'
  | 'layout-cascade'
  | 'layout-pendant'
  | 'zone-within'
  | 'driven-by'
  | 'layout-file-name'
  | 'fact-source'
  | 'cell-art'
  | 'source-module-week'
  | 'source-no-module-week'
  | 'module-week-duplicate'
  | 'far-map'

export interface Problem {
  severity: Severity
  code: ProblemCode
  /** Norsk, lesbar uten de andre feltene. */
  message: string
  /** Sti fra repo-roten, f.eks. `content/reactions/glycolysis.yaml`. */
  file?: string
  /** 1-basert linje der innføringen starter i filen. */
  line?: number
  /** `type:id`, f.eks. `reaction:pfk1` eller `layout:glycolysis`. */
  entity?: string
  /** Feltsti inne i innføringen, f.eks. `participants[1].m`. */
  path?: string
}

/** `content/x.yaml:12 › reaction:pfk1 › participants[1].m: melding` */
export function formatProblem(p: Problem): string {
  const where = [
    p.file ? (p.line ? `${p.file}:${p.line}` : p.file) : undefined,
    p.entity,
    p.path,
  ].filter((part): part is string => !!part)
  const prefix = p.severity === 'warning' ? 'advarsel: ' : ''
  return where.length > 0 ? `${prefix}${where.join(' › ')}: ${p.message}` : `${prefix}${p.message}`
}

export function errorsOf(problems: readonly Problem[]): Problem[] {
  return problems.filter((p) => p.severity === 'error')
}

export function warningsOf(problems: readonly Problem[]): Problem[] {
  return problems.filter((p) => p.severity === 'warning')
}

/** Zod-sti → `participants[1].m` */
export function formatPath(path: readonly PropertyKey[]): string {
  let out = ''
  for (const key of path) {
    if (typeof key === 'number') out += `[${key}]`
    else out += out ? `.${String(key)}` : String(key)
  }
  return out
}
