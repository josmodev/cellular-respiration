// Inngangen til Workeren på Cloudflare (wrangler.jsonc: `main`). All logikk ligger i
// handle.ts. Workeren kjøres bare for `/api/*` (`assets.run_worker_first`); resten av siden
// serveres som statiske filer uten at den kjøres.
import { type Env, handle } from './handle'

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env)
  },
}
