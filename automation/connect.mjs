import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {resolve,delimiter} from 'node:path'
import {homedir} from 'node:os'
import {execFileSync} from 'node:child_process'
process.chdir(import.meta.dirname)
const dbPath=resolve(process.env.N8N_USER_FOLDER||homedir(),'.n8n/database.sqlite')
const db=new DatabaseSync(dbPath,{readOnly:true})
function lookup(sql,arg){return db.prepare(sql).get(arg)}
const workflow=JSON.parse(readFileSync('nvm.json'))
const find=()=>lookup('select id,active from workflow_entity where name=?',workflow.name)
if(find())throw Error('NVM workflow already exists. No changes made.')
if(process.env.MODE!=='dry'||!process.env.WORKER_KEY||process.env.PORT!=='8787')throw Error('Expected dry worker on port 8787')
const response=await fetch('http://127.0.0.1:8787/status',{method:'POST',headers:{authorization:'Bearer '+process.env.WORKER_KEY},body:'{"id":"connection-check"}'})
if(response.status!==404)throw Error('Worker authentication check failed')
const id=()=>randomBytes(8).toString('hex')
if(!existsSync('.env.connect'))writeFileSync('.env.connect',JSON.stringify({caller:randomBytes(32).toString('hex'),ids:[id(),id()]}),{flag:'wx'})
const {caller,ids}=JSON.parse(readFileSync('.env.connect'))
const creds=['NVM Webhook','NVM Worker'].map((name,i)=>({id:ids[i],name,type:'httpHeaderAuth',
  data:i?{name:'Authorization',value:'Bearer '+process.env.WORKER_KEY}:{name:'X-NVM-Key',value:caller}}))
for(const node of workflow.nodes){
  if(!node.parameters.authentication)continue
  const {id,name}=creds[node.type.endsWith('webhook')?0:1]
  node.credentials={httpHeaderAuth:{id,name}}
}
const root=resolve('../tools/node24')
function run(command,data){
  const file=resolve('.env.'+id()+'.json')
  writeFileSync(file,JSON.stringify(data),{flag:'wx'})
  try{
    execFileSync(resolve(root,'node.exe'),[resolve('../tools/n8n/node_modules/n8n/bin/n8n'),command,'--input='+file],
      {stdio:'inherit',env:{...process.env,PATH:root+delimiter+process.env.PATH,N8N_DIAGNOSTICS_ENABLED:'false',N8N_VERSION_NOTIFICATIONS_ENABLED:'false'}})
  }finally{unlinkSync(file)}
}
const missing=creds.filter(c=>!lookup('select id from credentials_entity where id=?',c.id))
if(missing.length)run('import:credentials',missing)
run('import:workflow',workflow)
const result=find()
if(!result||result.active)throw Error('Check imported workflow in n8n')
console.log('Imported inactive workflow: http://localhost:5678/workflow/'+result.id)

