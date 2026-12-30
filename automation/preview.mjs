import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {promisify} from 'node:util'
import {mkdir,writeFile,stat,readFile} from 'node:fs/promises'
import {draft} from './draft.mjs'
import {join,dirname} from 'node:path'
import {queue} from './queue.mjs'
import {stages,request,driveAuth} from './stages.mjs'

const run=promisify(execFile)
const supported=['video/mp4','image/jpeg','image/png']
export function submission(file){
  // Only a description explicitly marked NVM supplies routing instructions.
  const raw=(file.description||'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/[\u200b\u200e\u200f\ufeff]/g,'').trim()
  const input={fileId:file.id,version:file.version,name:file.name,platforms:[],draft:true}
  const match=raw.match(/^NVM\s*[:：]\s*((?:instagram|tiktok|youtube)(?:\s*,\s*(?:instagram|tiktok|youtube))*)\s+([\s\S]+)$/i)
  if(!match)return {...input,reason:raw?'Unrecognized description. Use NVM: instagram then a caption on a new line.':'Drive returned no description.'}
  const platforms=match[1].toLowerCase().split(',').map(x=>x.trim())
  const caption=match[2].trim()
  if(!platforms.length||!caption)return input
  return {...input,platforms,caption,title:file.name.replace(/\.[^.]+$/,''),draft:false}
}

const digest=value=>createHash('sha256').update(value).digest('hex')
export function eligible(file){
  if(file.sha256Checksum==='1cf80d78987742313a4fe0a0b655e5dd165babe725c49899a508e009af062297'||
     digest(file.id)==='96bcc102c96ea507807667a243b11fdf9a7016f6c4f455a692de9159351fa81d')return false
  return /^[a-f0-9]{64}$/.test(file.sha256Checksum||'')&&
    /^NVM:[ \t]*instagram[ \t]*\r?\n\s*\S/i.test((file.description||'').trim())
}

export async function preview(settings,root,call=request,{drafts=false,remote=fetch}={}){
  if(drafts&&(settings.MODE!=='dry'||!settings.INSTAGRAM_ID||!settings.ZERNIO_KEY))
    throw Error('Draft watcher requires dry mode and a connected Instagram account')
  const env={...settings,MODE:'preview'}
  if(!/^[\w-]{5,150}$/.test(env.DRIVE_FOLDER||''))throw Error('Connect Drive first')
  const dir=join(root,'media')
  await mkdir(dir,{recursive:true})
  const headers=driveAuth(env,call)
  const execute=stages(env,dir,call,undefined,headers)
  const ff=env.FFMPEG_PATH||'ffmpeg'
  const probe=env.FFPROBE_PATH||(env.FFMPEG_PATH?join(dirname(ff),process.platform==='win32'?'ffprobe.exe':'ffprobe'):'ffprobe')
  const q=queue(join(root,'preview.sqlite'),async(step,j)=>{
    const file=join(dir,j.id+'.media'+(j.converted?'.mp4':''))
    if(drafts&&step==='validate'){
      if(j.input.draft||j.input.platforms.join(',')!=='instagram'||j.input.accountId!==env.INSTAGRAM_ID)
        throw Error('Draft requires the selected Instagram account and caption')
      const checked=await execute(step,j)
      return {...checked,steps:['validate','download','caption','check','createDraft','report']}
    }
    if(step==='createDraft'){
      if(!drafts||j.input.accountId!==env.INSTAGRAM_ID)throw Error('Draft destination mismatch')
      const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(j.input.fileId)+'?fields=id,name,description,sha256Checksum,parents,trashed&supportsAllDrives=true'
      const current=await (await call(url,{headers:await headers()})).json()
      if(current.trashed||!current.parents?.includes(env.DRIVE_FOLDER)||current.id!==j.input.fileId||
        !eligible(current)||current.sha256Checksum!==j.input.checksum||submission(current).caption!==j.captions.instagram)
        throw Error('Drive file or caption changed. Skipped outdated draft.')
      const original=join(dir,(j.reused||j.id)+'.media')
      const bytes=await readFile(original)
      if(digest(bytes)!==j.input.checksum)throw Error('Downloaded file does not match Drive checksum')
      const reference='nvm-'+digest(env.INSTAGRAM_ID+':'+j.input.checksum)
      const receipt=join(root,reference+'.receipt.json')
      let existing
      try{existing=JSON.parse(await readFile(receipt,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
      if(existing?.id&&existing.verified)return {existing:true,posts:{instagram:{id:existing.id,status:'already drafted'}}}
      const video=j.converted?await readFile(original+'.mp4'):bytes
      if(video.length!==j.details.bytes)throw Error('Prepared media size changed')
      try{
        const id=await draft({call:remote,accountId:env.INSTAGRAM_ID,key:env.ZERNIO_KEY,
          video,receipt,reference,caption:j.captions.instagram,mime:j.mime})
        return {posts:{instagram:{id,status:'draft'}}}
      }catch(e){
        if(['TypeError','TimeoutError','AbortError'].includes(e.name)||/HTTP (429|5\d\d)/.test(e.message))e.retry=true
        throw e
      }
    }
    if(step==='download'&&j.input.checksum){
      for(const old of q.recent()){
        if(old.input.fileId!==j.input.fileId||!old.details||old.status!=='done')continue
        const original=join(dir,old.id+'.media')
        try{
          if(!old.input.checksum&&!hashes.has(old.id)){
            const hash=createHash('sha256')
            for await(const chunk of createReadStream(original))hash.update(chunk)
            hashes.set(old.id,hash.digest('hex'))
          }
          if((old.input.checksum||hashes.get(old.id))!==j.input.checksum)continue
          if(old.mime!=='video/mp4'&&j.input.platforms.some(x=>x!=='instagram'))throw Error('Unsupported media or destination')
          await stat(join(root,old.details.poster))
          await stat(join(dir,(old.reused||old.id)+'.media'+(old.converted?'.mp4':'')))
          return {mime:old.mime,converted:old.converted,reused:old.reused||old.id,details:old.details,
            steps:j.steps.filter(x=>x!=='inspect')}
        }catch(e){if(e.code!=='ENOENT')throw e}
      }
    }
    if(step==='inspect'){
      const opts={timeout:60000,windowsHide:true}
      const format=j.converted?'mov':j.mime==='image/png'?'png_pipe':'jpeg_pipe'
      const source=['-v','error','-protocol_whitelist','file','-f',format,'-i',file]
      const {stdout}=await run(probe,[...source,'-show_entries','stream=codec_type,codec_name,width,height:format=duration','-of','json'],opts)
      const info=JSON.parse(stdout)
      const video=info.streams.find(s=>s.codec_type==='video')
      const duration=Number(info.format?.duration)
      if(!video?.width||!video.height||video.width*video.height>40000000)throw Error('Invalid or oversized frame')
      if(j.converted&&(!(duration>0)||video.codec_name!=='h264'))throw Error('Invalid converted video')
      const poster=join(root,j.id+'.jpg')
      await run(ff,['-nostdin','-y',...source,'-frames:v','1','-vf','scale=min(720\\,iw):-2',poster],opts)
      if(!(await stat(poster)).size)throw Error('Empty preview frame')
      return {details:{width:video.width,height:video.height,codec:video.codec_name,
        seconds:duration||null,bytes:(await stat(file)).size,poster:j.id+'.jpg'}}
    }
    if(step==='report'){
      const report={mode:drafts?'Zernio draft':'local simulation',file:j.input.name,media:j.details,
        status:drafts?(j.existing?'Already drafted. Original caption unchanged.':'Instagram draft verified'):j.input.draft?'needs caption and destinations':'simulated',
        captions:j.captions||{},posts:j.posts}
      await writeFile(join(root,j.id+'.json'),JSON.stringify(report,null,2))
      return {report}
    }
    return execute(step,j)
  })
  const hashes=new Map()
  async function scan(){
    let pageToken,count=0
    const seen=new Set()
    do{
      const params=new URLSearchParams({q:"'"+env.DRIVE_FOLDER+"' in parents and trashed = false",
        fields:'nextPageToken,incompleteSearch,files(id,name,description,mimeType,version,size,sha256Checksum)',
        pageSize:'100',supportsAllDrives:'true',includeItemsFromAllDrives:'true'})
      if(pageToken)params.set('pageToken',pageToken)
      const page=await (await call('https://www.googleapis.com/drive/v3/files?'+params,{headers:await headers()})).json()
      if(page.incompleteSearch||!Array.isArray(page.files))throw Error('Incomplete Drive listing')
      for(const file of page.files){
        if(!supported.includes(file.mimeType)||!file.version)continue
        if(drafts&&!eligible(file))continue
        let input=submission(file)
        if(drafts)input.accountId=env.INSTAGRAM_ID
        if(input.draft){
          const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+'?fields=description,version,parents,trashed&supportsAllDrives=true'
          const detail=await (await call(url,{headers:await headers()})).json()
          if(detail.trashed||!detail.parents?.includes(env.DRIVE_FOLDER)||detail.version!==file.version)continue
          input=submission({...file,description:detail.description||file.description})
        }
        const checksum=file.sha256Checksum
        if(checksum)input.checksum=checksum
        const signature=createHash('sha256').update(JSON.stringify([input.name,input.platforms,input.caption,input.reason])).digest('hex')
        q.add(input,(drafts?'draft:'+env.INSTAGRAM_ID+':':'')+file.id+':'+(checksum||file.version)+':'+signature)
        count++
      }
      pageToken=page.nextPageToken
      if(pageToken&&seen.has(pageToken))throw Error('Repeated Drive page')
      seen.add(pageToken)
    }while(pageToken)
    return count
  }
  async function render(){
    const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    const cards=q.recent().map(j=>{
      const label=j.report?.status||j.status
      const details=j.details
      const media=details?'<img alt="Preview" src="'+details.poster+'"><small>'+details.width+' × '+details.height+' · '+details.codec+'</small>':''
      const message=j.error||j.steps[0]||j.input.caption||j.input.reason||'Add NVM: instagram on the first line of the Drive description and a caption below.'
      return '<article><strong>'+escape(label)+'</strong><h2>'+escape(j.input.name)+'</h2>'+media+
        '<p>'+escape(message)+'</p><small>'+escape(j.input.platforms.join(' · '))+'</small>'+
        (j.report?'<p><a href="'+j.id+'.json">View report</a></p>':'')+'</article>'
    }).join('')
    await writeFile(join(root,'index.html'),`<!doctype html><html lang="en"><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>NVM Drive previews</title>
      <style>body{font:16px/1.5 system-ui;background:#f6f5ef;color:#192e2c;margin:5%}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));gap:20px}
      article{background:white;padding:20px;border-radius:14px;overflow-wrap:anywhere}strong,a{color:#006b5b}h2{font-size:20px}img{width:100%;max-height:330px;object-fit:contain;background:#efefec}p{white-space:pre-wrap}</style>
      <h1>NVM Drive ${drafts?'drafts':'previews'}</h1><p>${drafts?'Instagram drafts only. No public publishing.':'Local simulation only. No posts were sent.'} Refresh to see the latest 50 file versions.</p>
      <main>${cards||'Waiting for media. Check the watcher window for scan status.'}</main></html>`)
  }
  return {scan,tick:q.tick,close:q.close,render}
}
