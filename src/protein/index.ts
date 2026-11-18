// Offentlig flate for 3D-strukturene. Kartet importerer herfra.
// Mol* (viewer.ts) er med vilje ikke eksportert: den lastes bare av ProteinViewer.svelte.
export { default as ProteinViewer } from './ProteinViewer.svelte'
export {
  formatProteinProblem,
  indexProteins,
  loadProteins,
  proteinIndex,
  resolveEnzymeId,
  validateProteins,
  type ProteinIndex,
  type ProteinLoadResult,
  type ProteinProblem,
} from './load'
export type { ProteinEntry } from './schema'
