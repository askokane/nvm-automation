import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,existsSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {preview,submission,eligible} from './preview.mjs'
import {createHash} from 'node:crypto'
test('Drive description accepts wrapped or flattened caption',()=>{
  for(const separator of ['\r\n',' ','\u2028','<br>']){
    const input=submission({name:'Wheres-Pip.mp4',description:'NVM: instagram, tiktok, youtube'+separator+'Testing our automated content publishing pipeline! #NVM'})
    assert.deepEqual(input.platforms,['instagram','tiktok','youtube'])
    assert.equal(input.caption,'Testing our automated content publishing pipeline! #NVM')
  }
})

const ff=process.env.FFMPEG_PATH||resolve('../tools/ffmpeg/bin/ffmpeg.exe')
test('draft watcher ignores the prior draft, bare files and multi-platform requests',()=>{
  const file={id:'abcdef',sha256Checksum:'1cf80d78987742313a4fe0a0b655e5dd165babe725c49899a508e009af062297',description:'NVM: instagram\nTest'}
  assert.equal(eligible(file),false)
  file.sha256Checksum='a'.repeat(64)
  assert.equal(eligible(file),true)
  for(const description of ['','NVM: instagram, tiktok\nTest','NVM: instagram\n ','NVM: youtube\nTest'])
    assert.equal(eligible({...file,description}),false)
})
test('automatic Instagram drafts convert real media, verify and deduplicate after restart',{skip:!existsSync(ff)},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'nvm-draft-'))
  let w
  t.after(()=>{w?.close();rmSync(dir,{recursive:true,force:true})})
  const env={MODE:'dry',ZERNIO_KEY:'test',INSTAGRAM_ID:'acct',DRIVE_FOLDER:'folder',DRIVE_TOKEN:'local',FFMPEG_PATH:ff,BRAND_FILE:'brand.example.json'}
  const src=join(dir,'sample.mp4')
  execFileSync(ff,['-v','error','-f','lavfi','-i','testsrc2=size=160x120:duration=1','-c:v','libx264',src])
  const bytes=readFileSync(src)
  const file={id:'video1',version:'1',name:'Sample.mp4',mimeType:'video/mp4',description:'NVM: instagram\nSample caption',
    sha256Checksum:createHash('sha256').update(bytes).digest('hex'),parents:['folder'],size:bytes.length}
  const drive=async url=>url.includes('alt=media')?new Response(bytes):Response.json(url.includes('files?')?{files:[file]}:file)
  let posts=0,uploads=0,body
  const remote=async(url,o)=>{
    const p=new URL(url).pathname
    if(p.endsWith('/accounts'))return Response.json({accounts:[{_id:'acct',platform:'instagram',isActive:true}]})
    if(p.endsWith('/presign'))return Response.json({uploadUrl:'https://example.invalid/upload',publicUrl:'https://example.invalid/clip'})
    if(p==='/upload'){uploads++;return new Response()}
    if(p.endsWith('/posts')){
      posts++
      body=JSON.parse(o.body)
      assert.equal(body.content,'Sample caption')
      assert.equal(body.isDraft,true)
      assert.equal(body.publishNow,false)
      assert.equal(body.scheduledFor,undefined)
      assert.deepEqual(body.platforms,[{platform:'instagram',accountId:'acct'}])
      return Response.json({post:{_id:'draft1'}})
    }
    assert.ok(p.endsWith('/posts/draft1'))
    return Response.json({post:{...body,status:'draft',_id:'draft1'}})
  }
  const start=()=>preview(env,dir,drive,{drafts:true,remote})
  async function finish(){
    for(let n=0;n<15;n++){
      const j=await w.tick()
      if(j.status!=='ready')return j
    }
    assert.fail('did not finish')
  }
  w=await start()
  await w.scan()
  assert.equal((await finish()).report.status,'Instagram draft verified')
  w.close()
  w=await start()
  await w.scan()
  assert.equal((await finish()).status,'idle')
  file.description='NVM: instagram\nDifferent caption'
  await w.scan()
  assert.equal((await finish()).existing,true)
  file.description='NVM: instagram\nRemoved before upload'
  await w.scan()
  file.parents=[]
  assert.equal((await finish()).status,'paused')
  assert.equal(posts,1)
  assert.equal(uploads,1)
})
test('real MP4 conversion and PNG previews with paginated Drive, restart and edits',{skip:!existsSync(ff)},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'nvm-test-'))
  const env={DRIVE_FOLDER:'folder',DRIVE_TOKEN:'local',FFMPEG_PATH:ff,BRAND_FILE:'brand.example.json'}
  let w
  t.after(()=>{w?.close();rmSync(dir,{recursive:true,force:true})})
  function generate(name,args){
    const path=join(dir,name)
    execFileSync(ff,['-v','error','-f','lavfi','-i','testsrc2=size=320x240:duration=1',...args,path])
    return readFileSync(path)
  }
  const bytes={video1:generate('sample.mp4',['-c:v','libx264']),image1:generate('frame.png',['-frames:v','1'])}
  const files=[{id:'video1',version:'1',name:'Tour.mp4',mimeType:'video/mp4',description:'NVM: Instagram, TikTok, YouTube\nStudio tour'},
    {id:'image1',version:'1',name:'Photo.png',mimeType:'image/png'}]
  let downloads=0
  const call=async(url,options)=>{
    const u=new URL(url)
    assert.equal(u.hostname,'www.googleapis.com')
    assert.equal(options.headers.Authorization,'Bearer local')
    if(u.pathname.endsWith('/files')){
      assert.match(u.searchParams.get('q'),/'folder' in parents/)
      return Response.json(u.searchParams.has('pageToken')?{files:[files[1]]}:{files:[files[0]],nextPageToken:'next'})
    }
    const f=files.find(x=>u.pathname.endsWith(x.id))
    if(u.searchParams.has('alt')){downloads++;return new Response(bytes[f.id])}
    return Response.json({...f,parents:['folder'],size:bytes[f.id].length})
  }
  w=await preview(env,dir,call)
  async function drain(){
    const jobs=[]
    for(let i=0;i<50;i++){
      const j=await w.tick()
      if(j.status==='idle')return jobs
      assert.ok(!j.error,j.error)
      if(j.status==='done')jobs.push(j)
    }
    assert.fail('queue did not drain')
  }
  assert.equal(await w.scan(),2)
  const jobs=await drain()
  assert.equal(jobs.length,2)
  const movie=jobs.find(j=>j.converted)
  assert.equal(movie.details.codec,'h264')
  assert.equal(movie.details.width,320)
  assert.equal(movie.details.seconds,1)
  assert.equal(Object.keys(movie.posts).length,3)
  assert.ok(Object.values(movie.posts).every(x=>x.status==='simulated'))
  const image=jobs.find(j=>!j.converted)
  assert.equal(image.report.status,'needs caption and destinations')
  assert.deepEqual(image.posts,{})
  assert.equal(readdirSync(dir).filter(x=>x.endsWith('.jpg')).length,2)
  w.close();w=await preview(env,dir,call)
  await w.scan()
  assert.deepEqual(await drain(),[])
  assert.equal(downloads,2)
  files[1].description='NVM: instagram\nA new caption'
  files[1].sha256Checksum=createHash('sha256').update(bytes.image1).digest('hex')
  await w.scan()
  const [edited]=await drain()
  assert.equal(edited.reused,image.id)
  assert.equal(downloads,2)
  files[1].version='2'
  await w.scan()
  assert.deepEqual(await drain(),[])
  assert.equal(edited.report.captions.instagram,'A new caption')
  assert.equal(edited.posts.instagram.status,'simulated')
  await w.render()
  assert.match(readFileSync(join(dir,'index.html'),'utf8'),/A new caption/)
  files[1].description='NVM: tiktok\nImage'
  files[1].version='3'
  await w.scan()
  await w.tick()
  assert.equal((await w.tick()).status,'paused')
})

