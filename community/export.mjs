// Bundle a portable demo with no network requests or runtime dependencies.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const style = read('style.css').replace(
  /assets\/\w+\.jpg/g,
  (name) =>
    'data:image/jpeg;base64,' + readFileSync(new URL(name, import.meta.url)).toString('base64'),
)
const logo = readFileSync(new URL('assets/comillas.svg', import.meta.url)).toString('base64')
const html = read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + style + '</style>')
  .replace(/<script src="([^"]+)"><\/script>/g, (_, file) => '<script>' + read(file) + '</script>')
  .replace('assets/comillas.svg', 'data:image/svg+xml;base64,' + logo)
  .replace('</body>', () => '<!--' + read('assets/LUCIDE-LICENSE') + '-->\n</body>')
writeFileSync(process.argv[2] || 'Comillas.html', html)
if (!process.argv[2]) {
  const phone = html.replace('<head>', '<head><script>window.comillasPair=true</script>')
  const stage = read('presentation.html').replace("/*PHONE_SOURCE*/''", () =>
    JSON.stringify(phone).replaceAll('<', '\\u003c'),
  )
  writeFileSync('Demo.html', stage)
}
