import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'

// Per-launch proof that a request comes from a browser the launcher opened.
// Header checks (Host, Origin, Sec-Fetch-Site) only stop web pages, so they are not authorization.
export function launchAccess(port){
 const token=randomBytes(32).toString('hex'),name='homeos_session_'+port
 const digest=value=>createHash('sha256').update(value).digest()
 const matches=value=>timingSafeEqual(digest(value),digest(token))
 return {
  token,
  // Cookies are not isolated by port, so the name carries the port.
  cookie:()=>name+'='+token+'; HttpOnly; SameSite=Lax; Path=/',
  accepts:url=>matches(new URL(url,'http://localhost').searchParams.get('launch')||''),
  allows:header=>String(header||'').split(';').some(part=>{
   const at=part.indexOf('=')
   return at>0&&part.slice(0,at).trim()===name&&matches(part.slice(at+1).trim())
  })
 }
}
