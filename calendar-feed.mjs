import ICAL from 'ical.js'
const date=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
export function parseCalendar(text,now=new Date()){
 const cal=new ICAL.Component(ICAL.parse(text))
 for(const tz of cal.getAllSubcomponents('vtimezone'))ICAL.TimezoneService.register(tz)
 const out=[],end=new Date(+now+92*86400000),start=new Date(+now-86400000*7)
 const parts=cal.getAllSubcomponents('vevent')
 for(const part of parts){
  if(part.hasProperty('recurrence-id'))continue
  let ev=new ICAL.Event(part,{exceptions:parts.filter(p=>p.hasProperty('recurrence-id')&&p.getFirstPropertyValue('uid')===part.getFirstPropertyValue('uid'))})
  let it=ev.iterator()
  for(let n=0;n<50000;n++){
   const at=it.next()
   if(!at)break
   const info=ev.getOccurrenceDetails(at),time=info.startDate,dt=time.toJSDate()
   if(at.toJSDate()>end)break
   if(dt>end)continue
   if(dt>=start&&info.item.component.getFirstPropertyValue('status')!=='CANCELLED'){
    out.push({day:date(dt),time:time.isDate?'':dt.toTimeString().slice(0,5),name:info.item.summary||'Busy',remote:true})
   }
   if(!ev.isRecurring())break
  }
 }
 return out
}
