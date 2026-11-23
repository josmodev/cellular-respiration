// Merkene i statuslinjen (StatusLine.svelte). To typer:
//
//   fjern   «Moduluke 14 ×», «Øv: Glykolysen · trinn 2 ×»: et klikk fjerner det merket viser
//   gå      «Fortsett reisen · steg 11 →», «Fortsett øvingen →»: et klikk tar deg tilbake
//
// «Gå»-merket deles av reisen og øvingen (SPEC.md §2.0), så de ser og oppfører seg likt.
// Reisens merke har i tillegg en egen ×-knapp ved siden av (`dismiss`): den fjerner bare
// merket, og reisen kan tas opp igjen fra «Følg» («Fortsett fra steg n»).
// Rene funksjoner, så reglene kan testes uten nettleser.
import { MASTERY_UI, PRACTICE_UI } from '../../quiz/practiceText'
import type { StepNo } from '../../quiz/stair'
import { RAIL_UI } from './text'

export interface StatusChip {
  id: string
  label: string
  tone?: 'week' | 'focus' | 'plain' | 'journey' | 'practice'
  title?: string
  /** Til skjermlesere, når «Fjern: …» ikke sier hva klikket gjør. */
  ariaLabel?: string
  /** Et klikk fjerner merket, eller gjør det merket sier (`go`). */
  onremove: () => void
  /** Merket er en vei tilbake («Fortsett reisen · steg 11 →»): uten ×. */
  go?: boolean
  /** Merket er bare til opplysning («utkast»): ingen knapp. */
  info?: boolean
  /** En knapp ved siden av merket, som endrer det i stedet for å fjerne det. */
  action?: { label: string; title: string; onclick: () => void }
  /**
   * En ×-knapp ved siden av et «gå»-merke, som fjerner merket uten å gjøre det merket sier
   * («Fortsett reisen»). `label` er for skjermlesere, `title` for pekeren.
   */
  dismiss?: { label: string; title: string; onclick: () => void }
}

/** Et «gå»-merke: teksten slutter med →, og et klikk tar deg tilbake dit. */
export function goChip(
  id: string,
  label: string,
  title: string,
  tone: StatusChip['tone'],
  onclick: () => void,
): StatusChip {
  return { id, label, title, tone, go: true, onremove: onclick }
}

/**
 * «Fortsett reisen · steg 11 →». Reisens navn står i merkets tittel. Med `ondismiss` får
 * merket en ×-knapp ved siden av: den fjerner merket, og reisen huskes under «Følg».
 */
export function journeyChip(
  step: number,
  onclick: () => void,
  title?: string,
  ondismiss?: () => void,
): StatusChip {
  const hint = title ? RAIL_UI.followChipTitleFor(title) : RAIL_UI.followChipTitle
  const chip = goChip('journey', RAIL_UI.followChip(step), hint, 'journey', onclick)
  if (!ondismiss) return chip
  return {
    ...chip,
    dismiss: {
      label: RAIL_UI.followChipDismiss,
      title: RAIL_UI.followChipDismiss,
      onclick: ondismiss,
    },
  }
}

export interface PracticeChipState {
  /**
   * Temaet og trinnet til økten, eller null uten økt. `label` står i stedet når økten ikke er
   * en temaøkt (dagens repetisjon, knutepunktene).
   */
  session: { area: string; step: StepNo; label?: string } | null
  /** Økten er lukket uten å avsluttes. */
  paused: boolean
  /** × på «Øv: …»: avslutt økten. */
  onend: () => void
  /** «Fortsett øvingen →». */
  onresume: () => void
}

/**
 * Merket for øvingen: «Øv: Glykolysen · trinn 2 ×» mens økten går, «Fortsett øvingen →»
 * når den er lukket uten å avsluttes. Ingenting uten økt.
 */
export function practiceChip(state: PracticeChipState): StatusChip | null {
  if (!state.session) return null
  if (state.paused) {
    return goChip(
      'practice',
      PRACTICE_UI.resumeChip,
      PRACTICE_UI.resumeChipTitle,
      'practice',
      state.onresume,
    )
  }
  const own = state.session.label
  return {
    id: 'practice',
    label: own ?? PRACTICE_UI.chip(state.session.area, state.session.step),
    title: PRACTICE_UI.chipTitle,
    ariaLabel: own
      ? `${PRACTICE_UI.chipEndPrefix} ${own}`
      : PRACTICE_UI.chipEnd(state.session.area, state.session.step),
    tone: 'practice',
    onremove: state.onend,
  }
}

/**
 * «Navn skjult for øvingen ×» mens økten står på pause: masken står, så kartet ikke viser
 * svaret på oppgaven som venter. × avslutter økten, og navnene kommer tilbake.
 */
export function pausedMaskChip(onend: () => void): StatusChip {
  return {
    id: 'practice-mask',
    label: PRACTICE_UI.pausedMaskChip,
    title: PRACTICE_UI.pausedMaskChipTitle,
    ariaLabel: PRACTICE_UI.pausedMaskChipTitle,
    tone: 'practice',
    onremove: onend,
  }
}

/** «utkast»: ett merke for alt, så lenge alt innhold er utkast (SPEC 2.0). */
export function draftChip(): StatusChip {
  return {
    id: 'draft',
    label: PRACTICE_UI.draftChip,
    title: PRACTICE_UI.draftChipTitle,
    info: true,
    onremove: () => {},
  }
}

/** «Mestring ×» mens veiene er farget etter mestring (SPEC 5.7): × slår fargen av. */
export function masteryChip(onoff: () => void): StatusChip {
  return {
    id: 'mastery',
    label: MASTERY_UI.chip,
    title: MASTERY_UI.chipTitle,
    ariaLabel: MASTERY_UI.chipAria,
    onremove: onoff,
  }
}
