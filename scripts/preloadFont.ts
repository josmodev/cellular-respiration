// Forhåndslaster grensesnittfonten (design/SPEC.md 2.2): bare Source Sans Upright, som
// trengs til første opptegning. Vite gir filen et hash-navn ved bygging og appen bruker
// base './', så lenken må settes inn etter at filnavnet er kjent.
import type { IndexHtmlTransformContext, IndexHtmlTransformResult, Plugin } from 'vite'

/** Fonten som forhåndslastes, relativt til prosjektroten. */
export const PRELOAD_FONT = 'src/assets/fonts/SourceSans3VF-Upright.ttf.woff2'

const BASENAME = PRELOAD_FONT.slice(PRELOAD_FONT.lastIndexOf('/') + 1)

interface BundleFile {
  type: string
  fileName: string
  originalFileNames?: readonly string[]
}

/** Lenken til fonten: hash-navnet ved bygging, kildestien i utviklingsserveren. */
export function preloadHref(bundle: Record<string, BundleFile> | undefined): string | null {
  if (!bundle) return `/${PRELOAD_FONT}`
  const stem = BASENAME.replace(/\.woff2$/, '')
  const asset = Object.values(bundle).find(
    (file) =>
      file.type === 'asset' &&
      ((file.originalFileNames ?? []).some((name) => name.endsWith(PRELOAD_FONT)) ||
        (file.fileName.includes(`/${stem}-`) && file.fileName.endsWith('.woff2'))),
  )
  return asset ? `./${asset.fileName}` : null
}

export function preloadFont(): Plugin {
  return {
    name: 'mk-preload-font',
    transformIndexHtml: {
      order: 'post',
      handler(html: string, ctx: IndexHtmlTransformContext): IndexHtmlTransformResult {
        // Bare appen selv; forhåndsvisningssidene har ikke bruk for den.
        if (!ctx.filename.endsWith('/index.html')) return html
        const href = preloadHref(ctx.bundle as Record<string, BundleFile> | undefined)
        if (!href) throw new Error(`Fant ikke ${BASENAME} i byggingen.`)
        return {
          html,
          tags: [
            {
              tag: 'link',
              attrs: { rel: 'preload', href, as: 'font', type: 'font/woff2', crossorigin: '' },
              injectTo: 'head',
            },
          ],
        }
      },
    },
  }
}
