import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PhoneApp } from './App'
import { Phone } from './phone'
import './window.css'

// The demo: what happens after the call, for one person changing career. The page is that
// person's phone and nothing else. It opens on the private note, right after the call ends.
// Whoever presents drives it from outside: every button carries its action in data-act.
// No address opens a guide, another profile, the mentor's side or anything before the call.
// (Stage.tsx, the two-phone stage of feat/comunidad, is not used on this branch.)
const params = new URLSearchParams(location.search)
// 'worker' is the person changing career: the only profile this demo has.
const phone = new Phone(false, 'worker')
// To start further along: ?preview opens already inside the community, ?preview&qa on its Q/A.
if (params.has('preview')) phone.act('joinAfterCall')
if (phone.hasCircle()) phone.page = params.has('qa') ? 'Q/A' : 'Home'
createRoot(document.getElementById('root')!).render(<StrictMode><PhoneApp phone={phone} /></StrictMode>)
