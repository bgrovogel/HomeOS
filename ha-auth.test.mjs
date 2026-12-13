import {homeAuth} from './ha-auth.mjs'
import assert from 'node:assert/strict'
const auth=homeAuth('http://localhost:9012')
const host='127.0.0.1:4177'
const q=new URL(auth.begin(host)).searchParams
q.set('code','test')
let n=0
globalThis.fetch=async(url,params)=>{
 assert.equal(url,'http://localhost:9012/auth/token')
 if(n++)assert.equal(params.body.get('refresh_token'),'example')
 return Response.json({access_token:'fake'+n,expires_in:3600,refresh_token:'example'})
}
const cfg=await auth.finish(q,host)
assert.equal(await auth.bearer(cfg),'fake1')
assert(!JSON.stringify(cfg).includes('example'))
assert.equal(await auth.bearer(structuredClone(cfg)),'fake2')
await assert.rejects(auth.finish(q,host))
console.log('Protected refresh, reload and replay tests passed')
