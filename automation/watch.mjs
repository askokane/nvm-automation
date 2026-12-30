import {preview} from './preview.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {resolve} from 'node:path'
process.chdir(import.meta.dirname)
if(process.env.MODE!=='dry')throw Error('Drive previews require MODE=dry')
const drafts=process.argv.includes('--drafts')
const root=resolve(drafts?'drafts':'previews')
const watcher=await preview(process.env,root,undefined,{drafts})
console.log(drafts?'Real Zernio uploads. Instagram drafts only. No public publishing. Results:':'Drive preview only. No social posts, AI or uploads. Results:',root)
let next=0
async function refresh(){
  try{await watcher.render()}catch(e){console.error('Preview page update failed:',e.message)}
}
await refresh()
try{
  while(true){
    if(Date.now()>=next){
      try{console.log(new Date().toLocaleTimeString(),'Supported Drive files:',await watcher.scan())}
      catch(e){console.error('Scan failed:',e.message,'Retrying in 30 seconds.')}
      next=Date.now()+30000
      await refresh()
    }
    const job=await watcher.tick()
    if(job.status==='idle'){await wait(1500);continue}
    await refresh()
    console.log(JSON.stringify(job.input.name),job.status,job.error||job.report?.status||job.steps[0],job.id)
  }
}finally{watcher.close()}

