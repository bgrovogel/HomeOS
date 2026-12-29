import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
// Regression tests for F-01: header checks that any local client can forge must not authorize camera, data or connection requests.
// Everything runs against a synthetic Home Assistant on loopback and a temporary data folder.
const synthetic='synthetic-test-token',camera='camera.front_door',jpeg=Buffer.from([0xff,0xd8,0xff,0xd9])
let server,ha,dir,port,tokenFile,upstream={states:0,snapshots:0}

const listen=async(srv)=>{srv.listen(0,'127.0.0.1');await once(srv,'listening');return srv.address().port}
async function freePort(){const s=net.createServer();const p=await listen(s);s.close();await once(s,'close');return p}
function send(path,{method='GET',headers={},body}={}){
 return new Promise((done,fail)=>{
  const req=http.request({host:'127.0.0.1',port,path,method,headers:{host:'127.0.0.1:'+port,...headers}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>done({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))
  })
  req.on('error',fail);req.end(body)
 })
}
// What a non-browser local client can send: any header value, including ones a browser reserves.
const forged={'sec-fetch-site':'same-origin',origin:()=>'http://127.0.0.1:'+port}
const headersFor=(extra={})=>Object.fromEntries(Object.entries({...extra}).map(([k,v])=>[k,typeof v==='function'?v():v]))
const asBrowser=(cookie,extra={})=>headersFor({...extra,...(cookie?{cookie}:{})})
const json={'content-type':'application/json'}
const launchToken=()=>existsSync(tokenFile)?readFileSync(tokenFile,'utf8').trim():''
async function login(){
 const token=launchToken()
 assert(token,'server must write a per-launch token file for the launcher')
 const res=await send('/?launch='+token)
 return {res,cookie:(res.headers['set-cookie']?.[0]||'').split(';')[0]}
}

before(async()=>{
 ha=http.createServer((req,res)=>{
  if(req.headers.authorization!=='Bearer '+synthetic){res.writeHead(401);return res.end()}
  if(req.url==='/api/states'){upstream.states++;res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify([{entity_id:camera,state:'idle',attributes:{friendly_name:'Front door'}}]))}
  if(req.url==='/api/camera_proxy/'+camera){upstream.snapshots++;res.writeHead(200,{'content-type':'image/jpeg'});return res.end(jpeg)}
  res.writeHead(404);res.end()
 })
 const haPort=await listen(ha)
 dir=mkdtempSync(join(tmpdir(),'homeos-access-'));tokenFile=join(dir,'launch-token')
 writeFileSync(join(dir,'connections.json'),JSON.stringify({ha:{url:'http://127.0.0.1:'+haPort,token:synthetic}}))
 port=await freePort()
 server=spawn(process.execPath,[resolve('server.mjs')],{env:{...process.env,HOMEOS_PORT:String(port),HOMEOS_DATA:dir},stdio:['ignore','pipe','inherit']})
 await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Test server failed to start')})])
 for(let n=0;n<100&&!upstream.states;n++)await new Promise(r=>setTimeout(r,50))
 assert(upstream.states,'synthetic Home Assistant was never polled')
 await new Promise(r=>setTimeout(r,200))
})
after(()=>{server?.kill();ha?.close();if(dir)rmSync(dir,{recursive:true,force:true})})

test('a client forging Host, Origin and Sec-Fetch-Site gets no camera snapshot',async()=>{
 // Arrange
 const before=upstream.snapshots
 // Act
 const res=await send('/camera/snapshot/'+camera,{headers:headersFor(forged)})
 // Assert
 assert.equal(res.status,403,'forged headers must not authorize a snapshot')
 assert.equal(upstream.snapshots,before,'the Home Assistant credential must not be used for an unauthenticated request')
})

test('a client forging headers gets no camera stream or live view',async()=>{
 const stream=await send('/camera/stream/'+camera,{headers:headersFor(forged)})
 const watch=await send('/watch/'+camera,{headers:headersFor(forged)})
 const media=await send('/media/abc/def',{headers:headersFor(forged)})
 assert.deepEqual([stream.status,watch.status,media.status],[403,403,403])
})

test('a client forging headers cannot read household data or camera ids',async()=>{
 const res=await send('/data',{headers:headersFor(forged)})
 assert.equal(res.status,403,'GET /data lists camera ids and household records')
 assert(!res.body.toString().includes(camera))
})

test('an unauthenticated page request explains how to launch HomeOS and leaks nothing',async()=>{
 const res=await send('/')
 assert.equal(res.status,403)
 assert.match(res.body.toString(),/Start-HomeOS\.cmd/)
 assert(!res.body.toString().includes(launchToken()||'no-token-yet'),'the launch token must never be in a response body')
 assert(!res.headers['set-cookie'])
})

test('a wrong launch token is rejected and sets no cookie',async()=>{
 const res=await send('/?launch='+'0'.repeat(64))
 assert.equal(res.status,403)
 assert(!res.headers['set-cookie'],'no session may be issued for a wrong token')
})

test('the launch token is exchanged for an HttpOnly same-site session cookie',async()=>{
 const {res}=await login()
 assert.equal(res.status,303)
 assert.equal(res.headers.location,'/')
 const cookie=res.headers['set-cookie'][0]
 assert.match(cookie,new RegExp('^homeos_session_'+port+'='))
 assert.match(cookie,/; HttpOnly/i)
 assert.match(cookie,/; SameSite=(Lax|Strict)/i)
 assert.match(cookie,/; Path=\//i)
 assert.equal(res.headers['referrer-policy'],'no-referrer')
})

test('a launched browser can ask for a newer snapshot under a numbered address',async()=>{
 // Arrange
 const {cookie}=await login(),headers=asBrowser(cookie,{'sec-fetch-site':'same-origin'})
 // Act
 const numbered=await send('/camera/snapshot/'+camera+'?at=1798552504142',{headers})
 const other=await send('/camera/snapshot/'+camera+'?at=1&entity=camera.other',{headers})
 // Assert
 assert.equal(numbered.status,200,'each refresh needs its own address')
 assert.equal(numbered.headers['content-type'],'image/jpeg')
 assert.equal(other.status,404,'only the number is accepted')
})

test('a launched browser session still reaches the page, data, snapshot and saves',async()=>{
 const {cookie}=await login()
 const page=await send('/',{headers:asBrowser(cookie)})
 const data=await send('/data',{headers:asBrowser(cookie)})
 const snap=await send('/camera/snapshot/'+camera,{headers:asBrowser(cookie,{'sec-fetch-site':'same-origin'})})
 const save=await send('/data',{method:'POST',headers:asBrowser(cookie,{...json,origin:()=>'http://127.0.0.1:'+port}),body:JSON.stringify({rev:0,items:[],events:[],meals:{},recipes:[]})})
 assert.deepEqual([page.status,data.status,snap.status,save.status],[200,200,200,200])
 assert(page.body.toString().includes('<'),'page body served')
 assert.equal(snap.headers['content-type'],'image/jpeg')
 assert(!page.body.toString().includes(launchToken()),'the launch token must never be in a response body')
 assert(JSON.parse(data.body).devices.some(d=>d.camera===camera))
})

test('a session cookie does not bypass the Host allow-list or the Origin check',async()=>{
 const {cookie}=await login()
 const rebound=await send('/data',{headers:{...asBrowser(cookie),host:'attacker.example:'+port}})
 const crossOrigin=await send('/data',{method:'POST',headers:asBrowser(cookie,{...json,origin:'http://attacker.example'}),body:'{}'})
 assert.deepEqual([rebound.status,crossOrigin.status],[403,403])
})

test('a cookie with the wrong value or a look-alike name is rejected',async()=>{
 const {cookie}=await login()
 const value=cookie.split('=')[1]
 for(const bad of ['homeos_session_'+port+'='+'0'.repeat(value.length),'x_'+cookie,'homeos_session_1='+value,'homeos_session_'+port+'=','a=b; '+cookie.split('=')[0]+'=nope']){
  const res=await send('/data',{headers:asBrowser(bad)})
  assert.equal(res.status,403,'rejected: '+bad.replace(value,'<token>'))
 }
 const mixed=await send('/data',{headers:asBrowser('other=1; '+cookie+'; another=2')})
 assert.equal(mixed.status,200,'a valid cookie among others is accepted')
})

test('Origin null and Host case variants are rejected even with a valid session',async()=>{
 const {cookie}=await login()
 const hosts=['LOCALHOST:'+port,'Localhost:'+port,'127.0.0.1:'+port+'.','127.0.0.1','localhost']
 const nullOrigin=await send('/data',{headers:asBrowser(cookie,{origin:'null'})})
 const nullPost=await send('/data',{method:'POST',headers:asBrowser(cookie,{...json,origin:'null'}),body:'{}'})
 assert.deepEqual([nullOrigin.status,nullPost.status],[403,403],'Origin null is not the page origin')
 for(const host of hosts){
  const res=await send('/data',{headers:{...asBrowser(cookie),host}})
  assert.equal(res.status,403,'Host '+host+' is not on the allow-list')
 }
})

// Keep last: before the fix this request unlinks the synthetic Home Assistant.
test('a client forging Origin cannot rewrite or unlink connections',async()=>{
 const stored=readFileSync(join(dir,'connections.json'),'utf8')
 const res=await send('/connect',{method:'POST',headers:headersFor({...json,...forged}),body:JSON.stringify({kind:'ha'})})
 assert.equal(res.status,403,'forged Origin must not authorize POST /connect')
 assert.equal(readFileSync(join(dir,'connections.json'),'utf8'),stored,'connections.json must be unchanged')
})
