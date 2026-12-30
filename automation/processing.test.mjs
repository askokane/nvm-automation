import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {queue} from './queue.mjs'
import {stages} from './stages.mjs'
import {alertFailure} from './processing.mjs'

test('conversion and AI checkpoints survive a caption retry',async t=>{
 const dir=mkdtempSync(tmpdir()+'/nvm-')
 t.after(()=>rmSync(dir,{recursive:true}))
 const env={MODE:'live',INSTAGRAM_ID:'ig',TIKTOK_ID:'tt',DRIVE_FOLDER:'folder',DRIVE_TOKEN:'test',
   OPENAI_API_KEY:'test',BRAND_FILE:'brand.example.json'}
 let transcripts=0,calls=0
 const run=async(bin,args)=>writeFileSync(args.at(-1),'fixture')
 const call=async(url,opts)=>{
   if(url.includes('?fields'))return Response.json({parents:['folder'],size:8,mimeType:'video/mp4'})
   if(url.includes('?alt'))return new Response('0000ftyp')
   if(url.endsWith('/transcriptions')){
     transcripts++
     assert.equal(opts.body.get('file').name,'audio.mp3')
     return Response.json({text:'studio tour'})
   }
   assert.ok(url.endsWith('/responses'))
   assert.ok(opts.body.includes('studio tour'))
   if(++calls===2)throw Object.assign(Error('busy'),{retry:true})
   const text=opts.body.includes('instagram')?'Visual tour':'Quick tour'
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
 }
 const q=queue(':memory:',stages(env,dir,call,run))
 const {id}=q.add({fileId:'video1',platforms:['instagram','tiktok']})
 for(let i=0;i<10;i++)await q.tick(100000*i)
 const j=q.read(id)
 assert.equal(j.steps[0],'upload',j.error)
 assert.equal(transcripts,1)
 assert.equal(calls,3)
 assert.deepEqual(j.captions,{instagram:'Visual tour',tiktok:'Quick tour'})
 q.close()
})
test('dry silent video skips speech and sends no requests',async()=>{
 const q=queue(':memory:',stages({MODE:'dry'},'.',()=>assert.fail()))
 const {id}=q.add({fileId:'silent',silent:true,platforms:['instagram']})
 for(let i=0;i<10;i++)await q.tick()
 assert.equal(q.read(id).status,'done')
 assert.equal(q.read(id).transcript,null)
 q.close()
})
test('Telegram limits alerts to job metadata and live failures',async()=>{
 const env={MODE:'live',TELEGRAM_TOKEN:'test',TELEGRAM_CHAT_ID:'123'}
 let sent=0
 const send=async(url,opts)=>{sent++;assert.ok(!opts.body.includes('private'));return {ok:true}}
 const j={status:'uncertain',id:'job',steps:['publish:instagram'],error:'private'}
 await alertFailure(env,j,send)
 await alertFailure({...env,MODE:'dry'},j,send)
 await alertFailure(env,{...j,status:'ready'},send)
 assert.equal(sent,1)
})

