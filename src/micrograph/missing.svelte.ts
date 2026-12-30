import { SvelteSet } from 'svelte/reactivity'

/** Bildene som ikke lot seg hente (filen mangler på maskinen). De regnes som om de ikke fantes. */
export const missingPhotos = new SvelteSet<string>()
