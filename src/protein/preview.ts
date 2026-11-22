// Inngang for protein-preview.html: alle 3D-strukturene samlet på én side.
// Brukes til å se over oppslagene før de kobles inn i kartet.
import { mount } from 'svelte'
import '../fonts.css'
import '../app.css'
import Preview from './Preview.svelte'

export default mount(Preview, { target: document.getElementById('protein-preview')! })
