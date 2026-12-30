import test from 'node:test'
import assert from 'node:assert/strict'
import {queue} from './queue.mjs'
import {stages} from './stages.mjs'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
const input={fileId:'drive123',caption:'hello',title:'Launch',platforms:['instagram','youtube','tiktok']}
const dry=stages({MODE:'dry'},'')
test('Drive token renews before expiry and stays out of checkpoints',async()=>{
 let refresh=0
 const execute=stages({MODE:'live',GOOGLE_REFRESH_TOKEN:'refresh',GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret',DRIVE_FOLDER:'folder'},'.',async(url,opts)=>{
   if(url.includes('oauth2.googleapis.com')){
     assert.equal(opts.body.get('grant_type'),'refresh_token')
     return Response.json({access_token:'token'+ ++refresh,expires_in:refresh===1?30:3600})
   }
   assert.equal(opts.headers.Authorization,'Bearer token'+refresh)
   return Response.json({parents:['different']})
 })
 for(let i=0;i<3;i++)await assert.rejects(execute('download',{input:{fileId:'drive123'}}),/Outside allowed folder/)
 assert.equal(refresh,2)
})
test('mock Drive to Zernio with real file checkpoint',async t=>{
 const dir=mkdtempSync(tmpdir()+'/nvm-')
 t.after(()=>rmSync(dir,{recursive:true}))
 const bytes=Buffer.from([255,216,255,217])
 const call=async(url,opts)=>{
   if(url.includes('?fields'))return Response.json({parents:['folder'],size:4,mimeType:'image/jpeg'})
   if(url.includes('?alt'))return new Response(bytes)
   if(url.endsWith('/presign'))return Response.json({uploadUrl:'https://mock/upload',publicUrl:'https://mock/media'})
   if(opts.method==='PUT'){assert.deepEqual(opts.body,bytes);return new Response()}
   if(opts.method==='HEAD')return new Response(null,{headers:{'content-type':'image/jpeg'}})
   if(url.endsWith('/posts')){
     assert.match(opts.headers['Idempotency-Key'],/^[a-f0-9-]{36}$/)
     const body=JSON.parse(opts.body)
     assert.equal(body.mediaItems[0].url,'https://mock/media')
     assert.equal(body.platforms[0].accountId,'acct')
     return Response.json({post:{_id:'post1'}})
   }
   assert.ok(url.endsWith('/posts/post1'))
   return Response.json({post:{status:'published'}})
 }
 const q=queue(':memory:',stages({MODE:'live',DRIVE_FOLDER:'folder',DRIVE_TOKEN:'mock',ZERNIO_KEY:'mock',INSTAGRAM_ID:'acct',BLOCKED_TERMS:'[]'},dir,call))
 const j=q.add({...input,platforms:['instagram']})
 for(let i=0;i<8;i++)await q.tick()
 assert.equal(q.read(j.id).posts.instagram.status,'published')
 q.close()
})
test('restart and deduplication',async t=>{
 const dir=mkdtempSync(tmpdir()+'/nvm-')
 let q=queue(dir+'/test.db',dry)
 assert.throws(()=>queue(dir+'/test.db',dry),/already in use/)
 t.after(()=>{q.close();rmSync(dir,{recursive:true})})
 const j=q.add(input)
 await q.tick()
 q.close()
 q=queue(dir+'/test.db',dry)
 assert.equal(q.add(input).id,j.id)
 assert.equal(q.read(j.id).steps[0],'download')
 for(let i=0;i<12;i++) await q.tick()
 assert.equal(q.read(j.id).status,'done')
 assert.equal(Object.keys(q.read(j.id).posts).length,3)
})
test('retry delay and uncertain publication',async()=>{
 const q=queue(':memory:',async(s,j)=>{
 if(s==='download'&&!j.attempts || s==='publish:youtube') throw Object.assign(Error('timeout'),{retry:true})
 return dry(s,j)
 })
 const j=q.add(input)
 await q.tick(1); await q.tick(2)
 assert.equal((await q.tick(3)).status,'idle')
 for(let i=0;i<8;i++)await q.tick(40000)
 assert.equal(q.read(j.id).status,'uncertain')
 assert.ok(q.read(j.id).posts.instagram)
 assert.throws(()=>q.resume(j.id))
 q.close()
})
test('blocked caption can be corrected',async()=>{
 const q=queue(':memory:',stages({MODE:'dry',BLOCKED_TERMS:'["bad"]'},''))
 const j=q.add({...input,caption:'BAD'})
 for(let i=0;i<5;i++)await q.tick()
 assert.equal(q.read(j.id).status,'paused')
 q.resume(j.id,input)
 for(let i=0;i<13;i++)await q.tick()
 assert.equal(q.read(j.id).status,'done')
 q.close()
})
test('workflow links and authentication',()=>{
 const {nodes,connections}=JSON.parse(readFileSync('nvm.json'))
 for(const n of nodes) {
 assert.ok(n.parameters.authentication || n.type.endsWith('scheduleTrigger'))
 if(connections[n.name])assert.ok(nodes.some(x=>x.name===connections[n.name].main[0][0].node))
 }
})

