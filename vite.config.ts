import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import solid from 'vite-plugin-solid'

const res404Plugin = (): Plugin => ({
  name: 'res-missing-404',
  configureServer(server) {
    const root = path.dirname(fileURLToPath(import.meta.url))
    server.middlewares.use((req, res, next) => {
      const url = req.url?.split('?')[0]
      if (!url?.startsWith('/res/')) {
        next()
        return
      }

      const filePath = path.join(root, decodeURIComponent(url.slice(1)))
      if (!fs.existsSync(filePath)) {
        res.statusCode = 404
        res.end('Not found')
        return
      }

      next()
    })
  }
})

export default defineConfig({
  plugins: [solid(), res404Plugin()],
  build: {
    sourcemap: true,
    lib: {
      entry: 'src/index.ts',
      name: 'HLViewer',
      fileName: (format) => (format === 'es' ? 'hlviewer.js' : 'hlviewer.min.js'),
      formats: ['es', 'umd'],
    },
  },
  define: {
    VERSION: `'${require('./package.json').version}'`,
  },
})
