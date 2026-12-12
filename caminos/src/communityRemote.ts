// The simulator talks only to localhost. Use the team's deployed API for shared
// data without distributing the Railway database password or its signing secret.
const origin = "https://caminos-production.up.railway.app";
const tokens = new Map<string,Promise<string>>();

async function call(path:string, data:unknown, token?:string) {
  return fetch(origin+path,{
    method:"POST", redirect:"error", signal:AbortSignal.timeout(4500),
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:JSON.stringify(data)
  });
}

async function login(demoId:string) {
  const res = await call("/api/auth/demo",{demoId});
  if (!res.ok) throw new Error("Routes sign-in unavailable");
  const data = await res.json();
  if (data.account?.seekerId !== demoId || !data.token) throw new Error("Unexpected Routes session");
  return String(data.token);
}

async function session(id:string) {
  if (!/^demo-[a-z0-9-]{8,40}$/.test(id)) throw new Error("Expected demo account");
  if (!tokens.has(id)) tokens.set(id,login(id).catch(error=>{tokens.delete(id);throw error}));
  return tokens.get(id)!;
}

export async function remoteProfile(id:string) {
  const res = await call("/api/seeker",{},await session(id));
  if (res.status===401) tokens.delete(id);
  if (!res.ok) throw new Error("Routes profile unavailable");
  return (await res.json()).profile;
}

export async function remoteCommunity(path:string, body:Record<string,unknown>) {
  const id = String(body.seekerId);
  const token = await session(id);
  const data = path.endsWith("/join") ? {name:body.name,displayName:body.displayName}
    : path.endsWith("/post") ? {kind:body.kind,text:body.text} : {};
  const res = await call(path,data,token);
  if (res.status===401) tokens.delete(id);
  if (!res.ok) throw new Error("Routes community unavailable");
  // A join/post returns a complete journey. Never forward that private record.
  return path==="/api/community" ? {feed:(await res.json()).feed} : {ok:true};
}
