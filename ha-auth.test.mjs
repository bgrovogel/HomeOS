import {homeAuth} from './ha-auth.mjs'
import assert from 'node:assert/strict'
// Arrange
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
// Act
const cfg=await auth.finish(q,host)
const first=await auth.bearer(cfg)
const refreshed=await auth.bearer(structuredClone(cfg))
const replay=()=>auth.finish(q,host)
// Assert
assert.equal(first,'fake1')
assert(!JSON.stringify(cfg).includes('example'))
assert.equal(refreshed,'fake2')
await assert.rejects(replay)
console.log('Protected refresh, reload and replay tests passed')
