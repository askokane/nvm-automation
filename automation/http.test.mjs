import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {readFileSync,unlinkSync} from 'node:fs'
import {queue} from './queue.mjs'

const workflow=JSON.parse(readFileSync(new URL('./nvm.json',import.meta.url)))
test('authenticated HTTP workflow, correction, restart and three destinations',{timeout:20000},async t=>{
  const key=randomUUID(),client=randomUUID()
  let child,base
  async function stop(){
    if(child && child.exitCode===null && !child.signalCode){
      const stopped=once(child,'exit')
      child.kill()
      await stopped
    }
  }
  t.after(async()=>{
    await stop()
    for(const suffix of ['','.lock','.lock-journal']){
      try{unlinkSync(new URL('./'+client+'-dry.sqlite'+suffix,import.meta.url))}
      catch(e){if(e.code!=='ENOENT')throw e}
    }
  })
  async function start(){
    child=spawn(process.execPath,[import.meta.dirname+'/server.mjs'],{
      cwd:import.meta.dirname+'/..',windowsHide:true,
      env:{...process.env,MODE:'dry',PORT:'0',CLIENT_ID:client,WORKER_KEY:key,BRAND_FILE:'brand.example.json'}})
    child.stderr.pipe(process.stderr)
    const [msg]=await once(child.stdout,'data')
    base='http://127.0.0.1:'+Number(String(msg).trim().split(' ').at(-1))
  }
  async function post(path,data={},expected=200,token=key){
    const node=workflow.nodes.find(n=>n.parameters.url?.endsWith(path))
    if(path!=='/resume')assert.equal(node?.parameters.method,'POST')
    const res=await fetch(base+path,{method:'POST',headers:{authorization:'Bearer '+token,
      'content-type':'application/json'},body:JSON.stringify(data)})
    assert.equal(res.status,expected)
    return res.json()
  }
  await start()
  await post('/tick',{},401,'wrong')
  await post('/submit',{fileId:'bad'},400)
  const input={fileId:'example123',platforms:['youtube','tiktok','instagram'],title:'Launch'}
  const {id}=await post('/submit',{...input,platforms:[]})
  assert.equal((await post('/tick')).status,'paused')
  await post('/resume',{id,input})
  for(let i=0;i<5;i++)await post('/tick')
  await stop()
  await start()
  assert.equal((await post('/submit',input)).id,id)
  assert.equal((await post('/status',{id})).stage,'generate:youtube')
  for(let i=0;i<20;i++)if((await post('/tick')).status==='idle')break
  const job=await post('/status',{id})
  assert.equal(job.status,'done',job.error)
  for(const p of input.platforms){
    assert.equal(job.posts[p].status,'simulated')
    assert.ok(job.captions[p].includes(p))
  }
  assert.equal((await post('/tick')).status,'idle')
})

test('pending platforms rotate and eventually pause',async()=>{
  const q=queue(':memory:',async step=>step==='validate'?{steps:['validate','status:a','status:b']}:{pending:true})
  q.add({fileId:'polling'})
  await q.tick(1)
  assert.equal((await q.tick(2)).steps[0],'status:b')
  let j
  for(let i=1;i<=118;i++)j=await q.tick(i*60000+2)
  assert.equal(j.status,'paused')
  q.close()
})

