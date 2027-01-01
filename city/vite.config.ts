import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// A static site without a server: relative addresses, so it works in any folder (GitHub Pages).
// Two entries: the 3D city and the small, printable references page.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: { main: import.meta.dirname + '/index.html', references: import.meta.dirname + '/references.html' },
      output: {
        // three, react and the app parts stay in their own chunks: nothing big sits in the entry.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three'
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/scheduler')) return 'react'
          if (id.includes('node_modules')) return 'vendor'
          if (id.includes('/src/world/')) return 'world'
          if (id.includes('/src/transit/')) return 'transit'
          if (id.includes('/src/ui/')) return 'ui'
          return undefined
        },
      },
    },
  },
})