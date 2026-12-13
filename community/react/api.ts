import type { Phone } from './phone'

// True when the Routes server delivered this page, so /api is there to call. A phone in the
// paired demo is an about:srcdoc frame: its own address says nothing, but its base URL is the
// stage's. Opened as a file (Routes.html), nothing is served and the phone stays on local examples.
export function served() {
  try {
    return /^https?:$/.test(new URL(document.baseURI).protocol)
  } catch {
    return false
  }
}

export function connectedDemo(p:Phone) {
  return (!!p.circle.personalized || p.demoRole === 'worker') && /^https?:$/.test(location.protocol) && (!!p.circle.personalized || new URLSearchParams(location.search).has('worker'))
}

class SignInRequired extends Error {}

let login: Promise<string> | undefined
async function demoToken() {
  const key = 'routes.founders.id'
  let saved: string | null = null
  try { saved = localStorage.getItem(key) } catch { /* Storage is optional. */ }
  const response = await fetch('/api/auth/demo', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({demoId:saved}), signal:AbortSignal.timeout(4500)
  })
  // The server only hands out demo accounts when demo mode is on.
  if (response.status === 401) throw new SignInRequired()
  if (!response.ok) throw new Error('Demo session unavailable')
  const {token, account} = await response.json()
  try { localStorage.setItem(key,account.seekerId) } catch { /* Storage is optional. */ }
  return token as string
}

// The automatic local demo belongs to this page only. Keep the Routes login intact.
let localCallToken: string | undefined
export function useLocalCall(token: string) {
  localCallToken = token
}

export function signedIn(): string | undefined {
  if (localCallToken) return localCallToken
  try { return JSON.parse(localStorage.getItem('caminos.auth') || 'null')?.token } catch { return undefined }
}

export function saveAuthSession(token: string, account: { seekerId: string; name?: string; email?: string; demo?: boolean }) {
  login = Promise.resolve(token)
  try { localStorage.setItem('caminos.auth', JSON.stringify({ token, account })) } catch { /* Storage is optional. */ }
}

export async function ensureToken(retry = true): Promise<string | null> {
  const own = signedIn()
  if (own) return own
  login ??= demoToken().catch(err=>{login=undefined;throw err})
  try {
    return await login
  } catch (err) {
    if (err instanceof SignInRequired) return null
    if (retry) { login = undefined; return ensureToken(false) }
    throw err
  }
}

export async function postAuthed(path: string, data: unknown, timeout = 30000, retry = true): Promise<Response> {
  const own = signedIn()
  let token = own
  if (!token) {
    try {
      token = (await ensureToken(false)) ?? undefined
    } catch {
      return new Response(null, { status: 503 })
    }
    if (!token) return new Response(null, { status: 401 })
  }
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(timeout),
  })
  // Local demo sessions can expire on server restart. Re-enter through the
  // demo endpoint without replacing the browser's saved Routes account.
  if (response.status === 401 && own && retry && path === '/api/community/bootstrap'
    && ['localhost', '127.0.0.1'].includes(location.hostname)
    && ['seeker', 'mentor'].includes((data as {role?: string})?.role ?? '')) {
    try { useLocalCall(await demoToken()) } catch { return response }
    return postAuthed(path, data, timeout, false)
  }
  if (response.status === 401 && !own && retry) {
    login = undefined
    return postAuthed(path, data, timeout, false)
  }
  return response
}

export async function postPublic(path: string, data: unknown, timeout = 30000): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(timeout),
  })
}

const MENTOR_TOKEN_PATHS = new Set([
  '/api/community/sync',
  '/api/community/chat',
  '/api/community/skill',
  '/api/community/recommend',
  '/api/community/match',
])

// Every request carries a session. A person signed in to Routes uses their own; everyone else
// uses this browser's demo account, so each phone of the demo can reach the agent.
// External mentors arriving via a signed ?mentor=<token> link authenticate with that token
// even when demo sign-in is disabled.
export async function post(p: Phone, path:string, data:unknown, timeout=8000, retry=true):Promise<Response> {
  const mentorTok = p.isPersonalizedMentor && MENTOR_TOKEN_PATHS.has(path) ? p.mentorToken : undefined
  const payload = mentorTok && data && typeof data === 'object' && !Array.isArray(data)
    ? { ...(data as Record<string, unknown>), t: (data as Record<string, unknown>).t ?? mentorTok }
    : data
  const own = p.circle.personalized ? signedIn() : (connectedDemo(p) ? undefined : signedIn())
  let token = own
  if (!token) {
    if (mentorTok) {
      return fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeout),
      })
    }
    login ??= demoToken().catch(err=>{login=undefined;throw err})
    try {
      token = await login
    } catch (err) {
      if (err instanceof SignInRequired) return new Response(null,{status:401})
      throw err
    }
  }
  const response = await fetch(path,{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(timeout)})
  if (response.status === 401 && own && retry && ['localhost', '127.0.0.1'].includes(location.hostname)) {
    try { useLocalCall(await demoToken()) } catch { return response }
    return post(p, path, data, timeout, false)
  }
  if (response.status===401 && !own && retry) {
    login=undefined
    return post(p,path,data,timeout,false)
  }
  return response
}
