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
  test: { environment: 'jsdom', include: ['**/*.test.tsx'] },
})
