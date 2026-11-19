// Testene typesjekkes sammen med appen, som nettleserkode uten Node-typer (se
// tsconfig.app.json). De få fs-funksjonene testene bruker for å lese kildefiler som
// tekst, er derfor beskrevet her i stedet for å hente inn alle Node-typene.
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string
  export function readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[]
  /** Brukes bare av tests/stair-print.test.ts (`npm run stair:print`). */
  export function writeFileSync(path: string, data: string, encoding: 'utf8'): void
}
