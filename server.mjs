import {video} from './live.mjs'
import {spawn} from 'node:child_process'
let listening=false
import {pipeline} from 'node:stream/promises'
import {Readable} from 'node:stream'
import {summarize} from './entities.mjs'
import {homeAuth} from './ha-auth.mjs'
import http from 'node:http'
import fs from 'node:fs'
import {parseCalendar} from './calendar-feed.mjs'
import {launchAccess} from './access.mjs'
export {parseCalendar}
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const port=Number(process.env.HOMEOS_PORT||4177)
const dir=process.env.HOMEOS_DATA||'private'
fs.mkdirSync(dir,{recursive:true})
const read=(key,init)=>fs.existsSync(dir+'/'+key)?JSON.parse(fs.readFileSync(dir+'/'+key,'utf8')):init
function save(key,value){
 const file=dir+'/'+key
 fs.writeFileSync(file+'.tmp',JSON.stringify(value),{mode:0o600})
 fs.renameSync(file+'.tmp',file)
}
const haUrl=read('ha-url.json',null)
const auth=homeAuth(haUrl)
let db=read('house.json',{rev:0,items:[],events:[],meals:{},recipes:[]})
let cfg=read('connections.json',{}),external={},devices=[],calendar={},ha='Disconnected'
async function refresh(kind){
 const c=cfg[kind]
 if(!c)return
 try{
  const res=await fetch(c.url+(kind==='ha'?'/api/states':''),{signal:AbortSignal.timeout(12000),redirect:'error',headers:kind==='ha'?{Authorization:'Bearer '+await auth.bearer(c)}:{}})
  if(!res.ok)throw Error()
  if(cfg[kind]!==c)return
  if(kind==='ha'){
   const list=summarize(await res.json())
   if(cfg[kind]===c){devices=list;ha='Updated '+new Date().toLocaleTimeString()}
  }else{
   const events=parseCalendar(await res.text())
   if(cfg[kind]===c){external[kind]=events.map(e=>({...e,person:c.person}));calendar[kind]='Updated '+new Date().toLocaleTimeString()}
  }
 }catch{if(cfg[kind]===c){if(kind==='ha')ha='Sync failed · data may be stale';else calendar[kind]='Sync failed · data may be stale'}}
}
const files={'/commands.js':'commands.js','/mic.js':'mic.js','/hls.js':'node_modules/hls.js/dist/hls.min.js','/shell.js':'shell.js','/shell.css':'shell.css','/':'Household.html','/Providence.html':'Providence.html','/Home.html':'Home.html','/three.min.js':'three.min.js'}
if(process.argv[1]===fileURLToPath(import.meta.url)){
refresh('ha');setInterval(()=>refresh('ha'),30000)
const access=launchAccess(port)
// The launcher reads this file to open the browser. It is as private as the folder holding it and connections.json beside it.
// The file lives only as long as this run: it is removed on exit, and the launcher deletes one a crash left behind.
const tokenFile=dir+'/launch-token'
fs.writeFileSync(tokenFile,access.token,{mode:0o600})
const removeToken=()=>{try{if(fs.readFileSync(tokenFile,'utf8')===access.token)fs.unlinkSync(tokenFile)}catch{}}
process.on('exit',removeToken)
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>process.exit(0))
function feeds(){return Object.keys(cfg).filter(k=>k.startsWith('feed-'))}
function sync(){for(const k of feeds())refresh(k)}
sync();setInterval(sync,600000)
http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"frame-ancestors 'self'")
 const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
 try{
 const host=req.headers.host
 if(!['127.0.0.1:'+port,'localhost:'+port].includes(host)||(req.headers.origin&&req.headers.origin!=='http://'+host))return send(403,{})
 if(req.method==='GET'&&access.accepts(req.url)&&req.url.startsWith('/?launch=')){
  res.writeHead(303,{Location:'/','Set-Cookie':access.cookie(),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
  return res.end()
 }
 const callback=req.method==='GET'&&haUrl&&req.url.startsWith('/ha/callback?')
 if(!callback&&!access.allows(req.headers.cookie)){
  if(req.method!=='GET'||req.url.split('?')[0]!=='/')return send(403,{})
  res.writeHead(403,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'})
  return res.end('<!doctype html><title>HomeOS</title><p>Open HomeOS with Start-HomeOS.cmd. This page was opened without this launch\'s access code.')
 }
 if(callback){
  let result='failed'
  try{
   const c=await auth.finish(new URL(req.url,'http://'+host).searchParams,host)
   save('connections.json',{...cfg,ha:c})
   cfg.ha=c;devices=[];await refresh('ha')
   result='linked'
  }catch{}
  res.writeHead(303,{Location:'/?ha='+result+'#smart','Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
  return res.end()
 }
if(req.url.startsWith('/watch/')||req.url.startsWith('/media/'))return await video(req,res,cfg.ha,auth,devices)
if(req.url==='/listen'&&req.method==='POST'){
 if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='audio/pcm')return send(403,{})
 const chunks=[];let bytes=0
 for await(const chunk of req){bytes+=chunk.length;if(bytes>480000)return send(413,{});chunks.push(chunk)}
 if(listening||bytes<2000)return send(422,{})
 listening=true
 const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File','listen.ps1'],{windowsHide:true,timeout:18000})
 let words=''
 child.stdout.setEncoding('utf8')
 child.stdout.on('data',chunk=>words+=chunk)
 child.stderr.resume()
 child.stdin.on('error',()=>{})
 child.on('error',()=>{})
 child.on('close',code=>{listening=false;send(code===0?200:503,{text:words.trim()})})
 child.stdin.end(Buffer.concat(chunks).toString('base64'))
 return
}
// Accept only same-origin requests for known camera entities.
const camera=req.url.match(/^\/camera\/(snapshot|stream)\/(camera\.[a-z0-9_]+)(?:\?at=\d+)?$/)
if(camera&&req.method==='GET'){
 const [,mode,id]=camera
 const c=cfg.ha
 if(!c||!devices.some(d=>d.camera===id))return send(404,{})
 if(req.headers['sec-fetch-site']!=='same-origin')return send(403,{})
 const abort=new AbortController()
 res.on('close',()=>abort.abort())
 const timer=setTimeout(()=>abort.abort(),15000)
 try{
  const endpoint=mode==='stream'?'camera_proxy_stream':'camera_proxy'
  const upstream=await fetch(c.url+'/api/'+endpoint+'/'+id,{signal:abort.signal,redirect:'error',headers:{Authorization:'Bearer '+await auth.bearer(c)}})
  const mime=upstream.headers.get('content-type')||''
  if(!upstream.ok||cfg.ha!==c||!(/^(image\/(jpeg|png|webp)|multipart\/x-mixed-replace)(;|$)/i.test(mime))){
   abort.abort();return send(502,{})
  }
  if(mode==='stream')clearTimeout(timer)
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'})
  await pipeline(Readable.fromWeb(upstream.body),res,{signal:abort.signal})
 }catch{if(!res.headersSent&&!res.destroyed)send(502,{});else res.destroy()}
 finally{clearTimeout(timer)}
 return
}
 if(req.method==='GET'&&Object.hasOwn(files,req.url)){
  res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':req.url.endsWith('.js')?'application/javascript':'text/html;charset=utf-8','Cache-Control':'no-store'})
  return res.end(fs.readFileSync(files[req.url]))
 }
 if(req.method==='POST'){
  if(req.headers['content-type']!=='application/json'||req.headers.origin!=='http://'+host)return send(403,{})
  let buf='';req.setEncoding('utf8')
  for await(const chunk of req){buf+=chunk;if(buf.length>2000000)return send(413,{})}
  const body=JSON.parse(buf)
  if(req.url==='/ha/login'&&haUrl)return send(200,{location:auth.begin(host)})
  if(req.url==='/data'){
   if(body.rev!==db.rev)return send(409,{})
   if(!['items','recipes','events'].every(k=>Array.isArray(body[k]))||!body.meals)return send(400,{})
   const data={...body,rev:db.rev+1}
   if(db.rev)save('previous.json',db)
   save('house.json',data);db=data
  }else if(req.url==='/connect'){
   let {kind,url,token,person,provider,id}=body
   if(!['ha','calendar'].includes(kind))return send(400,{})
   if(kind==='calendar'){
    if(url){
     if(!person||!['Google','Apple','Outlook'].includes(provider))return send(400,{})
     kind='feed-'+crypto.randomUUID()
     url=url.replace(/^webcal:/i,'https:')
    }else if(feeds().includes(id))kind=id
    else return send(400,{})
   }
   if(url){
    const u=new URL(url)
    if(u.username||u.password||!(u.protocol==='https:'||kind==='ha'&&u.protocol==='http:'))return send(400,{})
    if(kind==='ha'&&!token)return send(400,{})
    if(kind!=='ha'){
     const domains={Google:['calendar.google.com'],Apple:['icloud.com'],Outlook:['outlook.live.com','outlook.office365.com','outlook.office.com']}
     if(!domains[provider].some(d=>u.hostname===d||u.hostname.endsWith('.'+d)))return send(400,{})
    }
    cfg[kind]={person,provider,url:kind==='ha'?u.origin:url,token}
   }else delete cfg[kind]
   save('connections.json',cfg)
   if(kind==='ha'){devices=[];ha=url?'Connecting':'Disconnected'}else{delete external[kind];calendar[kind]='Connecting'}
   await refresh(kind)
  }else return send(404,{})
 }else if(req.method!=='GET'||req.url!=='/data')return send(404,{})
 send(200,{haUrl,db,external:feeds().flatMap(id=>(external[id]||[]).map(e=>({...e,person:db.feedOwners?.[id]||cfg[id].person}))),devices,feeds:feeds().map(id=>({id,person:db.feedOwners?.[id]||cfg[id].person,provider:cfg[id].provider,status:calendar[id]||'Connecting'})),ha})
 }catch{send(400,{})}
}).listen(port,'127.0.0.1',()=>console.log('HomeOS http://127.0.0.1:'+port))
}