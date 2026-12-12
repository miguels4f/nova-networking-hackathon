// Run from community/ with node seed-demo.mjs [--apply]. Only fictional demo accounts.
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const vite=await createServer({optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false},appType:'custom'})
let scenarios
try { ({scenarios}=await vite.ssrLoadModule('/data.ts')) } finally {await vite.close()}
const origin='https://caminos-production.up.railway.app'
async function call(path,body,token){
  const res=await fetch(origin+'/api/'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
  if(!res.ok) throw Error(path+' returned '+res.status)
  return res.json()
}
async function enroll(name,member){
  const demoId='demo-routes-'+createHash('sha256').update(name+'/'+member.name).digest('hex').slice(0,20)
  const {account,token}=await call('auth/demo',{demoId})
  assert.equal(account.seekerId,demoId)
  const {feed}=await call('community',{},token)
  if(feed) assert.equal(feed.name,name)
  else await call('community/join',{name,displayName:member.first},token)
  return token
}
for(const c of scenarios.slice().reverse()){
  const roster=c.members.filter(m=>m.directory || m.id<9 && ![0,7].includes(m.id))
  assert.equal(roster.length,c.school?35:55)
  assert.equal(new Set(roster.map(m=>m.name)).size,roster.length)
  console.log(c.title,roster.length,'fictional members')
  if(!process.argv.includes('--apply'))continue
  let token
  for(let i=0;i<roster.length;i+=4){
    ;[token]=await Promise.all(roster.slice(i,i+4).map(m=>enroll(c.title,m)))
  }
  const {feed}=await call('community',{},token)
  assert.equal(feed.name,c.title)
  console.log(feed.name,feed.members,'members returned by Routes')
  assert.ok(feed.members>=roster.length)
}
