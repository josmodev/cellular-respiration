import { SvelteSet } from 'svelte/reactivity'

/** Bildene som ikke lot seg hente, for eksempel uten nett. De regnes som om de ikke fantes. */
export const missingPhotos = new SvelteSet<string>()
