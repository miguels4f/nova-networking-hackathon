// Push notifications for the Routes app (caminos/src/push.ts). After the seeker signs in, a small dismissible bar offers
// "Turn on notifications" (a tap is needed: iOS only asks for permission after a user gesture); a tap subscribes this device
// with the server's public key and sends the subscription to /api/push/subscribe. The service worker (sw.js) shows the pushes.
// Never for a demo account, ?demo=1 or ?test=...; never when the browser cannot do push (then it does nothing, except on an
// iPhone in Safari, where push works only for an app added to the home screen: one line says so). Nothing here can break the
// app: every step is wrapped, and this file reads only the sign-in the app already stored ('caminos.auth'). It keeps one note
// of its own, 'routes.pushOwner': who this device's subscription belongs to, so signing out stops the pushes even when the
// page is closed right after.
;(() => {
  try {
    const q = new URLSearchParams(location.search)
    const store = {
      get: (k, s) => {
        try {
          return (s ? sessionStorage : localStorage).getItem(k)
        } catch {
          return null
        }
      },
      set: (k, v) => {
        try {
          localStorage.setItem(k, v)
        } catch {}
      },
      del: (k) => {
        try {
          localStorage.removeItem(k)
        } catch {}
      },
    }
    if (!/^https?:$/.test(location.protocol) || !location.pathname.startsWith('/comunidad')) return
    if (q.get('demo') === '1' || q.has('test') || store.get('routes.demoPanel', true)) return

    const DISMISS_KEY = 'routes.pushDismissed'
    const OWNER_KEY = 'routes.pushOwner'
    const DISMISS_DAYS = 14
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    const iosSafari = /iphone|ipad|ipod/i.test(navigator.userAgent) && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)
    const dismissed = () => Date.now() - Number(store.get(DISMISS_KEY) || 0) < DISMISS_DAYS * 86400000

    // The sign-in the app stored; null for nobody, or a demo account.
    const auth = () => {
      try {
        const a = JSON.parse(store.get('caminos.auth'))
        return a?.token && a.account && !a.account.demo && !String(a.account.seekerId || '').startsWith('demo-') ? a : null
      } catch {
        return null
      }
    }
    const api = async (url, token, data) => {
      const r = await fetch(url, {
        method: data ? 'POST' : 'GET',
        headers: { authorization: 'Bearer ' + token, ...(data ? { 'content-type': 'application/json' } : {}) },
        ...(data ? { body: JSON.stringify(data) } : {}),
      })
      if (!r.ok) throw new Error('push ' + r.status)
      return r.json()
    }
    const keyBytes = (b64) => {
      const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4))
      return Uint8Array.from(s, (c) => c.charCodeAt(0))
    }

    // Who this device's subscription belongs to: { id (the seeker id, when the sign-in has one), token, endpoint }, or null.
    const owner = () => {
      try {
        const o = JSON.parse(store.get(OWNER_KEY))
        return o && o.token ? o : null
      } catch {
        return null
      }
    }
    const sameSeeker = (o, a) => (o.id && a.account.seekerId ? o.id === a.account.seekerId : o.token === a.token)
    const sameKey = (buf, want) => {
      const b = new Uint8Array(buf)
      return b.length === want.length && b.every((x, i) => x === want[i])
    }

    const registration = supported ? navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => null) : Promise.resolve(null)

    // Subscribes this device (permission must be granted, or asked in the same tap) and tells the server.
    // `asked` is the promise of Notification.requestPermission(), called by the tap itself before any await (iOS wants it in the gesture).
    const subscribe = async (a, key, asked) => {
      if (asked) await asked
      if (Notification.permission !== 'granted') return false
      const reg = await registration
      if (!reg) return false
      await navigator.serviceWorker.ready
      const want = keyBytes(key)
      let sub = await reg.pushManager.getSubscription()
      // A subscription made with another server key (the keys were rotated) can never be delivered to: replace it.
      // A browser that does not expose the key keeps its subscription.
      const had = sub?.options?.applicationServerKey
      if (sub && had && !sameKey(had, want)) {
        await sub.unsubscribe().catch(() => {})
        sub = null
      }
      const make = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want })
      if (!sub) sub = await make()
      let r = await api('/api/push/subscribe', a.token, { subscription: sub.toJSON() }).catch(() => null)
      if (!r) {
        // A subscription the server refused is useless: replace it once.
        await sub.unsubscribe().catch(() => {})
        sub = await make()
        r = await api('/api/push/subscribe', a.token, { subscription: sub.toJSON() }).catch(() => null)
      }
      if (r?.ok) store.set(OWNER_KEY, JSON.stringify({ id: a.account.seekerId || '', token: a.token, endpoint: sub.endpoint }))
      return !!r?.ok
    }

    let bar = null
    const hide = () => {
      bar?.remove()
      bar = null
    }
    const show = (text, buttonText, onTap) => {
      if (bar || document.getElementById('rtPushBar')) return
      if (!document.getElementById('rtPushStyle')) {
        const st = document.createElement('style')
        st.id = 'rtPushStyle'
        st.textContent =
          '#rtPushBar{position:fixed;z-index:30;left:0;right:0;margin:0 auto;width:min(456px,calc(100vw - 24px));bottom:calc(84px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:10px;padding:10px 10px 10px 16px;background:#fff;color:var(--ink,#192a6b);border:1px solid var(--line,#e6eaf1);border-radius:26px;box-shadow:0 8px 28px #132a5026;font:14px/1.3 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;letter-spacing:-0.01em}' +
          '#rtPushBar span{flex:1}#rtPushBar button{font:inherit;cursor:pointer;border:0;border-radius:20px;min-height:36px;padding:0 14px;touch-action:manipulation}' +
          '#rtPushBar .go{background:var(--blue,#003594);color:#fff;font-weight:600}#rtPushBar .no{background:none;color:var(--grey,#53565a);padding:0 8px}'
        document.head.appendChild(st)
      }
      bar = document.createElement('div')
      bar.id = 'rtPushBar'
      bar.setAttribute('role', 'region')
      bar.setAttribute('aria-label', 'Notifications')
      const t = document.createElement('span')
      t.textContent = text
      bar.appendChild(t)
      if (buttonText) {
        const go = document.createElement('button')
        go.className = 'go'
        go.type = 'button'
        go.textContent = buttonText
        go.onclick = onTap
        bar.appendChild(go)
      }
      const no = document.createElement('button')
      no.className = 'no'
      no.type = 'button'
      no.textContent = buttonText ? 'Not now' : 'Got it'
      no.onclick = () => {
        store.set(DISMISS_KEY, String(Date.now()))
        hide()
      }
      bar.appendChild(no)
      document.body.appendChild(bar)
    }

    // One pass for the person signed in now: offer, or quietly refresh the subscription they already agreed to.
    let handled = ''
    const offer = async (a) => {
      if (!supported) {
        if (iosSafari && !dismissed()) show('To get notifications on iPhone: tap Share, then Add to Home Screen, and open Routes from there.', '', null)
        return
      }
      if (Notification.permission === 'denied') return
      const { key } = await api('/api/push/key', a.token)
      if (!key) return
      if (Notification.permission === 'granted') {
        await subscribe(a, key, null) // already agreed: no prompt, just keep the server's copy fresh
        return
      }
      if (dismissed()) return
      show('Get a notification when a mentor replies or a chat is coming up.', 'Turn on notifications', async () => {
        try {
          const ok = await subscribe(a, key, Notification.requestPermission())
          if (ok) hide()
          else if (Notification.permission === 'denied') hide()
        } catch {
          hide()
        }
      })
    }

    // Signing out, or somebody else signing in here, ends the pushes of the owner to this device. The browser's own
    // unsubscribe needs no token and is enough on its own (the server's next send gets a 404 or 410 and deletes the row);
    // the owner's token, kept in OWNER_KEY, also tells the server at once (keepalive: it survives the page closing).
    const release = (o, sub) => {
      const endpoint = sub?.endpoint || o?.endpoint
      if (o && endpoint) {
        try {
          fetch('/api/push/unsubscribe', {
            method: 'POST',
            keepalive: true,
            headers: { authorization: 'Bearer ' + o.token, 'content-type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          }).catch(() => {})
        } catch {}
      }
      store.del(OWNER_KEY)
      return sub ? sub.unsubscribe().catch(() => {}) : Promise.resolve()
    }

    // One check (on load, every 2.5 s and when the page shows again): first end a subscription that is not the signed-in
    // seeker's, then offer or silently renew for whoever is signed in now. Checks never overlap.
    let running = false
    const pass = async () => {
      const a = auth()
      const o = owner()
      // Not the signed-in seeker's: nobody is signed in, or the owner is somebody else. (Signed in with no owner noted, the
      // renewal below simply hands the subscription to the person signed in.)
      const foreign = o ? !a || !sameSeeker(o, a) : !a
      if (foreign) {
        const reg = supported ? await registration : null
        const sub = reg ? await reg.pushManager.getSubscription() : null
        if (sub || o) {
          await release(o, sub)
          handled = ''
        }
      }
      if (!a) {
        handled = ''
        hide()
        return
      }
      if (handled === a.token) return
      handled = a.token
      await offer(a)
    }
    const check = () => {
      if (running) return
      running = true
      pass()
        .catch(() => {})
        .finally(() => {
          running = false
        })
    }
    check()
    setInterval(check, 2500)
    document.addEventListener('visibilitychange', check)
  } catch {
    // push is an extra: whatever goes wrong here never reaches the app
  }
})()
