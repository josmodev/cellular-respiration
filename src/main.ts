import { mount } from 'svelte'
import './fonts.css'
import './app.css'
// Synkroniseringen starter med siden og tar en eventuell kode ut av adressen før appen leser den.
import './quiz/sync.svelte'
import App from './App.svelte'

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
