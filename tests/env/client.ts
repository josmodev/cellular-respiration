// Et testmiljø uten DOM, men der koden transformeres som for nettleseren
// (Svelte kompilerer da $state og $effect for klienten). Brukes av *.svelte.test.ts.
import type { Environment } from 'vitest/runtime'

export default {
  name: 'svelte-client',
  viteEnvironment: 'client',
  setup() {
    return { teardown() {} }
  },
} satisfies Environment
