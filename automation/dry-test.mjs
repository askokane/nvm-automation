import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {resolve} from 'node:path'
import {homedir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
process.chdir(import.meta.dirname)
if(process.env.MODE!=='dry')throw Error('Only available in dry mode')
const db=new DatabaseSync(resolve(process.env.N8N_USER_FOLDER||homedir(),'.n8n/database.sqlite'),{readOnly:true})
const rows=db.prepare('SELECT node,webhookPath FROM webhook_entity JOIN workflow_entity ON workflowId=workflow_entity.id WHERE workflow_entity.name=? AND active=1').all('NVM Drive publishing')
db.close()
if(rows.length!==2)throw Error('Publish NVM Drive publishing in n8n first. Expected two registered webhooks.')
const {caller}=JSON.parse(readFileSync('.env.connect'))
async function post(node,data){
  const path=rows.find(r=>r.node===node).webhookPath.split('/').map(encodeURIComponent).join('/')
  const r=await fetch('http://127.0.0.1:'+(process.env.N8N_PORT||5678)+'/webhook/'+path,{
    method:'POST',headers:{'X-NVM-Key':caller,'Content-Type':'application/json'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error(node+' returned HTTP '+r.status)
  return r.json()
}
// Synthetic ID cannot point at a real Drive file for this demo.
let job=process.argv[2]?await post('Check job',{id:process.argv[2]}):
  await post('Receive post',{fileId:'demo-'+randomUUID(),mime:'image/jpeg',caption:'Dry test',platforms:['instagram']})
console.log('Job',job.id)
for(let i=0;i<36;i++){
  if(job.mode!=='dry'||!job.id||job.error)throw Error(job.error||'Unexpected response')
  if(job.status==='done'&&job.posts.instagram.status==='simulated'){
    console.log('Passed. Instagram post simulated.')
    process.exit(0)
  }
  console.log(job.stage)
  await wait(5000)
  job=await post('Check job',{id:job.id})
}
throw Error('Timed out waiting for the n8n schedule')

