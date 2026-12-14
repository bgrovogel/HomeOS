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
await p.click('#editor summary')
await p.fill('#recipe [name=name]','Rice')
await p.fill('#recipe [name=ingredients]','2 cups rice\n½ cup beans\n1 1/2 cups stock\nsalt')
await p.fill('#recipe [name=method]','Simmer')
await p.setInputFiles('#dishPhoto',{name:'rice.png',mimeType:'image/png',buffer:await p.screenshot()})
await p.waitForSelector('#dishPreview')
await p.click('#recipe .primary')
await p.click('#book summary')
await p.click('#book [data-act=star]')
await p.getByText('★ Unfavorite').waitFor()
await p.click('#starsOnly')
await p.click('#upcoming button:first-child')
await p.click('#suggestDish')
await p.fill('#portions','6')
assert.match(await p.textContent('#dishAmounts'),/0.75 cup beans/)
await p.check('#shopNow')
await p.click('#planForm .primary')
await p.waitForSelector('#mealPlanner',{state:'hidden'})
await p.reload()
await p.waitForSelector('#book img',{state:'attached'})
assert.deepEqual(await p.evaluate(()=>db.items.map(x=>x.name)),['3 cups rice','0.75 cup beans','2.25 cups stock','salt'])
await p.click('#weekShop')
assert.equal(await p.locator('#shoppingChecks input:disabled').count(),4)
await p.click('#closeReview')
await p.click('#book summary')
await p.click('#book [data-act=edit]')
assert.equal(await p.inputValue('#recipe [name=serves]'),'4')
await p.click('#noPhoto')
await p.click('#recipe .primary')
await p.waitForSelector('#book img',{state:'detached'})
console.log('Meal planning, photos, favorites, scaling and groceries passed')
assert.deepEqual(errors,[])
}finally{await b.close();proc.kill()}
