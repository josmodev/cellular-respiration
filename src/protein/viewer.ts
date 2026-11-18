// 3D-visningen: en tynn innpakning rundt Mol* (molstar), uten Mol*s eget grensesnitt.
//
// Dette er den eneste filen som importerer molstar. Den lastes bare med `import()` fra
// ProteinViewer.svelte når brukeren ber om 3D-visningen, slik at biblioteket (rundt 3 MB,
// under 1 MB komprimert) havner i en egen fil og ikke i appens første nedlasting.
//
// Filen henter ingenting fra nettet selv. Den får koordinatene som bytes fra komponenten.
import { PluginContext } from 'molstar/lib/mol-plugin/context'
import { DefaultPluginSpec } from 'molstar/lib/mol-plugin/spec'
import { MolScriptBuilder as MS } from 'molstar/lib/mol-script/language/builder'
import type { Expression } from 'molstar/lib/mol-script/language/expression'
import { Script } from 'molstar/lib/mol-script/script'
import { StructureElement, StructureSelection } from 'molstar/lib/mol-model/structure'
import type { Structure } from 'molstar/lib/mol-model/structure'
import { createStructureRepresentationParams } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params'
import type { StructureRepresentationBuiltInProps } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params'
import type { StateObjectSelector } from 'molstar/lib/mol-state'
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra'
import { Color } from 'molstar/lib/mol-util/color'
import { type CameraKeyAction, type CameraPose, dolly, orbit } from './camera'
import { type Coloring, ProteinLoadError, type Representation, surfaceKind } from './helpers'
import type { ResidueRange } from './schema'

/** Farger som 0xRRGGBB, hentet fra appens tema av komponenten. */
export interface ViewerColors {
  background: number
  /** Uthevede aminosyrer. */
  highlight: number
  helix: number
  sheet: number
  /** Alt som verken er heliks eller β-flak. */
  coil: number
}

export interface ViewerLoadRequest {
  /** Koordinatfilen: BinaryCIF som bytes eller mmCIF som tekst. */
  data: Uint8Array<ArrayBuffer> | string
  label: string
  /** Biologisk enhet med RCSBs nummer. Utelatt = modellen slik den er deponert. */
  assembly?: string
  /** Komponent-id-ene som skal kunne finnes igjen (ligander). */
  ligands: readonly string[]
  highlights: readonly { id: string; ranges: readonly ResidueRange[] }[]
  representation: Representation
  coloring: Coloring
  ligandsVisible: boolean
}

export interface ViewerModelInfo {
  /** Antall atomer i det som vises (alle kopier i en sammensatt enhet). */
  atoms: number
  /** Antall polypeptidkjeder i det som vises. */
  polymerChains: number
  polymerResidues: number
  /** Komponent-id → antall atomer funnet. 0 = finnes ikke i modellen. */
  ligandAtoms: Record<string, number>
  /** Uthevings-id → antall aminosyrer funnet. 0 = området finnes ikke i modellen. */
  highlightResidues: Record<string, number>
  /** Sant når modellen har annet enn proteinkjeder å vise (ligander, ioner, sukker, lipider). */
  hasLigands: boolean
}

export interface ProteinViewerHandle {
  load(request: ViewerLoadRequest): Promise<ViewerModelInfo>
  setRepresentation(representation: Representation): Promise<void>
  setColoring(coloring: Coloring): Promise<void>
  setLigandsVisible(visible: boolean): Promise<void>
  /** Zoomer inn på første forekomst av liganden og viser aminosyrene rundt den. */
  focusLigand(comp: string): Promise<boolean>
  /** Merker aminosyrene i en utheving og zoomer inn på dem. Få aminosyrer tegnes også som pinner. */
  focusHighlight(id: string): Promise<boolean>
  /** Fjerner utheving og nærbilde. */
  clearFocus(): void
  resetView(): Promise<void>
  /** Tastaturstyring: drei, zoom eller nullstill. */
  moveCamera(action: CameraKeyAction): void
  setColors(colors: ViewerColors): Promise<void>
  resize(): void
  /** Kalles med navnet på det pekeren står over, eller null. */
  onHover(listener: (label: string | null) => void): void
  /** Frigjør WebGL-konteksten og alt minne. Visningen kan ikke brukes etterpå. */
  dispose(): void
}

type Selector = StateObjectSelector

/** «<b>GLC</b> 919 | Chain N» → «GLC 919 | Chain N». Etikettene fra Mol* er små HTML-biter. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function ligandExpression(comp: string): Expression {
  return MS.struct.generator.atomGroups({
    'residue-test': MS.core.rel.eq([MS.ammp('label_comp_id'), comp]),
  })
}

function rangesExpression(ranges: readonly ResidueRange[]): Expression {
  return MS.struct.combinator.merge(
    ranges.map((range) =>
      MS.struct.generator.atomGroups({
        'chain-test': MS.core.rel.eq([MS.ammp('auth_asym_id'), range.chain]),
        'residue-test': MS.core.rel.inRange([MS.ammp('auth_seq_id'), range.from, range.to]),
      }),
    ),
  )
}

function lociOf(structure: Structure, expression: Expression): StructureElement.Loci {
  return StructureSelection.toLociWithSourceUnits(
    Script.getStructureSelection(expression, structure),
  )
}

/** Uthevinger med så få aminosyrer tegnes også som kuler og pinner, så sidekjedene synes. */
const STICKS_MAX_RESIDUES = 12

/**
 * Lager en visning i `host`. Kaster ProteinLoadError('no-webgl') når nettleseren ikke
 * kan gi en WebGL-kontekst.
 */
export async function createViewer(
  host: HTMLDivElement,
  colors: ViewerColors,
): Promise<ProteinViewerHandle> {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none'
  canvas.setAttribute('aria-hidden', 'true')
  host.append(canvas)

  const plugin = new PluginContext(DefaultPluginSpec())
  let disposed = false
  const subscriptions: { unsubscribe(): void }[] = []
  const dispose = () => {
    if (disposed) return
    disposed = true
    for (const subscription of subscriptions) subscription.unsubscribe()
    // Mol* tvinger frem «context lost», slik at nettleseren får WebGL-konteksten tilbake
    // med en gang og ikke først når søppeltømmeren kommer forbi.
    plugin.dispose()
    canvas.remove()
  }

  try {
    await plugin.init()
    if (!(await plugin.initViewerAsync(canvas, host)) || !plugin.canvas3d) {
      throw new ProteinLoadError('no-webgl')
    }
  } catch (error) {
    dispose()
    throw error instanceof ProteinLoadError
      ? error
      : new ProteinLoadError('no-webgl', String(error))
  }

  let current = colors
  const applyCanvasColors = () => {
    plugin.canvas3d?.setProps({
      renderer: {
        backgroundColor: Color(current.background),
        selectColor: Color(current.highlight),
        selectStrength: 0.8,
      },
      marking: { selectEdgeColor: Color(current.highlight) },
      camera: {
        // Aksekorset i hjørnet sier ingenting om et protein.
        helper: { axes: { name: 'off', params: {} } },
        // Vi styrer kameraet selv (homeView). Ellers nullstiller Mol* kameraet på eget
        // initiativ når scenen endres, og stanser kamerabevegelser som er i gang.
        manualReset: true,
      },
    })
  }
  applyCanvasColors()

  let structure: Selector | undefined
  let polymer: Selector | undefined
  let polymerRepr: Selector | undefined
  let hetero: { component: Selector; repr?: Selector }[] = []
  let representation: Representation = 'cartoon'
  let coloring: Coloring = 'chain'
  let ligandLoci = new Map<string, StructureElement.Loci>()
  let highlightLoci = new Map<
    string,
    { loci: StructureElement.Loci; residues: number; expression: Expression }
  >()
  let highlightSticks: Selector | undefined

  const data = (): Structure | undefined => structure?.data as Structure | undefined

  function polymerProps(): StructureRepresentationBuiltInProps {
    const atoms = data()?.elementCount ?? 0
    const type = representation === 'cartoon' ? 'cartoon' : surfaceKind(atoms)
    if (coloring === 'secondary-structure') {
      const helix = Color(current.helix)
      const sheet = Color(current.sheet)
      const coil = Color(current.coil)
      return {
        type,
        color: 'secondary-structure',
        colorParams: {
          saturation: 0,
          lightness: 0,
          colors: {
            name: 'custom',
            params: {
              alphaHelix: helix,
              threeTenHelix: helix,
              piHelix: helix,
              betaStrand: sheet,
              betaTurn: coil,
              coil,
              bend: coil,
              turn: coil,
              dna: coil,
              rna: coil,
              carbohydrate: coil,
            },
          },
        },
      }
    }
    // Hver kjede får sin egen farge, også kopiene i en sammensatt enhet (der alle
    // kopiene har samme kjede-id).
    return { type, color: 'polymer-index' }
  }

  async function updatePolymer(): Promise<void> {
    const s = data()
    if (!polymer || !s) return
    if (!polymerRepr) {
      polymerRepr = await plugin.builders.structure.representation.addRepresentation(
        polymer,
        polymerProps(),
      )
      return
    }
    await plugin
      .build()
      .to(polymerRepr)
      .update(createStructureRepresentationParams(plugin, s, polymerProps()))
      .commit()
  }

  async function setLigandsVisible(visible: boolean): Promise<void> {
    for (const item of hetero) {
      if (visible && !item.repr) {
        item.repr = await plugin.builders.structure.representation.addRepresentation(
          item.component,
          {
            // Litt tykkere enn nærbildet til Mol* (0,22), så ligandene beholder grå
            // karbonatomer og skiller seg fra aminosyrene rundt, som får kjedens farge.
            type: 'ball-and-stick',
            typeParams: { sizeFactor: 0.26 },
            color: 'element-symbol',
            colorParams: { carbonColor: { name: 'element-symbol', params: {} } },
          },
        )
      } else if (!visible && item.repr) {
        await plugin.build().delete(item.repr.ref).commit()
        item.repr = undefined
      }
    }
  }

  async function removeHighlightSticks(): Promise<void> {
    if (!highlightSticks) return
    const ref = highlightSticks.ref
    highlightSticks = undefined
    await plugin.build().delete(ref).commit()
  }

  function clearFocus(): void {
    plugin.managers.structure.focus.clear()
    plugin.managers.interactivity.lociSelects.deselectAll()
    void removeHighlightSticks()
  }

  /**
   * Hele strukturen sett forfra. Uten en fast retning ville Mol* beholdt retningen
   * brukeren har dreid til, og «Nullstill» ville bare zoomet ut.
   */
  function homeView(durationMs: number): void {
    plugin.canvas3d?.requestCameraReset({
      durationMs,
      snapshot: (scene, camera) =>
        camera.getInvariantFocus(
          scene.boundingSphereVisible.center,
          scene.boundingSphereVisible.radius,
          Vec3.create(0, 1, 0),
          Vec3.create(0, 0, -1),
        ),
    })
  }

  /**
   * Venter til Mol* er ferdig med å bygge om scenen. Kameraet må ikke settes i bevegelse
   * før det: når nye figurer legges inn i scenen, stanser Mol* en kamerabevegelse som er i
   * gang, og bildet blir stående halvveis.
   */
  async function settle(): Promise<void> {
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await frame()
    for (let i = 0; i < 200 && !disposed; i += 1) {
      const building = plugin.behaviors.state.isUpdating.value
      const queued = plugin.canvas3d?.commitQueueSize.value ?? 0
      if (!building && queued === 0) break
      await new Promise<void>((resolve) => setTimeout(resolve, 25))
    }
    await frame()
    await frame()
  }

  async function resetView(): Promise<void> {
    clearFocus()
    await settle()
    if (!disposed) homeView(250)
  }

  return {
    async load(request) {
      await plugin.clear()
      structure = polymer = polymerRepr = highlightSticks = undefined
      hetero = []
      representation = request.representation
      coloring = request.coloring

      try {
        const raw = await plugin.builders.data.rawData({ data: request.data, label: request.label })
        const trajectory = await plugin.builders.structure.parseTrajectory(raw, 'mmcif')
        const model = await plugin.builders.structure.createModel(trajectory)
        structure = await plugin.builders.structure.createStructure(
          model,
          request.assembly
            ? { name: 'assembly', params: { id: request.assembly } }
            : { name: 'model', params: {} },
        )
      } catch (error) {
        throw new ProteinLoadError('bad-data', String(error))
      }
      const s = data()
      if (!structure || !s || s.elementCount === 0) throw new ProteinLoadError('bad-data')

      const components = plugin.builders.structure
      polymer = await components.tryCreateComponentStatic(structure, 'polymer')
      for (const type of ['ligand', 'branched', 'ion', 'lipid'] as const) {
        const component = await components.tryCreateComponentStatic(structure, type)
        if (component) hetero.push({ component })
      }
      await updatePolymer()
      await setLigandsVisible(request.ligandsVisible)

      ligandLoci = new Map()
      const ligandAtoms: Record<string, number> = {}
      for (const comp of request.ligands) {
        const loci = lociOf(s, ligandExpression(comp))
        ligandAtoms[comp] = StructureElement.Loci.size(loci)
        if (ligandAtoms[comp] > 0) ligandLoci.set(comp, StructureElement.Loci.firstResidue(loci))
      }

      highlightLoci = new Map()
      const highlightResidues: Record<string, number> = {}
      for (const highlight of request.highlights) {
        const expression = rangesExpression(highlight.ranges)
        const loci = lociOf(s, expression)
        const residues = StructureElement.Loci.isEmpty(loci)
          ? 0
          : StructureElement.Loci.toStructure(loci).polymerResidueCount
        highlightResidues[highlight.id] = residues
        if (residues > 0) highlightLoci.set(highlight.id, { loci, residues, expression })
      }

      homeView(0)
      return {
        atoms: s.elementCount,
        polymerChains: s.polymerUnitCount,
        polymerResidues: s.polymerResidueCount,
        ligandAtoms,
        highlightResidues,
        hasLigands: hetero.length > 0,
      }
    },

    async setRepresentation(next) {
      representation = next
      await updatePolymer()
    },

    async setColoring(next) {
      coloring = next
      await updatePolymer()
    },

    setLigandsVisible,

    async focusLigand(comp) {
      const loci = ligandLoci.get(comp)
      if (!loci) return false
      plugin.managers.interactivity.lociSelects.deselectAll()
      await removeHighlightSticks()
      // Nærbildet tegner liganden og aminosyrene rundt som kuler og pinner.
      plugin.managers.structure.focus.setFromLoci(loci)
      await settle()
      if (disposed) return false
      plugin.managers.camera.focusLoci(loci, { durationMs: 250 })
      return true
    },

    async focusHighlight(id) {
      const hit = highlightLoci.get(id)
      if (!hit || !structure) return false
      plugin.managers.structure.focus.clear()
      await removeHighlightSticks()
      if (hit.residues <= STICKS_MAX_RESIDUES) {
        const component = await plugin.builders.structure.tryCreateComponentFromExpression(
          structure,
          hit.expression,
          `highlight-${id}`,
        )
        if (component) {
          highlightSticks = component
          await plugin.builders.structure.representation.addRepresentation(component, {
            type: 'ball-and-stick',
            color: 'element-symbol',
            colorParams: {
              carbonColor: {
                name: 'uniform',
                params: { value: Color(current.highlight), saturation: 0, lightness: 0 },
              },
            },
          })
        }
      }
      plugin.managers.interactivity.lociSelects.selectOnly({ loci: hit.loci }, false)
      await settle()
      if (disposed) return false
      // Litt romsligere utsnitt enn for en ligand, så det som ligger rundt én aminosyre
      // (for eksempel en kofaktor) kommer med i bildet.
      plugin.managers.camera.focusLoci(hit.loci, { durationMs: 250, extraRadius: 6, minRadius: 16 })
      return true
    },

    clearFocus,
    resetView,

    moveCamera(action) {
      const camera = plugin.canvas3d?.camera
      if (!camera) return
      if (action.kind === 'reset') {
        void resetView()
        return
      }
      const snapshot = camera.getSnapshot()
      const pose: CameraPose = {
        position: [snapshot.position[0], snapshot.position[1], snapshot.position[2]],
        target: [snapshot.target[0], snapshot.target[1], snapshot.target[2]],
        up: [snapshot.up[0], snapshot.up[1], snapshot.up[2]],
      }
      const next =
        action.kind === 'orbit' ? orbit(pose, action.yaw, action.pitch) : dolly(pose, action.factor)
      camera.setState(
        {
          position: Vec3.create(next.position[0], next.position[1], next.position[2]),
          up: Vec3.create(next.up[0], next.up[1], next.up[2]),
        },
        120,
      )
    },

    async setColors(next) {
      current = next
      applyCanvasColors()
      if (coloring === 'secondary-structure') await updatePolymer()
    },

    resize() {
      plugin.handleResize()
    },

    onHover(listener) {
      subscriptions.push(
        plugin.behaviors.labels.highlight.subscribe(({ labels }) => {
          const first = labels[0]
          listener(typeof first === 'string' && first.length > 0 ? plainText(first) : null)
        }),
      )
    },

    dispose,
  }
}
