import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
// Regression tests for #39: the legacy launch token must not outlive the server run that issued it.
// Every case starts its own server on a free loopback port with a temporary data folder and no Home Assistant link.
async function freePort(){
 const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening')
 const {port}=probe.address();probe.close();await once(probe,'close');return port
}
function get(port,path){
 return new Promise((done,fail)=>{
  const req=http.request({host:'127.0.0.1',port,path,method:'GET',headers:{host:'127.0.0.1:'+port}},res=>{res.resume();res.on('end',()=>done({status:res.statusCode,headers:res.headers}))})
  req.on('error',fail);req.end()
 })
}
async function startServer(dir){
 const port=await freePort()
 const child=spawn(process.execPath,[resolve('server.mjs')],{env:{...process.env,HOMEOS_PORT:String(port),HOMEOS_DATA:dir},stdio:['ignore','pipe','inherit']})
 await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Test server failed to start')})])
 return {child,port}
}
async function stop(child,signal){
 const exited=once(child,'exit')
 child.kill(signal)
 await exited
}
const tokenIn=dir=>readFileSync(join(dir,'launch-token'),'utf8').trim()
const temporaryDir=()=>mkdtempSync(join(tmpdir(),'homeos-token-'))

// Node cannot deliver SIGTERM or SIGINT to a child process on Windows (kill ends it at once), so these cases run where signals exist.
// A real Ctrl+C in the server's console window raises SIGINT on Windows; start-up cleanup in the launcher covers the cases that skip it.
const signals={skip:process.platform==='win32'&&'signals cannot be delivered to a child process on Windows'}
for(const signal of ['SIGTERM','SIGINT']){
 test('the launch token file is removed when the server stops on '+signal,signals,async()=>{
  // Arrange
  const dir=temporaryDir()
  const {child}=await startServer(dir)
  try{
   assert(existsSync(join(dir,'launch-token')),'the server writes a token file while it runs')
   // Act
   await stop(child,signal)
   // Assert
   assert(!existsSync(join(dir,'launch-token')),'a stopped server must not leave a usable token behind')
  }finally{child.kill();rmSync(dir,{recursive:true,force:true})}
 })
}

test('a token from a previous server run is rejected after a restart',async()=>{
 // Arrange
 const dir=temporaryDir()
 const first=await startServer(dir)
 let second
 try{
  const oldToken=tokenIn(dir)
  await stop(first.child,'SIGTERM')
  second=await startServer(dir)
  // Act
  const replay=await get(second.port,'/?launch='+oldToken)
  const fresh=await get(second.port,'/?launch='+tokenIn(dir))
  // Assert
  assert.equal(replay.status,403,'the previous run\'s token must not start a session')
  assert(!replay.headers['set-cookie'],'a replayed token must not set a cookie')
  assert.equal(fresh.status,303,'the current token still works')
 }finally{first.child.kill();second?.child.kill();rmSync(dir,{recursive:true,force:true})}
})

test('a stale token file left by a crash is replaced at start',async()=>{
 // Arrange
 const dir=temporaryDir()
 const stale='a'.repeat(64)
 writeFileSync(join(dir,'launch-token'),stale)
 const {child,port}=await startServer(dir)
 try{
  // Act
  const replay=await get(port,'/?launch='+stale)
  // Assert
  assert.notEqual(tokenIn(dir),stale,'the server issues a new token for this run')
  assert.equal(replay.status,403,'the stale token is not accepted')
 }finally{child.kill();rmSync(dir,{recursive:true,force:true})}
})

test('a server leaves a newer token file alone when it stops',signals,async()=>{
 // Arrange
 const dir=temporaryDir()
 const {child}=await startServer(dir)
 try{
  writeFileSync(join(dir,'launch-token'),'b'.repeat(64))
  // Act
  await stop(child,'SIGTERM')
  // Assert
  assert.equal(tokenIn(dir),'b'.repeat(64),'only the token this run wrote may be removed')
 }finally{child.kill();rmSync(dir,{recursive:true,force:true})}
})

test('the launcher deletes an old token before it starts the server and waits for the new one',()=>{
 // Arrange
 const lines=readFileSync('Start-HomeOS.cmd','utf8').split(/\r?\n/)
 const at=pattern=>lines.findIndex(line=>pattern.test(line))
 // Act
 const remove=at(/del\b.*launch-token/i),startServer=at(/start .*node server\.mjs/i),readToken=at(/set \/p TOKEN=/i)
 // Assert
 assert(remove>=0,'the launcher must delete a stale launch-token')
 assert(remove<startServer,'the stale token must be deleted before the server starts')
 assert(startServer<readToken,'the token is read after the server start')
 assert(lines.some(line=>/^\s*:wait/i.test(line)),'the launcher must wait until the new token exists, not sleep a fixed time')
})
