import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  root: 'react',
  base: './',
  plugins: [
    {
      name: 'community-scenarios',
      // Keep one fictional data set for the portable classic script and the web demo.
      transform(code, id) {
        if (id.endsWith('/community/circles.js')) return code + '\nexport default scenariosData.slice(0, 2)' // the classic app keeps a third circle (UC3M)
      },
    },
    viteSingleFile(),
  ],
  build: { outDir: '../dist', emptyOutDir: true },
  // npm run dev: the phones' /api calls go to the Routes server (npm run demo, port 5187).
  server: { proxy: { '/api': 'http://127.0.0.1:5187' } },
  test: { environment: 'jsdom', include: ['**/*.test.tsx'] },
})
