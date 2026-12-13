import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, transformWithEsbuild, type Plugin } from 'vite'
import { IMPORT_PREFIX, MAX_IMPORT_HASH_LENGTH, SNAPSHOT_KIND, SNAPSHOT_VERSION } from './src/snapshot'

const site = new URL('https://rbajaj1997.github.io/resurface/')

function bookmarklet(): Plugin {
  const id = 'virtual:bookmarklet'
  const file = fileURLToPath(new URL('./bookmarklet/export.js', import.meta.url))
  let resurfaceUrl = site.href
  return {
    name: 'resurface-bookmarklet',
    configResolved(config) {
      if (config.command === 'serve' && !config.isPreview) {
        resurfaceUrl = new URL(config.base, `http://localhost:${config.server.port ?? 5173}`).href
      }
    },
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    async load(resolved) {
      if (resolved !== `\0${id}`) return
      this.addWatchFile(file)
      const { code } = await transformWithEsbuild(await readFile(file, 'utf8'), file, {
        minify: true,
        legalComments: 'none',
        define: {
          SNAPSHOT_KIND: JSON.stringify(SNAPSHOT_KIND),
          SNAPSHOT_VERSION: String(SNAPSHOT_VERSION),
          IMPORT_PREFIX: JSON.stringify(IMPORT_PREFIX),
          MAX_IMPORT_HASH_LENGTH: String(MAX_IMPORT_HASH_LENGTH),
          RESURFACE_URL: JSON.stringify(resurfaceUrl),
        },
      })
      return `export default ${JSON.stringify(`javascript:${encodeURIComponent(code.trim())}`)}`
    },
  }
}

export default defineConfig({
  base: site.pathname,
  plugins: [react(), bookmarklet()],
})
