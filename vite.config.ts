import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [svelte()],
  build: {
    rolldownOptions: {
      output: {
        // Tre filer i stedet for én stor: bibliotekene (YAML, zod, d3, Svelte), innholdet
        // (YAML-filene under content/, layout/ og structures/, som bygges inn som tekst) og
        // appen selv. Bibliotekene endrer seg sjelden, så nettleseren kan beholde dem når
        // bare innholdet er endret.
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /[\\/]node_modules[\\/]/ },
            { name: 'content', test: /[\\/](content|layout|structures)[\\/].*\.(ya?ml|json)/ },
          ],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
})
