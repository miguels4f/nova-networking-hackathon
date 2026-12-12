import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PhoneApp } from './App'
import { Phone } from './phone'
import { Stage } from './Stage'

// One page, three uses: the phone (default), a phone inside the paired demo (?paired)
// and the paired demo itself (?demo), which frames two phones.
const params = new URLSearchParams(location.search)
const root = createRoot(document.getElementById('root')!)
const paired = params.has('paired') || document.documentElement.hasAttribute('data-paired')
const single = ['worker','student','role','scenario'].some(key=>params.has(key)) ||
  document.documentElement.matches('[data-worker],[data-student]')
const demo = !single
// Each frame mounts just one phone.
if (demo && !paired) {
  // A file viewer may have no URL that the two frames can load again.
  // Reuse the production bundle inline. Vite dev still serves separate modules.
  const script = document.querySelector('script[type="module"]:not([src])')
  const style = document.querySelector('style[rel="stylesheet"]')
  const source = import.meta.env.PROD && script && style
    ? `<!doctype html><html lang="en" data-paired><head><meta charset="utf-8">${style.outerHTML}${script.outerHTML}</head><body><div id="root" style="display:contents"></div></body></html>`
    : undefined
  root.render(<StrictMode><Stage source={source} /></StrictMode>)
} else {
  const phone = new Phone(paired, params.has('worker') || document.documentElement.hasAttribute('data-worker') ? 'worker' : params.has('student') || document.documentElement.hasAttribute('data-student') ? 'student' : undefined)
  const role = params.get('role')
  const scenario = params.get('scenario')
  if (!phone.fixedProfile && (role === 'mentor' || role === 'student' || role === 'worker' || role === 'helper')) {
    const index = role === 'worker' || role === 'helper' || scenario === 'career' ? 1 : 0
    phone.selected = index * 10 + (role === 'mentor' || role === 'helper' ? 0 : 7)
  }
  if (!paired && phone.demoRole === 'worker' && params.has('preview')) phone.act('joinAfterCall')
  if (phone.hasCircle()) phone.page = params.has('qa') ? 'Q/A' : 'Home'
  if (phone.paired) {
    // Show the correct profile even before the first sync from the stage.
    if (window.name === 'Mentor') phone.selected = 0
    window.addEventListener('message', (e) => {
      if (e.source === parent && e.data?.type === 'sync') phone.receive(e.data)
    })
    parent.postMessage({ type: 'ready' }, '*')
  }
  root.render(<StrictMode><PhoneApp phone={phone} /></StrictMode>)
}
