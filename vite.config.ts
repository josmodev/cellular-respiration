import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [svelte()],
  // 3D-visningen (Mol*) hentes bare med import() fra src/protein/viewer.ts. Uten listen
  // oppdager `npm run dev` pakken først ved første klikk på «Vis 3D-struktur», og laster da
  // hele siden på nytt. Listen skal være de samme stiene som viewer.ts importerer verdier
  // fra (tests/proteins.test.ts kontrollerer det). Den påvirker ikke `npm run build`.
  //
  // Legges det til en gruppe for node_modules i build.rolldownOptions.output.codeSplitting,
  // må den ha `tags: ['$initial']`. Ellers havner Mol* (3 MB) i filen som lastes ved
  // oppstart (tests/proteins.test.ts kontrollerer også det).
  optimizeDeps: {
    include: [
      'molstar/lib/mol-math/linear-algebra',
      'molstar/lib/mol-model/structure',
      'molstar/lib/mol-plugin-state/helpers/structure-representation-params',
      'molstar/lib/mol-plugin/context',
      'molstar/lib/mol-plugin/spec',
      'molstar/lib/mol-script/language/builder',
      'molstar/lib/mol-script/script',
      'molstar/lib/mol-util/color',
    ],
  },
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
})
