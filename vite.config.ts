import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'
import { preloadFont } from './scripts/preloadFont.ts'

export default defineConfig({
  base: './',
  plugins: [svelte(), preloadFont()],
  build: {
    rolldownOptions: {
      output: {
        // Tre filer i stedet for én stor: bibliotekene (YAML, zod, d3, Svelte), innholdet
        // (YAML-filene under content/, layout/ og structures/, som bygges inn som tekst) og
        // appen selv. Bibliotekene endrer seg sjelden, så nettleseren kan beholde dem når
        // bare innholdet er endret.
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /[\\/]node_modules[\\/]/, tags: ['$initial'] },
            { name: 'content', test: /[\\/](content|layout|structures)[\\/].*\.(ya?ml|json)/ },
          ],
        },
      },
    },
  },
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
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
          exclude: ['tests/**/*.svelte.test.ts'],
        },
      },
      {
        // Tester av tilstanden i .svelte.ts med Sveltes kjøretid for nettleseren, der
        // $state lager proxyer og $effect kjører. Uten dette kjøres tjenerversjonen.
        extends: true,
        resolve: { conditions: ['browser'] },
        test: {
          name: 'client',
          include: ['tests/**/*.svelte.test.ts'],
          environment: './tests/env/client.ts',
        },
      },
    ],
  },
})
