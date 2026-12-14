import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'

const source=readFileSync('calendar-feed.mjs','utf8')
const mutations=[
 ['dt>=start','dt>start'],
 ['dt>end','dt>=end'],
 ["!=='CANCELLED'","==='CANCELLED'"],
 ["||'Busy'","||''"],
 ['remote:true','remote:false'],
 ['if(dt>end)continue','if(dt>end)break'],
 ["time.isDate?'':","false?'':"],
 ['n<50000','n<1']
]
const dir=mkdtempSync('.mutants-')
const modulePath=join(dir,'calendar-feed.mjs'),spec=join(dir,'calendar-feed.test.mjs')
function run(code){
 writeFileSync(modulePath,code)
 const result=spawnSync(process.execPath,['--test','--test-reporter=tap',spec],{encoding:'utf8',timeout:10000})
 if(result.error)throw result.error
 if(result.status===0)return true
 if(!result.stdout.includes('ERR_ASSERTION'))throw Error(result.stdout+result.stderr)
 return false
}
try{
 copyFileSync('calendar-feed.test.mjs',spec)
 if(!run(source))throw Error('Baseline failed')
 for(const [from,to] of mutations){
  if(source.split(from).length!==2)throw Error('Update mutation target '+from)
  if(run(source.replace(from,to)))throw Error('Survived: '+from+' -> '+to)
 }
 console.log('Detected all '+mutations.length+' targeted calendar mutations')
}finally{
 for(const file of [modulePath,spec])unlinkSync(file)
 rmdirSync(dir)
}
