// Offentlig flate for strukturformlene. Kartet importerer herfra.
export { default as Structure } from './Structure.svelte'
export { default as StructureG } from './StructureG.svelte'
export {
  layoutStructure,
  structureAtomPoint,
  structureBox,
  structureDetail,
  structureLevels,
  structureOffset,
  structureTags,
  STRUCTURE_FULL_PHOSPHATE_SIZE,
  STRUCTURE_MIN_SIZE,
  STRUCTURE_NUMBERS_SIZE,
  type AbbreviationLevel,
  type Box,
  type GroupBoxPrimitive,
  type StructureDetail,
  type StructureFit,
  type StructureGeometry,
  type StructurePlacement,
  type StructureRenderOptions,
} from './geometry'
export { alignFigures, type AlignedFigures, type FigureItem } from './figure'
export {
  getStructure,
  loadStructures,
  pairOf,
  type StructureLoadResult,
  type StructureProblem,
} from './load'
export type { Structure as StructureData } from './schema'
