import {randomUUID} from 'node:crypto'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'

// Keep HA's signed stream URLs in server memory. Only proxy resources named in its playlists.
const sessions=new Map()
setInterval(()=>{for(const [id,s] of sessions)if(Date.now()-s.used>90000)sessions.delete(id)},30000).unref()
async function start(c,auth,camera){
 const token=await auth.bearer(c)
 const socket=new WebSocket(c.url.replace(/^http/,'ws')+'/api/websocket')
 return new Promise((resolve,reject)=>{
  const end=value=>{clearTimeout(timeout);socket.close();value?resolve(value):reject(Error('No stream'))}
  const timeout=setTimeout(()=>end(),18000)
  socket.onerror=()=>end()
  socket.onmessage=e=>{
   const m=JSON.parse(e.data)
   if(m.type==='auth_required')socket.send(JSON.stringify({type:'auth',access_token:token}))
   else if(m.type==='auth_ok')socket.send(JSON.stringify({id:1,type:'camera/stream',entity_id:camera,format:'hls'}))
   else if(m.type==='result'||m.type==='auth_invalid')end(m.result?.url)
  }
 })
}
export async function video(req,res,c,auth,devices){
 const url=new URL(req.url,'http://localhost')
 const [,base,id,key]=url.pathname.split('/')
 const deny=()=>{res.writeHead(404);res.end()}
 if(!c||req.method!=='GET'||req.headers['sec-fetch-site']!=='same-origin')return deny()
 let s,resource
 if(base==='watch'){
  if(!devices.some(d=>d.camera===id&&d.native))return deny()
  resource=new URL(await start(c,auth,id),c.url)
  if(resource.origin!==c.url)return deny()
  s={c,cam:id,used:Date.now(),id:randomUUID(),refs:new Map()}
  sessions.set(s.id,s)
 }else{
  s=sessions.get(id)
  if(!s||s.c!==c||!devices.some(d=>d.camera===s.cam)||!s.refs.has(key))return deny()
  resource=new URL(s.refs.get(key))
  for(const [k,v] of url.searchParams)if(/^_HLS_(msn|part|skip)$/.test(k)&&/^(\d+|YES|v2)$/.test(v))resource.searchParams.set(k,v)
 }
 s.used=Date.now()
 const ctl=new AbortController()
 res.on('close',()=>ctl.abort())
 const timer=setTimeout(()=>ctl.abort(),22000)
 try{
  const r=await fetch(resource,{signal:ctl.signal,redirect:'error'})
  if(!r.ok)return deny()
  const headers={'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'}
  if(resource.pathname.endsWith('.m3u8')||/mpegurl/i.test(r.headers.get('content-type'))){
   function rewrite(ref){
    const u=new URL(ref,resource)
    if(u.origin!==c.url||!u.pathname.startsWith('/api/hls/'))throw Error('Invalid HLS path')
    for(const [k,v] of s.refs)if(v===u.href)return '/media/'+s.id+'/'+k
    const k=randomUUID()
    s.refs.set(k,u.href)
    // Only media is forgotten, oldest first: a player polls one playlist address for as long as the view is open.
    if(s.refs.size>600)for(const [old,href] of s.refs)if(!new URL(href).pathname.endsWith('.m3u8')){s.refs.delete(old);break}
    return '/media/'+s.id+'/'+k
   }
   const content=(await r.text()).split(/\r?\n/).map(line=>!line?'':line.startsWith('#')?line.replace(/URI="([^"]+)"/g,(_,v)=>'URI="'+rewrite(v)+'"'):rewrite(line)).join('\n')
   res.writeHead(200,{...headers,'Content-Type':'application/vnd.apple.mpegurl'})
   res.end(content)
  }else{
   res.writeHead(200,{...headers,'Content-Type':'video/mp4'})
   await pipeline(Readable.fromWeb(r.body),res,{signal:ctl.signal})
  }
 }catch{if(!res.headersSent)deny();else res.destroy()}
 finally{clearTimeout(timer)}
}
