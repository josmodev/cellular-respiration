// Inngang for structures-preview.html: alle strukturformlene samlet på én side.
// Brukes til å se over tegningene; kartet bruker Structure.svelte / StructureG.svelte direkte.
import { mount } from 'svelte'
import Preview from './Preview.svelte'

export default mount(Preview, { target: document.getElementById('structures-preview')! })
