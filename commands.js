// Timer alarms run in this browser. Store absolute deadlines to survive refresh.
const commandBox=$('assistant'), promptField=$('utterance')
let recording=null,alarm,review=null
let timers=[]
try{timers=JSON.parse(localStorage.getItem('homeos.timers')||'[]')}catch{}
function statusNote(text){$('reply').textContent=text}
function audioReady(){
 alarm??=new AudioContext()
 if(alarm.state==='suspended')alarm.resume().catch(()=>{})
}
function chime(){
 if(!alarm)return
 for(const offset of [0,.35,.7,1.4,1.75,2.1]){
  const osc=alarm.createOscillator(),gain=alarm.createGain(),t=alarm.currentTime+offset
  osc.frequency.value=830
  gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.16,t+.02);gain.gain.exponentialRampToValueAtTime(.0001,t+.29)
  osc.connect(gain).connect(alarm.destination);osc.start(t);osc.stop(t+.32)
 }
}
function saveTimers(){try{localStorage.setItem('homeos.timers',JSON.stringify(timers))}catch{}}
function clockTimers(){
 const now=Date.now()
 const finished=timers.filter(t=>!t.paused&&t.end<=now)
 const notify=finished.some(t=>!t.rang)
 if(notify){finished.forEach(t=>t.rang=true);saveTimers();chime()}
 const first=timers.filter(t=>!t.paused).sort((a,b)=>a.end-b.end)[0]
 const display=t=>{
  let seconds=Math.ceil((t.paused||t.end-now)/1000)
  if(seconds<=0)return 'Done'
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
 }
 $('timerButton').hidden=!timers.length
 $('timerButton').textContent=first?first.name+' · '+display(first):'Timers paused'
 $('timerButton').classList.toggle('ring',!!finished.length)
 for(let t of timers){const label=$('duration-'+t.id);if(label)label.textContent=display(t)}
 if(notify){if(!commandBox.open&&!$('viewer').open)openAssistant();else timerList()}
}
function timerList(){
 $('timers').replaceChildren()
 timers.forEach(t=>{
  const row=document.createElement('div');row.className='row'
  row.innerHTML='<span>'+esc(t.name)+'</span><b id="duration-'+t.id+'"></b>'
  function btn(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{audioReady();fn();saveTimers();timerList()};row.append(b)}
  if(t.paused||t.end>Date.now())btn(t.paused?'Resume':'Pause',()=>{if(t.paused){t.end=Date.now()+t.paused;delete t.paused}else t.paused=Math.max(1,t.end-Date.now())})
  btn(t.rang?'Dismiss':'Cancel',()=>{timers=timers.filter(x=>x!==t)})
  $('timers').append(row)
 })
 clockTimers()
}
function openAssistant(){
 if(!commandBox.open)commandBox.showModal()
 timerList()
}
$('ask').onclick=$('timerButton').onclick=()=>{audioReady();openAssistant()}
$('closeAsk').onclick=()=>commandBox.close()
commandBox.onclose=()=>{recording?.(true);review=null;$('review').hidden=true}
setInterval(clockTimers,500)
timerList()
async function listen(){
 if(recording){recording();return}
 audioReady()
 let stream,ctx
 try{
  $('speak').disabled=true
  statusNote('Allow microphone access for this site to speak.')
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
  ctx=new AudioContext({sampleRate:16000})
  await ctx.audioWorklet.addModule('/mic.js')
  if(!commandBox.open)throw Error()
  const source=ctx.createMediaStreamSource(stream),node=new AudioWorkletNode(ctx,'home-mic')
  const frames=[]
  node.port.onmessage=e=>frames.push(e.data)
  source.connect(node);node.connect(ctx.destination)
  $('speak').disabled=false;$('speak').textContent='Stop listening'
  statusNote('Listening locally. Tap Stop when finished.')
  const timeout=setTimeout(()=>recording?.(),12000)
  recording=async(discard=false)=>{
   clearTimeout(timeout);recording=null
   stream.getTracks().forEach(t=>t.stop());node.disconnect();ctx.close()
   $('speak').textContent='Speak';if(discard){statusNote('Recording canceled.');return}
   $('speak').disabled=true;statusNote('Transcribing on this PC…')
   const pcm=new Int16Array(frames.reduce((n,a)=>n+a.length,0))
   let i=0
   for(let a of frames)for(let x of a)pcm[i++]=Math.max(-1,Math.min(1,x))*32767
   try{
    const res=await fetch('/listen',{method:'POST',headers:{'Content-Type':'audio/pcm'},body:pcm})
    const data=await res.json()
    if(!res.ok||!data.text)throw Error()
    if(!commandBox.open)return
    promptField.value=data.text
    if(/^(?:add|put) /i.test(data.text)&&/\b(?:list|groceries)\b/i.test(data.text)){statusNote('Check the transcript, then tap Run to add groceries.');return}
    await interpret(data.text)
   }catch{statusNote('Could not recognize that. Try again or type below.')}
   finally{$('speak').disabled=false}
  }
 }catch{
  stream?.getTracks().forEach(t=>t.stop());ctx?.close()
  $('speak').disabled=false;statusNote('Microphone unavailable. Check browser permission or use the keyboard.')
 }
}
$('speak').onclick=listen
const numbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
function digits(s){return s.replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|a|an)\b/gi,x=>({a:1,an:1,thirty:30,forty:40,fifty:50,sixty:60}[x.toLowerCase()]||numbers.indexOf(x.toLowerCase()))).replace(/\b([2-5])0[ -]([1-9])\b/g,'$1$2')}
function understandDate(s){
 const when=s.match(/\b(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|\d{4}-\d\d-\d\d)\b/i)
 if(!when)return null
 let date=new Date(),word=when[1].toLowerCase()
 if(word==='tomorrow')date.setDate(date.getDate()+1)
 else if(word.includes('-')){date=new Date(word+'T12:00');if(iso(date)!==word)return null}
 else if(word!=='today'){const n='sunday monday tuesday wednesday thursday friday saturday'.split(' ').indexOf(word);date.setDate(date.getDate()+(n-date.getDay()+7)%7)}
 let rest=s.replace(when[0],'').trim().replace(/\b(on|for)\s*$/i,'').trim()
 let tm=rest.match(/\bat\s+(\w+)(?::(\d\d))?\s*([ap]\.?\s*m\.?)?\s*$/i),time=''
 if(tm){
  let h=Number(digits(tm[1])),min=Number(tm[2]||0)
  if(!Number.isInteger(h)||h>23||min>59||tm[3]&&(h<1||h>12))return null
  if(tm[3])h=h%12+(/^p/i.test(tm[3])?12:0)
  time=String(h).padStart(2,'0')+':'+String(min).padStart(2,'0')
  rest=rest.slice(0,tm.index).trim()
 }
 return {day:iso(date),time,name:rest.replace(/\s+(?:on|for)$/i,'').trim()}
}
function preview(event,index){
 review={event,index,rev:db.rev}
 $('review').hidden=false
 $('evName').value=event.name;$('evDay').value=event.day;$('evTime').value=event.time
 $('evWho').replaceChildren(...[...new Set(['Family',...db.people,event.person])].map(n=>new Option(n,n)))
 $('evWho').value=event.person
 statusNote(index<0?'Review this new HomeOS event.':'Review the changes before saving.')
}
$('review').onsubmit=async e=>{
 e.preventDefault()
 if(!review||review.rev!==db.rev){statusNote('Calendar changed. Please start again.');return}
 const event={name:$('evName').value.trim(),day:$('evDay').value,time:$('evTime').value,person:$('evWho').value}
 if(!event.name)return
 const ok=await change(d=>{if(review.index<0)d.events.push(event);else d.events[review.index]={...d.events[review.index],...event}})
 if(ok){review=null;$('review').hidden=true;day=event.day;$('filter').value='Everyone';render();statusNote('Saved to HomeOS for '+event.day+'.');promptField.value=''}
 else statusNote('Unable to save. Check the dashboard and retry.')
}
$('discard').onclick=()=>{review=null;$('review').hidden=true;statusNote('No calendar changes made.')}
async function interpret(raw){
 let s=raw.trim().replace(/[.?!]+$/,'').replace(/^(?:hey )?home\s*os[, ]+|^please /i,'')
 review=null;$('review').hidden=true
 if(/\btimer\b/i.test(s)&&/^(?:start|set|timer|\d)/i.test(s)){
  const matches=[...digits(s).matchAll(/\b(\d+)\s*[- ]?\s*(hours?|minutes?|seconds?|mins?|secs?)\b/gi)]
  const sec=matches.reduce((n,m)=>n+Number(m[1])*({h:3600,m:60,s:1}[m[2][0].toLowerCase()]),0)
  if(!sec||sec>86400||/\b(cancel|stop|pause|remove|half|quarter)\b/i.test(s))return statusNote('Try “Set a timer for 10 minutes”. Use the timer controls to pause or cancel.')
  let name=s.match(/\b(?:called|named)\s+(.+)$/i)?.[1]||'Timer '+(timers.length+1)
  timers.push({name,id:crypto.randomUUID(),end:Date.now()+sec*1000})
  saveTimers();timerList();promptField.value='';return statusNote(name+' started. Keep HomeOS open for the chime.')
 }
 if(!db)return statusNote('Waiting for HomeOS to connect.')
 let grocery=s.match(/^(?:add|put)\s+(.+?)\s+(?:on|to|onto)\s+(?:(?:my|our|the|like)\s+)?(?:(?:grocery|shopping|food)\s+list|groceries|list)$/i)
 if(grocery){
  let items=grocery[1].split(/,\s*(?:and )?|\s+and\s+/i).map(x=>x.trim()).filter(Boolean)
  if(await change(d=>items.forEach(v=>add(d,v)))){promptField.value='';return statusNote('On your grocery list: '+items.join(', '))}
  return statusNote('Could not save. Try again.')
 }
 const move=s.match(/^(?:move|reschedule|update) (.+?) to (.+)$/i)
 if(move){
  const hits=db.events.map((e,i)=>({...e,i})).filter(e=>e.name.toLowerCase()===move[1].toLowerCase())
  if(hits.length!==1)return statusNote('Choose Edit beside a local event in Household. Imported events are read-only.')
  if(hits[0].repeat&&hits[0].repeat!=='none'||hits[0].end)return statusNote('Choose Edit in Household to move a series or an appointment with an end time.')
  const dest=understandDate(move[2])
  if(dest&&!dest.name)return preview({...hits[0],day:dest.day,time:dest.time||hits[0].time},hits[0].i)
 }
 if(/^(?:add|schedule|create) /i.test(s)){
  const e=understandDate(s.replace(/^(add|schedule|create) (?:an? event (?:called )?)?/i,'').replace(/\s+to (?:my |our |the )?calendar\b/i,''))
  if(e?.name)return preview({...e,person:'Family'},-1)
 }
 statusNote('Try one of the examples below. Include a day and use AM or PM for appointments.')
}
$('commandForm').onsubmit=e=>{e.preventDefault();audioReady();interpret(promptField.value)}
document.querySelectorAll('[data-example]').forEach(b=>b.onclick=()=>{promptField.value=b.textContent;promptField.focus()})
