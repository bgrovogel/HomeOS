// Only send category, display name and state to the dashboard.
const groups={
  media_player:'Media',remote:'Media',camera:'Cameras',device_tracker:'Network',
  vacuum:'Cleaning',light:'Lights',switch:'Switches',lock:'Locks',cover:'Covers',
  climate:'Climate',weather:'Weather',fan:'Climate',humidifier:'Climate',
  binary_sensor:'Sensors',sensor:'Sensors',number:'Settings',select:'Settings'
}
export function summarize(states){
 return states.flatMap(({entity_id:id,state,attributes:a})=>{
  const type=id.split('.')[0]
  let group=groups[type]
  if(!group)return []
  if(/^(sensor|binary_sensor)\.(sun_|backup_)/.test(id))group='System'
  if(/brother|mfc_l2820/i.test(id))group='Printer'
  let value=state
  if(type==='weather'&&a.temperature!=null)value+=' · '+a.temperature+(a.temperature_unit||'')
  else if(a.unit_of_measurement)value+=' '+a.unit_of_measurement
  return [{...(type==='camera'?{camera:id,native:!!(a.supported_features&2)}:{}),name:a.friendly_name||id,value,group}]
 }).sort((x,y)=>x.group.localeCompare(y.group)||x.name.localeCompare(y.name))
}
