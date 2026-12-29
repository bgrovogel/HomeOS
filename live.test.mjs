import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {Writable} from 'node:stream'
import {video} from './live.mjs'
// The legacy video relay against a synthetic Home Assistant held in memory.
const origin='http://ha.test',camera='camera.sample',realSocket=globalThis.WebSocket,realFetch=globalThis.fetch
let next=0
globalThis.WebSocket=class{
 constructor(){queueMicrotask(()=>this.say({type:'auth_required'}))}
 say(m){this.onmessage({data:JSON.stringify(m)})}
 send(text){queueMicrotask(()=>this.say(JSON.parse(text).type==='auth'?{type:'auth_ok'}:{type:'result',result:{url:'/api/hls/a/playlist.m3u8'}}))}
 close(){}
}
// The master playlist names one media playlist, which names new segments on every poll.
const playlist=body=>new Response('#EXTM3U\n'+body,{headers:{'content-type':'application/vnd.apple.mpegurl'}})
globalThis.fetch=async resource=>String(resource).endsWith('/playlist.m3u8')?playlist('media.m3u8'):playlist(Array.from({length:100},()=>next+++'.m4s').join('\n'))
after(()=>{globalThis.WebSocket=realSocket;globalThis.fetch=realFetch})
async function get(url){
 const chunks=[],res=new Writable({write(c,_,done){chunks.push(c);done()}})
 res.writeHead=status=>{res.status=status}
 await video({url,method:'GET',headers:{'sec-fetch-site':'same-origin'}},res,config,{bearer:async()=>'synthetic'},[{camera,native:true}])
 return {status:res.status,body:Buffer.concat(chunks).toString()}
}
const config={url:origin}

test('the playlist a long live view keeps polling is never forgotten',async()=>{
 // Arrange
 const media=(await get('/watch/'+camera)).body.split('\n')[1]
 const statuses=[]
 // Act
 for(let poll=0;poll<20;poll++)statuses.push((await get(media)).status)
 // Assert
 assert.deepEqual(statuses,Array(20).fill(200),'the player asks for this one address for as long as the view is open')
})
