const paths={
 devices:'M3 4H21V16H3ZM7 20H17M12 16V20',
 food:'M4 3V9Q4 12 8 12T12 9V3M8 3V21M20 3Q14 7 16 14H20M20 3V21',
 Network:'M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 13 16 16M12 20V19',
 Switches:'M7 6H17A6 6 0 0 1 17 18H7A6 6 0 0 1 7 6ZM9 12A2 2 0 1 0 9 12.1',
 Lights:'M9 20H15M9 17C9 13 5 13 5 8A7 7 0 0 1 19 8C19 13 15 13 15 17Z',
 house:'M3 10 12 2 21 10V21H15V14H9V21H3Z',
 smart:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
 family:'M3 5H21V21H3ZM3 10H21M8 3V7M16 3V7M8 14H10M14 14H16M8 17H10',
 cameras:'M2 6H15V18H2ZM15 10 22 6V18L15 14Z',
 settings:'M3 6H7M11 6H21M3 17H14M18 17H21M7 4H11V8H7ZM14 15H18V19H14Z',
 weather:'M7 19A5 5 0 1 1 8 9A6 6 0 0 1 19 12A3.5 3.5 0 0 1 18 19Z',
 Media:'M2 4H22V17H2ZM9 21H15M10 8 15 10.5 10 13Z',
 Printer:'M6 8V3H18V8M6 17H2V8H22V17H18M6 13H18V21H6ZM17 11H19',
 System:'M2 12H7L10 4 14 20 17 12H22'
}
function icon(key){return '<svg class=ico aria-hidden=true viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width="1.7" stroke-linecap=round stroke-linejoin=round><path d="'+(paths[key]||paths.System)+'"/></svg>'}
const pages={smart:'Overview',family:'Household',devices:'Devices',cameras:'Cameras',house:'3D house',settings:'Settings'}
$('routes').innerHTML=Object.entries(pages).map(([id,title])=>'<a aria-label="'+title+'" href="#'+id+'">'+icon(id)+'<span>'+title+'</span></a>').join('')
document.querySelectorAll('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon))
let page='',signature='',active=null
function route(){
 customizing=false;limit=36;
 let name=location.hash.slice(1)
 page=Object.hasOwn(pages,name)?name:name==='recipes'?'family':'smart'
 document.querySelectorAll('[data-view]').forEach(n=>n.hidden=n.dataset.view!==page)
 document.querySelectorAll('#routes a').forEach(n=>n.classList.toggle('current',n.hash==='#'+page))
 $('heading').textContent=pages[page];document.title=pages[page]+' · HomeOS'
 $('eyebrow').textContent='PROVIDENCE   /   '+new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase()
 if(page==='house')$('frame').src='/Providence.html'
 else $('frame').removeAttribute('src')
 $('viewer').close()
 renderCameras(true)
 tick();layout();window.scrollTo(0,0);if(name==='recipes')$('recipes').scrollIntoView({block:'start'})
}
function drawInventory(list){
 const healthy=info.ha.startsWith('Updated')
 $('health').classList.toggle('ok',healthy)
 $('health').textContent=healthy?'Synced '+info.ha.slice(8):info.ha
 const weather=info.devices.find(d=>d.group==='Weather')?.value.split(' · ')
 $('degrees').textContent=weather?.[1]||'—'
 $('skyState').textContent=weather?.[0]?.replaceAll('-',' ')||'No weather data'
 $('cTotal').textContent=feeds().length
 $('cText').textContent=feeds().length?'Open camera wall ↗':'Awaiting feeds ↗'
 $('chips').replaceChildren(...Array.from($('category').options).slice(0,7).map(opt=>{
  let b=document.createElement('button')
  b.textContent=opt.value||'All';b.className=opt.selected?'primary':''
  b.onclick=()=>{$('category').value=opt.value;drawDevices()};return b
 }))
 $('onlyStar').classList.toggle('primary',onlyStar)
 $('onlyMissing').classList.toggle('primary',onlyMissing)
 const selected=list.filter(d=>(!onlyStar||(prefs.stars||[]).includes(starKey(d)))&&(!onlyMissing||d.value.trim()==='unavailable'))
 $('matches').textContent=selected.length+' of '+info.devices.length+' states'
 $('more').hidden=selected.length<=limit
 const ordered=ensure('devices').order
 selected.sort((a,b)=>{const rank=d=>{let k=ordered.indexOf(starKey(d));return k<0?1e6:k};return rank(a)-rank(b)})
 const cards=selected.slice(0,limit).map(d=>{
  const n=document.createElement('article');n.className='entity';n.dataset.key=starKey(d);n.dataset.label=d.name
  const on=(prefs.stars||[]).includes(starKey(d))
  n.innerHTML='<header>'+icon(d.camera?'cameras':d.group)+'<small>'+esc(d.group)+'</small><button aria-label="Favorite '+esc(d.name)+'" aria-pressed="'+on+'">'+(on?'★':'☆')+'</button></header><div>'+esc(d.name)+'</div><p>'+esc(d.value)+'</p>'
  n.querySelector('button').onclick=()=>toggleStar(d)
  if(d.camera){const b=document.createElement('button');b.textContent='View camera';b.onclick=()=>openCam(d);n.append(b)}
  return n
 })
 $('devices').replaceChildren(...cards)
 if(!cards.length)$('devices').innerHTML='<p>No matching states. Try clearing a filter.</p>'
 showBoard()
 renderCameras()
 layout()
}
function feeds(){return info?.devices.filter(x=>x.camera)||[]}
function picture(img,cam,mode,caption){
 img.onload=()=>caption.textContent=mode==='stream'?'Live view':'Snapshot · '+new Date().toLocaleTimeString()
 img.onerror=()=>caption.textContent=mode==='stream'?'Stream unavailable. Try Snapshot.':'No picture available'
 // The browser reuses a picture it already has for the same address, so each request gets its own.
 img.src='/camera/'+mode+'/'+cam.camera+'?at='+Date.now()
}
let playback=null,watchdog,sessionId=0
function release(){
 sessionId++;clearTimeout(watchdog)
 if(playback){playback.destroy();playback=null}
 const v=$('player');v.onplaying=v.onerror=v.onwaiting=null
 v.pause();v.removeAttribute('src');v.load();v.hidden=true
 const img=$('big');img.onload=img.onerror=null;img.removeAttribute('src');img.hidden=true
}
function show(mode){
 release()
 const id=sessionId,cam=active,v=$('player'),note=$('videoStatus'),img=$('big')
 if(!cam)return
 note.textContent='Connecting…'
 if(mode==='snapshot'){img.hidden=false;picture(img,cam,'snapshot',note);return}
 function fallback(){
  if(id!==sessionId)return
  release();img.hidden=false;note.textContent='Connecting to image stream…'
  picture(img,cam,'stream',note)
  img.onload=()=>note.textContent='Image stream · reduced frame rate'
 }
 if(!cam.native)return fallback()
 const url='/watch/'+cam.camera
 v.hidden=false;v.muted=true
 v.onplaying=()=>{if(sessionId===id){clearTimeout(watchdog);note.textContent='Live video · '+cam.name}}
 v.onwaiting=()=>{if(id===sessionId){note.textContent='Buffering…';clearTimeout(watchdog);watchdog=setTimeout(fallback,25000)}}
 v.onerror=fallback
 watchdog=setTimeout(fallback,30000)
 if(window.Hls?.isSupported()){
  playback=new Hls({lowLatencyMode:true,backBufferLength:8,maxBufferLength:10})
  playback.on(Hls.Events.ERROR,(_,e)=>{if(e.fatal)fallback()})
  playback.on(Hls.Events.MANIFEST_PARSED,()=>{if(id===sessionId)v.play().catch(fallback)})
  playback.loadSource(url);playback.attachMedia(v)
 }else if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=url;v.play().catch(fallback)}
 else fallback()
}
function stopVideo(){active=null;release()}
$('viewer').onclose=stopVideo
$('closeView').onclick=()=>$('viewer').close()
$('still').onclick=()=>show('snapshot')
$('live').onclick=()=>show('stream')
const playing=new Map()
function stopWall(){for(const stop of [...playing.values()])stop()}
function addWallControl(tile,img,cam,stamp){
 const toggle=document.createElement('button');toggle.className='playHere';toggle.textContent='Watch here'
 tile.append(toggle)
 toggle.onclick=()=>{
  if(playing.has(cam.camera))return playing.get(cam.camera)()
  if(playing.size>=2)playing.values().next().value()
  const v=document.createElement('video');v.muted=true;v.playsInline=true
  let player,timer
  function stop(){
   if(!playing.delete(cam.camera))return
   clearTimeout(timer);v.onerror=null;v.onplaying=null;player?.destroy()
   v.pause();v.removeAttribute('src');v.load();v.remove()
   img.hidden=false;toggle.textContent='Watch here'
   if(page==='cameras'&&!document.hidden)picture(img,cam,'snapshot',stamp)
   else img.removeAttribute('src')
  }
  function fallback(){
   if(!playing.has(cam.camera))return
   clearTimeout(timer);v.onerror=null;v.onplaying=null;player?.destroy();player=null
   v.remove();img.hidden=false;picture(img,cam,'stream',stamp)
   img.onload=()=>stamp.textContent='Image stream · reduced frame rate'
  }
  playing.set(cam.camera,stop);toggle.textContent='Stop live view'
  stamp.textContent='Connecting…';img.onload=img.onerror=null
  if(!cam.native)return fallback()
  img.hidden=true;img.before(v)
  const src='/watch/'+cam.camera
  timer=setTimeout(fallback,30000)
  v.onplaying=()=>{clearTimeout(timer);stamp.textContent='● Live video'}
  v.onerror=fallback
  if(window.Hls?.isSupported()){
   player=new Hls({lowLatencyMode:true,backBufferLength:4,maxBufferLength:8})
   player.on(Hls.Events.ERROR,(_,e)=>{if(e.fatal&&player)fallback()})
   player.on(Hls.Events.MANIFEST_PARSED,()=>v.play().catch(fallback))
   player.loadSource(src);player.attachMedia(v)
  }else if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=src;v.play().catch(fallback)}
  else fallback()
 }
}
function renderCameras(force=false){
 const cams=feeds(),key=JSON.stringify(cams.map(c=>[c.camera,c.name,c.native,c.value==='unavailable']))
 if(page!=='cameras'||document.hidden){stopWall();signature='';$('wall').replaceChildren();if(document.hidden)$('viewer').close();return}
 if(!info)return
 if(active&&!cams.some(c=>c.camera===active.camera))$('viewer').close()
 if(!force&&signature===key)return
 stopWall();signature=key
 $('reload').hidden=!cams.length
 $('camNote').textContent=cams.length?'Tap to expand · Watch here plays up to two feeds · Other previews refresh every 5 seconds':'Home Assistant · Camera sources'
 $('wall').replaceChildren()
 if(!cams.length){
 $('wall').innerHTML='<article class=empty>'+icon('cameras')+'<h2>No camera feeds yet</h2><p>Finish UniFi Protect setup in Home Assistant. Enabled camera entities will appear here automatically.</p><a class=pill href="#settings">Connection settings →</a></article>'
 return
 }
 for(const cam of cams){
 const b=document.createElement('article'),img=new Image(),name=document.createElement('span'),stamp=document.createElement('span')
 b.dataset.key=cam.camera;b.dataset.label=cam.name;b.className='tile';img.alt=cam.name;name.textContent=cam.name+(cam.native?" · Live video":" · Image stream");stamp.className='stamp'
 const open=document.createElement('button');open.append(img,name,stamp);b.append(open);$('wall').append(b);if(ensure('wall').hidden.includes(cam.camera))continue
 if(cam.value==='unavailable'){stamp.textContent='Unavailable';open.disabled=true;continue}
 stamp.textContent='Loading snapshot…';picture(img,cam,'snapshot',stamp)
 addWallControl(b,img,cam,stamp);open.onclick=()=>openCam(cam)
 }
}
$('reload').onclick=()=>{renderCameras(true);layout()}
document.addEventListener('visibilitychange',()=>{renderCameras(true);layout()})
setInterval(()=>{
 if(page!=='cameras'||active||document.hidden||customizing)return
 for(const tile of $('wall').querySelectorAll('.tile:not([hidden])')){
  const cam=feeds().find(c=>c.camera===tile.dataset.key)
  const img=tile.querySelector('img')
  // A picture still loading is left alone, or a slow camera would never finish one.
  if(cam&&!playing.has(cam.camera)&&cam.value!=='unavailable'&&!(img.getAttribute('src')&&!img.complete))picture(img,cam,'snapshot',tile.querySelector('.stamp'))
 }
},5000)
const storageKey='homeos.layouts.v2'
let prefs={}
// Keep the existing shared layout key intact when adding personal views.
let profile='', profileReady=false
function identity(name){return db?.profiles?.find(x=>x.name===name)?.key||name}
function addPerson(d,name){
 if(!name||name.length>35||['Family','Everyone',...d.people].some(n=>n.toLowerCase()===name.toLowerCase()))return false
 d.people.push(name)
 ;(d.profiles??=[]).push({name,key:crypto.randomUUID()})
}
function avatar(node,name,picture=db.profiles?.find(x=>x.name===name)?.photo){
 node.style.background=personColor(name)
 node.textContent=name.slice(0,1).toUpperCase()
 if(picture?.startsWith('data:image/jpeg;base64,')){
  const img=new Image();img.alt='';img.src=picture;node.replaceChildren(img)
 }
}
let editingPerson='',pendingPicture='',profileRevision
function editPerson(name){
 editingPerson=name;profileRevision=db.rev
 pendingPicture=db.profiles?.find(x=>x.name===name)?.photo||''
 $('editName').value=name
 $('editName').disabled=$('removePerson').hidden=name==='Family'
 $('profileFile').value=''
 $('personStatus').textContent=''
 avatar($('previewPerson'),name,pendingPicture)
 $('personEditor').showModal()
}
$('cancelPerson').onclick=()=>$('personEditor').close()
$('removePicture').onclick=()=>{
 pendingPicture='';$('profileFile').value=''
 avatar($('previewPerson'),editingPerson,'')
}
$('profileFile').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 const save=$('savePerson')
 save.disabled=true
 try{
  if(!['image/png','image/webp','image/jpeg'].includes(file.type)||file.size>12*1024*1024)throw Error()
  const bitmap=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=160
  const w=Math.min(bitmap.width,bitmap.height)
  canvas.getContext('2d').drawImage(bitmap,(bitmap.width-w)/2,(bitmap.height-w)/2,w,w,0,0,160,160)
  bitmap.close()
  pendingPicture=canvas.toDataURL('image/jpeg',.8)
  avatar($('previewPerson'),editingPerson,pendingPicture)
  $('personStatus').textContent='Square preview ready. Save to update.'
 }catch{$('personStatus').textContent='Choose a JPEG, PNG or WebP under 12 MB.'}
 finally{save.disabled=false}
}
async function updatePerson(remove){
 const old=editingPerson,name=remove?'Family':$('editName').value.trim()
 const error=text=>$('personStatus').textContent=text
 if(profileRevision!==db.rev)return error('The household changed. Close and reopen this editor.')
 if(old==='Family'&&(remove||name!==old))return
 if(!remove&&old!=='Family'&&(!name||['Family','Everyone',...db.people.filter(p=>p!==old)].some(p=>p.toLowerCase()===name.toLowerCase())))return error('Choose a unique name.')
 if(remove&&!confirm('Remove '+old+'? Their events, calendars and chores will move to Family. Shared records will stay.'))return
 const key=identity(old),color=personColor(old)
 const ok=await change(d=>{
  d.people=remove?d.people.filter(x=>x!==old):d.people.map(x=>x===old?name:x)
  d.profiles=(d.profiles||[]).filter(x=>x.name!==old)
  d.profileColors=(d.profileColors||[]).filter(x=>x.name!==old)
  if(!remove){
   d.profiles.push({name,key,photo:pendingPicture})
   d.profileColors.push({name,color})
  }
  for(const item of [...d.events,...(d.chores||[]),...(d.ledger||[])])if(item.person===old)item.person=name
  for(const f of info.feeds)if(f.person===old)(d.feedOwners??={})[f.id]=name
 })
 if(!ok)return error('Could not save. Check the dashboard and reopen this editor.')
 if(remove)try{localStorage.removeItem(storageKey+'.person.'+encodeURIComponent(key))}catch{}
 $('personEditor').close()
 $('profileNote').textContent=remove?'Profile removed. Shared records preserved.':'Profile updated.'
}
$('personForm').onsubmit=e=>{e.preventDefault();updatePerson(false)}
$('removePerson').onclick=()=>updatePerson(true)

let activeKey=""
const layoutKey=()=>profile?storageKey+'.person.'+encodeURIComponent(activeKey):storageKey
const colors=['#b6efdc','#ffc897','#c9bdff','#9bd4ff','#ffb5cf','#ffe289']
function loadProfile(name){
 profile=name;activeKey=identity(name);$('pointsFor').replaceChildren()
 prefs={}
 try{prefs=JSON.parse(localStorage.getItem(layoutKey()))||{}}catch{}
 for(const card of $('board').querySelectorAll('[data-camera]'))card.remove()
 signature=''
 onlyStar=false;onlyMissing=false;limit=36
 $('findDevice').value='';$('category').value=''
 navigation()
}
function personColor(name){
 const v=(db.profileColors||[]).find(x=>x.name===name)?.color
 return colors.includes(v)?v:colors[(db.people.indexOf(name)+1)%colors.length]
}
function profileUI(){
 const people=['Family',...db.people]
 let first=!profileReady
 if(first){
  let last=''
  try{last=localStorage.getItem('homeos.lastProfile')}catch{}
  if(last)loadProfile(db.people.find(n=>identity(n)===last)||'')
  profileReady=true
 }
 if(profile&&!db.people.some(n=>n===profile&&identity(n)===activeKey)){
  loadProfile(db.people.find(n=>identity(n)===activeKey)||'')
  try{localStorage.setItem('homeos.lastProfile',activeKey)}catch{}
  first=true
 }
 const name=profile||'Family'
 document.documentElement.style.setProperty('--accent',personColor(name))
 $('profileName').textContent=name
 avatar($('avatar'),name)
 $('profiles').replaceChildren(...people.map(person=>{
  const b=document.createElement('button')
  b.className='person'
  b.setAttribute('aria-pressed',String(person===name))
  const badge=document.createElement('strong')
  badge.style.background=personColor(person)
  avatar(badge,person)
  b.append(badge,document.createTextNode(person))
  b.onclick=()=>{
   $('profilePanel').close()
   if(person===name)return
   loadProfile(person==='Family'?'':person)
   try{localStorage.setItem('homeos.lastProfile',activeKey)}catch{}
   $('filter').value=profile||'Everyone'
   $('who').value=person
   day=iso(new Date())
   render();route()
  }
  const box=document.createElement('div'),edit=document.createElement('button')
  box.className='profileCard';edit.textContent='Edit';edit.setAttribute('aria-label','Edit '+person)
  edit.onclick=()=>editPerson(person)
  box.append(b,edit);return box
 }))
 $('palette').replaceChildren(...colors.map((color,i)=>{
  const swatch=document.createElement('button')
  swatch.style.background=color
  swatch.setAttribute('aria-label',['Mint','Apricot','Lilac','Sky','Rose','Lemon'][i])
  swatch.textContent=personColor(name)===color?'✓':''
  swatch.onclick=()=>change(d=>{d.profileColors=[...(d.profileColors||[]).filter(c=>c.name!==name),{name,color}]})
  return swatch
 }))
 if(first){$('filter').value=profile||"Everyone";$('who').value=name;tick()}
}
$('switchProfile').onclick=()=>{if(db)$('profilePanel').showModal()}
$('closeProfile').onclick=()=>$('profilePanel').close()
$('newPerson').onsubmit=async e=>{
 e.preventDefault()
 const input=$('personName'),name=input.value.trim()
 if(!name||['Family','Everyone',...db.people].some(n=>n.toLowerCase()===name.toLowerCase())){
  $('profileNote').textContent='Choose a different name.';return
 }
 if(await change(d=>addPerson(d,name))){input.value='';$('profileNote').textContent='Profile added. Select it to switch.'}
}

try{prefs=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
let customizing=false,dragged=null
const groups={smart:'board',family:'familyGrid',cameras:'wall',settings:'preferences',devices:'devices'}
const titles={outlook:'House & weather',agendaCard:'Schedule',supper:'Dinner',basket:'Shopping',watch:'Camera wall',pinned:'Favorites',equipment:'Devices',planner:'Calendar',meals:'Meal plan',shopping:'Groceries',recipes:'Recipes',calendarSettings:'Calendar connections',connection:'Home Assistant'}
function persist(){
 try{localStorage.setItem(layoutKey(),JSON.stringify(prefs))}
 catch{$('msg').textContent='This browser could not save the layout.'}
}
function ensure(id){return prefs[id]??={order:[],hidden:[],wide:[]}}
function keyOf(n){return n.dataset.key||n.id}
function titleOf(n){return n.dataset.label||titles[keyOf(n)]||keyOf(n)}
// Any new tile with a stable key can use this editor. Keep overrides device-local.
let selection
function applyScale(){
 const scale=prefs.displayScale||100
 for(const panel of document.querySelectorAll('[data-view]'))panel.style.zoom=scale/100
 $('displayScale').value=scale
 $('viewSpacing').value=prefs.gap??16
 document.documentElement.style.setProperty('--grid-gap',(prefs.gap??16)+'px')
}
$('displayScale').onchange=()=>{prefs.displayScale=Number($('displayScale').value);persist();applyScale()}
$('viewSpacing').onchange=()=>{prefs.gap=Number($('viewSpacing').value);persist();applyScale()}
function clampSpan(grid){
 if(grid.id==='sceneTools')return
 const tracks=getComputedStyle(grid).gridTemplateColumns
 if(!tracks||tracks==='none')return
 const max=tracks.trim().split(/\s+/).length
 for(const n of grid.querySelectorAll(':scope > [data-span]')){
  const value=n.dataset.span
  n.style.setProperty('grid-column',value==='full'?'1 / -1':'span '+Math.min(max,Number(value)),'important')
 }
}
const gridObserver=new ResizeObserver(entries=>{for(const entry of entries)clampSpan(entry.target)})
function setStyle(n,style){
 for(const property of ['grid-column','height','min-height','overflow','border-radius','padding','background','align-self'])n.style.removeProperty(property)
 delete n.dataset.span
 if(!style)return
 if(style.width!=='auto')n.dataset.span=style.width
 if(style.height){
  n.style.setProperty('min-height','0','important')
  n.style.height=style.height+'px'
  n.style.overflow='auto'
  n.style.alignSelf='start'
 }
 n.style.setProperty('border-radius',style.radius+'px','important')
 n.style.setProperty('padding',style.space+'px','important')
 if(style.tint)n.style.background=style.tint
}
function draftStyle(){
 return {width:$('columns').value,height:$('heightMode').value==='custom'?Number($('cardHeight').value):0,
 radius:Number($('cornerRadius').value),space:Number($('innerSpace').value),tint:$('tint').value}
}
function previewStyle(){
 const style=draftStyle()
 $('cardHeight').disabled=!style.height
 $('heightRead').textContent=style.height?style.height+' px':'Auto'
 $('cornerRead').textContent=style.radius+' px'
 $('spaceRead').textContent=style.space+' px'
 const sample=$('sample')
 sample.style.borderRadius=style.radius+'px';sample.style.padding=style.space+'px'
 sample.style.background=style.tint||'#243041'
 sample.style.width=({'1':'50%','2':'70%','3':'85%'})[style.width]||'100%'
 sample.style.minHeight=style.height?Math.min(190,style.height/3)+'px':'82px'
}
function styleTile(grid,n){
 const state=ensure(grid.id),key=keyOf(n),style=state.styles?.[key]
 selection={state,key}
 $('sampleName').textContent=titleOf(n)
 $('columns').disabled=grid.id==='sceneTools'
 $('columns').value=style?.width||(state.wide.includes(key)?'full':'auto')
 $('heightMode').value=style?.height?'custom':'auto'
 $('cardHeight').value=style?.height||280
 const computed=n.ownerDocument.defaultView.getComputedStyle(n)
 $('cornerRadius').value=style?.radius??(parseFloat(computed.borderRadius)||0)
 $('innerSpace').value=style?.space??(parseFloat(computed.paddingLeft)||0)
 $('tint').value=style?.tint||''
 previewStyle()
 $('styleEditor').showModal()
}
function finishStyle(reset){
 const {state,key}=selection
 state.styles??={}
 state.wide=state.wide.filter(k=>k!==key)
 if(reset)delete state.styles[key]
 else state.styles[key]=draftStyle()
 $('styleEditor').close()
 persist();layout()
}
$('cancelStyle').onclick=()=>$('styleEditor').close()
$('tileDefault').onclick=()=>finishStyle(true)
$('appearance').oninput=previewStyle
$('appearance').onsubmit=e=>{e.preventDefault();finishStyle(false)}

function setupGrid(grid){
 const state=ensure(grid.id)
 const tiles=[...grid.children].filter(n=>keyOf(n))
 const rank=n=>{const i=state.order.indexOf(keyOf(n));return i<0?1e6:i}
 tiles.sort((a,b)=>rank(a)-rank(b))
 tiles.forEach((n,i)=>{
  const key=keyOf(n)
  n.hidden=state.hidden.includes(key)
  n.style.order=i
  n.classList.toggle('wide',state.wide.includes(key))
  setStyle(n,state.styles?.[key])
  n.draggable=customizing
  n.querySelector(':scope > .moves')?.remove()
  if(!customizing||n.hidden)return
  const bar=document.createElement('nav');bar.className='moves'
  const addControl=(label,text,fn)=>{
   const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label+' '+titleOf(n));b.textContent=text;b.onclick=e=>{e.preventDefault();e.stopPropagation();fn()};bar.append(b)
  }
  const visible=tiles.filter(t=>!t.hidden)
  for(const dir of [-1,1])addControl(dir<0?'Earlier':'Later',dir<0?'←':'→',()=>{
   const other=visible[visible.indexOf(n)+dir];if(other)move(grid,n,other)
  })
  addControl('Resize','Style',()=>styleTile(grid,n))
  addControl('Hide','Hide',()=>{state.hidden.push(key);persist();layout()})
  n.prepend(bar)
 })
 clampSpan(grid)
 if(!grid.dataset.listener){
  if(grid.id!=='sceneTools')gridObserver.observe(grid)
  grid.dataset.listener='yes'
  const tile=e=>[...grid.children].find(n=>n.contains(e.target))
  grid.addEventListener('dragstart',e=>{
   if(!customizing)return
   dragged=tile(e);if(!dragged)return
   e.dataTransfer.setData('text/plain',keyOf(dragged));e.dataTransfer.effectAllowed='move'
  })
  grid.addEventListener('dragover',e=>{if(dragged?.parentNode===grid){e.preventDefault();let n=tile(e);for(let c of grid.children)c.classList.toggle('target',c===n)}})
  grid.addEventListener('drop',e=>{if(dragged?.parentNode!==grid)return;e.preventDefault();const n=tile(e);if(n&&n!==dragged)move(grid,dragged,n);clearDrag()})
  grid.addEventListener('dragend',clearDrag)
 }
}
function clearDrag(){dragged?.parentNode?.querySelectorAll('.target').forEach(n=>n.classList.remove('target'));dragged=null;document.querySelectorAll('.target').forEach(n=>n.classList.remove('target'))}
function move(grid,a,b){
 const keys=[...grid.children].filter(keyOf).sort((x,y)=>Number(x.style.order)-Number(y.style.order)).map(keyOf)
 const old=keys.indexOf(keyOf(a)),to=keys.indexOf(keyOf(b));keys.splice(old,1);keys.splice(to,0,keyOf(a))
 const state=ensure(grid.id)
 state.order=[...keys,...state.order.filter(k=>!keys.includes(k))]
 persist();layout()
}
function layout(){
 applyScale()
 const grid=page==='house'?$('frame').contentDocument?.getElementById('sceneTools'):$(groups[page]);$('customize').hidden=!grid
 $('editBar').hidden=!customizing
 $('customize').textContent=customizing?'Done':'Customize'
 document.body.classList.toggle('editing',customizing)
 if(!grid)return
 setupGrid(grid)
 $('hiddenTiles').replaceChildren()
 if(customizing)for(const t of grid.children)if(t.hidden){
  const b=document.createElement('button');b.textContent=(t.dataset.camera?'+ Camera · ':'+ Restore ')+titleOf(t);b.onclick=()=>{
   const state=ensure(grid.id);state.hidden=state.hidden.filter(k=>k!==keyOf(t));if(t.dataset.camera)prefs.added=[...new Set([...(prefs.added||[]),keyOf(t)])];persist();layout()
  };$('hiddenTiles').append(b)
 }
}
$('customize').onclick=()=>{
 stopWall();customizing=!customizing
 if(page==='devices')limit=customizing?Infinity:36
 if(page==='devices'&&info)drawDevices()
 layout()
 if(!customizing&&page==='cameras'){renderCameras(true);layout()}
}
$('done').onclick=()=>$('customize').click()
$('resetLayout').onclick=()=>{if(confirm('Restore the default order, sizes and visibility for this view?')){delete prefs[page==='house'?'sceneTools':groups[page]];if(page==='smart'){prefs.added=[];showBoard()}persist();layout()}}
function starKey(d){return JSON.stringify([d.group,d.name,d.camera||''])}
function toggleStar(d){
 let key=starKey(d),stars=prefs.stars||[]
 prefs.stars=stars.includes(key)?stars.filter(x=>x!==key):[...stars,key]
 persist();drawDevices()
}
function compactDevice(d){
 const b=document.createElement('button');b.className='miniDevice'
 b.innerHTML=icon(d.camera?'cameras':d.group)+'<span>'+esc(d.name)+'</span><b>'+esc(d.value)+'</b>'
 b.onclick=()=>{if(d.camera)openCam(d);else{onlyStar=onlyMissing=false;$('findDevice').value=d.name;$('category').value='';location.hash='devices';drawDevices()}}
 return b
}
function showBoard(){
 if(!info)return
 let today=iso(new Date()),now=new Date()
 const entries=eventsFor(today,profile||'Everyone')
 $('schedule').innerHTML=entries.slice(0,3).map(e=>'<div class=line><b style="color:'+personColor(e.person)+'">'+esc(e.time||'All day')+'</b><span>'+esc(e.name)+'</span></div>').join('')||'<p>No events scheduled for today.</p>'
 $('mealName').textContent=db.meals[today]||'Dinner is open'
 $('mealLink').textContent=db.meals[today]?'View meal plan →':'Plan tonight’s meal →'
 const items=db.items.filter(i=>!i.done)
 $('leftCount').textContent=items.length
 $('buy').textContent=items.slice(0,3).map(x=>x.name).join(' · ')||'Your list is clear.'
 const missing=info.devices.filter(x=>x.value.trim().toLowerCase()==='unavailable').length
 $('statesCount').textContent=info.devices.length
 $('missing').textContent=missing?missing+' unavailable':'None marked unavailable'
 $('pinList').replaceChildren(...(prefs.stars||[]).map(k=>info.devices.find(d=>starKey(d)===k)).filter(Boolean).map(compactDevice))
 if(!$('pinList').children.length)$('pinList').innerHTML='<p>Star a device to keep its latest state here.</p>'
 const cams=feeds()
 for(const n of [...$('board').children])if(n.dataset.camera&&!cams.some(d=>d.camera===n.dataset.camera))n.remove()
 cams.forEach(cam=>{
  let card=$(cam.camera)
  if(!card){
   card=document.createElement('article');card.id=cam.camera;card.dataset.camera=cam.camera;card.dataset.label=cam.name
   card.className='camQuick'
   if(!(prefs.added||[]).includes(cam.camera)&&!ensure('board').hidden.includes(cam.camera))ensure('board').hidden.push(cam.camera)
   $('board').append(card)
  }
  card.replaceChildren(compactDevice(cam))
 })
}
function tick(){
 const now=new Date()
 $('clock').textContent=now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
 $('eyebrow').textContent=now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})
 if(page==='smart')$('heading').textContent=(now.getHours()<12?'Good morning':now.getHours()<18?'Good afternoon':'Good evening')+(profile?', '+profile:'')
}
let limit=36,onlyStar=false,onlyMissing=false
$('onlyStar').onclick=()=>{onlyStar=!onlyStar;drawDevices()}
$('onlyMissing').onclick=()=>{onlyMissing=!onlyMissing;drawDevices()}
$('more').onclick=()=>{limit+=36;drawDevices()}
$('fastAdd').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,v=f.elements.item.value.trim();if(v&&await change(d=>add(d,v)))f.reset()}
$('prefLink').onclick=()=>{day=iso(new Date());render()}
$('mealLink').onclick=()=>{day=iso(new Date());render()}
function openCam(cam){
 stopWall()
 active=cam;$('camTitle').textContent=cam.name;$('viewer').showModal();show('stream')
}
function navigation(){
 const order=[...new Set([...(prefs.navigation||[]),...Object.keys(pages)])].filter(k=>Object.hasOwn(pages,k))
 $('navRows').replaceChildren()
 order.forEach((id,i)=>{
  const a=$('routes').querySelector('a[href="#'+id+'"]')
  $('routes').append(a)
  const row=document.createElement('div');row.className='line'
  row.innerHTML='<span>'+pages[id]+'</span>'
  for(const direction of [-1,1]){
   const b=document.createElement('button')
   b.textContent=direction===-1?'↑':'↓'
   b.disabled=!order[i+direction]
   b.setAttribute('aria-label',(direction===-1?'Earlier ':'Later ')+pages[id])
   b.onclick=()=>{order.splice(i,1);order.splice(i+direction,0,id);prefs.navigation=order;persist();navigation()}
   row.append(b)
  }
  $('navRows').append(row)
 })
}
$('navDefault').onclick=()=>{delete prefs.navigation;persist();navigation()}
navigation()
setInterval(tick,15000)

$('frame').addEventListener('load',()=>{if(page==='house')layout()});window.addEventListener('hashchange',route);route()