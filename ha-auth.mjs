import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'

// Protect the refresh credential under the signed-in Windows account.
// Only pass secrets via standard input. Access tokens remain in memory.
function protect(input,encrypt){
 const script='Add-Type -AssemblyName System.Security; $x=[Console]::In.ReadToEnd(); $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser; '+
 (encrypt?'[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($x),$null,$scope))':'[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($x),$null,$scope))')
 return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:10000,input,encoding:'utf8'}).trim()
}
export function homeAuth(url){
 const pending=new Map(),tokens=new WeakMap()
 async function exchange(fields){
  const res=await fetch(url+'/auth/token',{method:'POST',redirect:'error',body:new URLSearchParams(fields),signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error('Authorization failed')
  const data=await res.json()
  if(!data.access_token)throw Error('Missing token')
  return data
 }
 function remember(c,data){
  tokens.set(c,{value:data.access_token,until:Date.now()+1000*(data.expires_in-60)})
 }
 return {
  begin(host){
   const state=randomBytes(32).toString('hex'),client_id='http://'+host+'/'
   for(const [key,item] of pending)if(item.until<Date.now())pending.delete(key)
   pending.set(state,{client_id,until:Date.now()+600000})
   return url+'/auth/authorize?'+new URLSearchParams({client_id,redirect_uri:client_id+'ha/callback',state,response_type:'code'})
  },
  async finish(query,host){
   const state=query.get('state'),session=pending.get(state)
   pending.delete(state)
   if(!session||session.until<Date.now()||session.client_id!=='http://'+host+'/'||!query.get('code'))throw Error('Invalid callback')
   const client_id=session.client_id
   const data=await exchange({grant_type:'authorization_code',code:query.get('code'),client_id})
   if(!data.refresh_token)throw Error('No refresh token')
   const c={client_id,url,protectedRefresh:protect(data.refresh_token,true)}
   remember(c,data)
   return c
  },
  async bearer(c){
   if(!c.protectedRefresh)return c.token
   if(c.url!==url)throw Error('Server changed')
   if(!(tokens.get(c)?.until>Date.now())){
    const data=await exchange({grant_type:'refresh_token',client_id:c.client_id,refresh_token:protect(c.protectedRefresh,false)})
    remember(c,data)
   }
   return tokens.get(c).value
  }
 }
}
