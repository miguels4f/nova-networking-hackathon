import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PhoneApp } from './App'
import { foundersDemo } from './data'
import { Phone } from './phone'
import { Stage } from './Stage'

// The demo: what happens after the call, for one person changing career.
// One page, two uses: the presenter's guide with that person's phone (default) and the phone
// alone (?phone; ?worker is the same phone and also syncs its membership, as the iOS wrapper
// expects). No address opens another profile, the mentor's side or anything before the call.
const params = new URLSearchParams(location.search)
const root = createRoot(document.getElementById('root')!)
const alone = params.has('phone') || params.has('worker') || document.documentElement.hasAttribute('data-worker')
if (!alone) {
  // A file viewer may have no URL that the frame can load again.
  // Reuse the production bundle inline. Vite dev still serves separate modules.
  const script = document.querySelector('script[type="module"]:not([src])')
  const style = document.querySelector('style[rel="stylesheet"]')
  const source = import.meta.env.PROD && script && style
    ? `<!doctype html><html lang="en" data-worker${foundersDemo ? ' data-founders' : ''}><head><meta charset="utf-8">${style.outerHTML}${script.outerHTML}</head><body><div id="root" style="display:contents"></div></body></html>`
    : undefined
  root.render(<StrictMode><Stage source={source} /></StrictMode>)
} else {
  // 'worker' is the person changing career: the only profile this demo has.
  const phone = new Phone(false, 'worker')
  if (params.has('preview')) phone.act('joinAfterCall')
  if (phone.hasCircle()) phone.page = params.has('qa') ? 'Q/A' : 'Home'
  root.render(<StrictMode><PhoneApp phone={phone} /></StrictMode>)
}
