import {alertFailure} from './processing.mjs'
import {validateConfig} from './config.mjs'
import { createServer } from 'node:http'
import {queue} from './queue.mjs'
import {stages} from './stages.mjs'
process.chdir(import.meta.dirname)
const {MODE,WORKER_KEY}=process.env
const issues=await validateConfig(process.env)
if(issues.length){console.error(issues.join('\n'));process.exit(1)}
const client=process.env.CLIENT_ID
const execute=stages(process.env,client?'media/'+client:'media')
const q=queue((client?client+'-':'')+MODE+'.sqlite',execute)
createServer(async(req,res)=>{
  function send(code,data){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
  if(req.headers.authorization!=='Bearer '+WORKER_KEY) return send(401,{error:'Unauthorized'})
  try {
    if(req.method!=='POST') return send(405,{})
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){body+=chunk;if(body.length>32768)return send(413,{})}
    const data=JSON.parse(body||'{}')
    let j
    if(req.url==='/submit') j=q.add(data)
    else if(req.url==='/tick') {
      j=await q.tick()
      await alertFailure(process.env,j).catch(()=>console.error('Telegram failed for job',j.id))
    }
    else if(req.url==='/resume') j=q.resume(data.id,data.input)
    else if(req.url==='/status') j=q.read(data.id)
    if(!j) return send(404,{})
    const {id,status,error,steps,posts,attempts,captions}=j
    send(200,{mode:MODE,id,status,error,stage:steps?.[0],posts,attempts,captions})
  } catch(e){send(400,{error:e.message})}
}).listen(Number(process.env.PORT||8787),'127.0.0.1',function(){
  console.log('NVM worker',MODE,client||'default',this.address().port)
})

