import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
// Runs the real Start-HomeOS.cmd against a temporary data folder, with a stand-in for the browser.
const port=4177
const inUse=()=>new Promise(done=>{const s=net.connect(port,'127.0.0.1');s.once('connect',()=>{s.destroy();done(true)});s.once('error',()=>done(false))})
const get=url=>new Promise((done,fail)=>http.get(url,res=>{res.resume();done(res)}).on('error',fail))
// A server is the test's own only if it accepts the token written to the temporary folder. Anything else is left running.
async function stopOwnServer(dir){
 for(let tries=0;tries<20;tries++){
  try{
   const token=readFileSync(join(dir,'launch-token'),'utf8').trim()
   if((await get(`http://127.0.0.1:${port}/?launch=${token}`)).statusCode!==303)return
   execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess -Force`])
   return
  }catch{await delay(500)}
 }
}

test('the Windows launcher starts the server and opens a signed-in address',{skip:process.platform!=='win32'&&'Windows only',timeout:60000},async t=>{
 // A HomeOS already running here is the household's own: leave it alone.
 if(await inUse()){
  assert(!process.env.CI,'port '+port+' must be free on a CI runner')
  return t.skip('port '+port+' is in use')
 }
 // Arrange
 const dir=mkdtempSync(join(tmpdir(),'homeos-launcher-')),opened=join(dir,'opened.txt'),browser=join(dir,'browser.cmd')
 writeFileSync(browser,'@echo off\r\n>"%~dp0opened.txt" echo %~1\r\n')
 const env={...process.env,HOMEOS_DATA:dir,HOMEOS_BROWSER:browser,HOMEOS_SKIP_VM:"1"}
 delete env.HOMEOS_PORT
 try{
  // Act
  const launcher=spawn('cmd.exe',['/d','/c',resolve('Start-HomeOS.cmd')],{env,stdio:'ignore'})
  await once(launcher,'exit')
  assert(existsSync(opened),'the launcher should open the browser')
  const url=readFileSync(opened,'utf8').trim()
  const res=await get(url)
  // Assert
  assert.match(url,/^http:\/\/127\.0\.0\.1:4177\/\?launch=.+/,'the address should carry the launch token')
  assert.equal(res.statusCode,303,'the token should be accepted')
  assert.match(String(res.headers['set-cookie']),/HttpOnly/i,'the browser should be signed in')
 }finally{
  try{await stopOwnServer(dir)}
  finally{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200})}
 }
})
