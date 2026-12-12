import type { Phone } from './phone'

export function connectedDemo(p:Phone) {
  return p.demoRole === 'worker' && /^https?:$/.test(location.protocol) && new URLSearchParams(location.search).has('worker')
}

let login: Promise<string> | undefined
async function demoToken() {
  const key = 'routes.founders.id'
  const response = await fetch('/api/auth/demo', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({demoId:localStorage.getItem(key)}), signal:AbortSignal.timeout(4500)
  })
  if (!response.ok) throw new Error('Demo session unavailable')
  const {token, account} = await response.json()
  localStorage.setItem(key,account.seekerId)
  return token as string
}

export async function post(p: Phone, path:string, data:unknown, timeout=8000, retry=true):Promise<Response> {
  const demo = connectedDemo(p)
  let token: string | undefined
  if (demo) {
    login ??= demoToken().catch(err=>{login=undefined;throw err})
    token = await login
  } else {
    try { token = JSON.parse(localStorage.getItem('caminos.auth') || 'null')?.token } catch { /* local file */ }
  }
  const response = await fetch(path,{method:'POST',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(data),signal:AbortSignal.timeout(timeout)})
  if (response.status===401 && demo && retry) {
    login=undefined
    return post(p,path,data,timeout,false)
  }
  return response
}
