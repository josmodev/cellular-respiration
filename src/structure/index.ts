// Offentlig flate for strukturformlene. Kartet importerer herfra.
export { default as Structure } from './Structure.svelte'
export { default as StructureG } from './StructureG.svelte'
export {
  layoutStructure,
  structureBox,
  structureDetail,
  structureTags,
  STRUCTURE_FULL_PHOSPHATE_SIZE,
  STRUCTURE_MIN_SIZE,
  STRUCTURE_NUMBERS_SIZE,
  type Box,
  type StructureDetail,
  type StructureGeometry,
  type StructureRenderOptions,
} from './geometry'
export {
  getStructure,
  loadStructures,
  type StructureLoadResult,
  type StructureProblem,
} from './load'
export type { Structure as StructureData } from './schema'
