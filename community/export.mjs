// The offline entry point uses the same React bundle as /community.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const here = fileURLToPath(new URL('.', import.meta.url))
const output = process.argv[2]
const original = process.cwd()
process.chdir(here)
try {
  await build()
} finally {
  process.chdir(original)
}

const html = readFileSync(new URL('dist/index.html', import.meta.url), 'utf8')
writeFileSync(output || new URL('Routes.html', import.meta.url), html)
