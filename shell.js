const paths={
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
const pages={smart:'Smart home',family:'Household',cameras:'Cameras',house:'3D house',settings:'Settings'}
$('routes').innerHTML=Object.entries(pages).map(([id,title])=>'<a aria-label="'+title+'" href="#'+id+'">'+icon(id)+'<span>'+title+'</span></a>').join('')
document.querySelectorAll('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon))
let page='',signature='',active=null
function route(){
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
 window.scrollTo(0,0)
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
 $('devices').innerHTML=list.map(x=>'<div class=entity>'+icon(x.camera?'cameras':x.group)+'<div>'+esc(x.name)+'<p>'+esc(x.value)+'</p></div></div>').join('')||'<p>No matching entities.</p>'
 renderCameras()
}
function feeds(){return info?.devices.filter(x=>x.camera)||[]}
function picture(img,cam,mode,caption){
 img.onload=()=>caption.textContent=mode==='stream'?'Live view':'Snapshot · '+new Date().toLocaleTimeString()
 img.onerror=()=>caption.textContent=mode==='stream'?'Stream unavailable. Try Snapshot.':'No picture available'
 img.src='/camera/'+mode+'/'+cam.camera
}
function show(mode){
 $('videoStatus').textContent='Connecting…'
 picture($('big'),active,mode,$('videoStatus'))
}
function stopVideo(){active=null;$('big').onerror=null;$('big').removeAttribute('src')}
$('viewer').onclose=stopVideo
$('closeView').onclick=()=>$('viewer').close()
$('still').onclick=()=>show('snapshot')
$('live').onclick=()=>show('stream')
function renderCameras(force=false){
 const cams=feeds(),key=JSON.stringify(cams)
 if(page!=='cameras'||document.hidden){signature='';$('wall').replaceChildren();$('viewer').close();return}
 if(!info)return
 if(active&&!cams.some(c=>c.camera===active.camera))$('viewer').close()
 if(!force&&signature===key)return
 signature=key
 $('reload').hidden=!cams.length
 $('camNote').textContent=cams.length?'Snapshots every 15 seconds · Select a camera to watch':'Home Assistant · Camera sources'
 $('wall').replaceChildren()
 if(!cams.length){
 $('wall').innerHTML='<article class=empty>'+icon('cameras')+'<h2>No camera feeds yet</h2><p>Finish UniFi Protect setup in Home Assistant. Enabled camera entities will appear here automatically.</p><a class=pill href="#settings">Connection settings →</a></article>'
 return
 }
 for(const cam of cams){
 const b=document.createElement('button'),img=new Image(),name=document.createElement('span'),stamp=document.createElement('span')
 b.className='tile';img.alt=cam.name;name.textContent=cam.name;stamp.className='stamp'
 b.append(img,name,stamp);$('wall').append(b)
 if(cam.value==='unavailable'){stamp.textContent='Unavailable';b.disabled=true;continue}
 stamp.textContent='Loading snapshot…';picture(img,cam,'snapshot',stamp)
 b.onclick=()=>{active=cam;$('camTitle').textContent=cam.name;$('viewer').showModal();show('snapshot')}
 }
}
$('reload').onclick=()=>renderCameras(true)
document.addEventListener('visibilitychange',()=>renderCameras(true))
setInterval(()=>{if(page==='cameras'&&!active&&!document.hidden)renderCameras(true)},15000)
window.addEventListener('hashchange',route);route()
