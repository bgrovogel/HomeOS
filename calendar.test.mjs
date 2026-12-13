import {tmpdir} from 'node:os'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const dir=mkdtempSync(resolve(tmpdir(),'homeos-calendar-')),url='http://127.0.0.1:4199'
const proc=spawn(process.execPath,[resolve('server.mjs')],{env:{...process.env,HOMEOS_PORT:'4199',HOMEOS_DATA:dir}})
await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('Test server failed to start')})])
const b=await chromium.launch({channel:'chrome'}).catch(error=>{proc.kill();throw error})
try{
const p=await b.newPage()
const errors=[]
p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message))
await p.goto(url+'/?launch='+readFileSync(resolve(dir,'launch-token'),'utf8'))
await p.waitForSelector('#week button',{state:'attached'})
await p.click('#routes a[href="#family"]')
async function date(key){await p.fill('#date',key);await p.locator('#date').dispatchEvent('change')}
assert(await p.evaluate(()=>repeatsOn({day:'2027-01-01',repeat:'weekdays'},'2027-01-04')))
assert(!await p.evaluate(()=>repeatsOn({day:'2027-01-01',repeat:'weekdays'},'2027-01-03')))
assert(await p.evaluate(()=>repeatsOn({day:'2027-03-07',repeat:'weekly'},'2027-03-14')))
await date('2027-01-31')
await p.click('[data-period=month]')
await p.click('#newEvent')
await p.fill('#appName','Lesson')
await p.fill('#appStart','17:00')
await p.fill('#appEnd','18:00')
await p.fill('#appWhere','Library')
await p.selectOption('#frequency','monthly')
await p.fill('#until','2027-05-31')
async function save(){await p.click('#appointmentForm button.primary');await p.waitForSelector('#appointment',{state:'hidden'})}
await save()
await p.click('#calNext')
assert.equal(await p.inputValue('#date'),'2027-02-28')
assert(!(await p.textContent('#agenda')).includes('Lesson'))
await date('2027-03-31')
assert((await p.textContent('#agenda')).includes('Lesson'))
await p.click('#agenda button')
assert.equal(await p.inputValue('#scope'),'one')
await p.fill('#appName','Moved lesson')
await p.fill('#appDate','2027-04-01')
await save()
await date('2027-03-31')
assert(!(await p.textContent('#agenda')).includes('Lesson'))
await date('2027-05-31')
assert((await p.textContent('#agenda')).includes('Lesson'))
await p.click('#agenda button')
await p.selectOption('#scope','series')
await p.fill('#appName','Music')
await save()
await date('2027-04-01')
assert((await p.textContent('#agenda')).includes('Moved lesson'))
await date('2027-07-31')
assert(!(await p.textContent('#agenda')).includes('Music'))
await date('2027-05-31')
await p.click('#agenda button')
p.once('dialog',d=>d.accept())
await p.click('#deleteEvent');await p.waitForSelector('#appointment',{state:'hidden'})
assert(!(await p.textContent('#agenda')).includes('Music'))
await p.setViewportSize({width:390,height:820})
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390)
await p.click('[data-period=day]')
assert(await p.isHidden('#week'))
await p.reload()
await p.waitForFunction(()=>!!db)
assert.equal(await p.locator('[data-period=day]').getAttribute('aria-pressed'),'true')
console.log('Month end, edits, exceptions, end date, removal, mobile and persistence passed')

assert.deepEqual(errors,[])
}finally{await b.close();proc.kill()}





