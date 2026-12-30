import {brand,processor} from './processing.mjs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const requireValue=(v,msg)=>{if(!v) throw Error(msg); return v}
const transient=message=>Object.assign(Error(message),{retry:true})
export async function request(url,options={}) {
  let r
  try { r=await fetch(url,{...options,signal:AbortSignal.timeout(90000)}) }
  catch { throw transient('Connection failed') }
  if (!r.ok) throw Object.assign(Error('HTTP '+r.status),{
    retry:r.status===429 || r.status>=500,
    rejected:[400,401,403,404,422,429].includes(r.status)})
  return r
}
export function driveAuth(env,call=request){
  const auth=key=>({Authorization:'Bearer '+requireValue(env[key],key+' missing')})
  let token,expires=0
  async function driveHeaders(){
    if(!env.GOOGLE_REFRESH_TOKEN)return auth('DRIVE_TOKEN')
    if(!token||Date.now()>=expires){
      const body=new URLSearchParams({grant_type:'refresh_token',refresh_token:env.GOOGLE_REFRESH_TOKEN,
        client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET})
      const result=await (await call('https://oauth2.googleapis.com/token',{method:'POST',body})).json()
      token=requireValue(result.access_token,'Drive refresh failed')
      expires=Date.now()+Math.max(0,Number(result.expires_in||0)-90)*1000
    }
    return {Authorization:'Bearer '+token}
  }
  return driveHeaders
}
export function stages(env,dir,call=request,run,driveHeaders=driveAuth(env,call)) {
  const processMedia=processor(env,call,run)
  const preview=env.MODE==='preview'
  const dry=env.MODE==='dry'||preview
  requireValue(dry || env.MODE==='live','Choose dry, preview or live mode')
  const auth=key=>({Authorization:'Bearer '+requireValue(env[key],key+' missing')})
  const api=async(path,data,key)=>dry?{}:(await call('https://zernio.com/api/v1/'+path,{
    headers:{...auth('ZERNIO_KEY'),'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},
    ...(data?{method:'POST',body:JSON.stringify(data)}:{})
  })).json()
  return async (step,j)=>{
    const {fileId,platforms,caption}=j.input
    const file=dir+'/'+j.id+'.media'
    const [action,p]=step.split(':')
    switch(action) {
      case 'validate': {
        if(preview && j.input.draft)return {steps:['validate','download','inspect','report']}
        if(preview)requireValue(typeof caption==='string'&&caption.trim(),'Supply a caption')
        requireValue(Array.isArray(platforms)&&platforms.length&&new Set(platforms).size===platforms.length &&
          platforms.every(x=>['instagram','tiktok','youtube'].includes(x)),'Choose unique supported destinations')
        const accounts=Object.fromEntries(platforms.map(x=>[x,dry?'demo':requireValue(env[x.toUpperCase()+'_ID'],'Missing account for '+x)]))
        if(caption!=null && (typeof caption!=='string'||!caption.trim())) throw Error('Invalid caption')
        if(platforms.includes('youtube')) requireValue(typeof j.input.title==='string' && j.input.title.trim() && j.input.title.length<=100,'YouTube title required, maximum 100 characters')
        return {accounts,brand:await brand(env),converted:false,captions:{},transcript:null,
          steps:[...j.steps,...platforms.map(x=>'publish:'+x),...platforms.map(x=>'status:'+x),...(preview?['report']:[])]}
      }
      case 'download': {
        function route(mime){
          const video=mime==='video/mp4'
          requireValue(video||(['image/jpeg','image/png'].includes(mime)&&platforms.every(x=>x==='instagram')),'Unsupported media or destination')
          const extra=video?['convert']:[]
          if(preview&&!j.input.draft)extra.push('inspect')
          if(!caption&&!preview){
            if(video && j.input.silent!==true) extra.push('extract','transcribe')
            extra.push(...platforms.map(x=>'generate:'+x))
          }
          return {mime,steps:['download',...extra,...j.steps.slice(1)]}
        }
        if(dry&&!preview) return route(j.input.mime || 'video/mp4')
        const url='https://www.googleapis.com/drive/v3/files/'+fileId
        const headers=await driveHeaders()
        const meta=await (await call(url+'?fields=mimeType,size,parents,trashed,version&supportsAllDrives=true',{headers})).json()
        if(preview)requireValue(meta.version===j.input.version,'File changed. Waiting for the next scan.')
        requireValue(!meta.trashed && meta.parents?.includes(requireValue(env.DRIVE_FOLDER,'Missing Drive folder')),'Outside allowed folder')
        requireValue(meta.size>=2 && meta.size<=100000000,'Expected nonempty media up to 100 MB')
        const r=await call(url+'?alt=media&supportsAllDrives=true',{headers})
        const chunks=[]
        let total=0
        for await(const chunk of r.body){
          total+=chunk.length
          requireValue(total<=Number(meta.size),'Download exceeds expected size')
          chunks.push(chunk)
        }
        const bytes=Buffer.concat(chunks)
        requireValue(bytes.length===Number(meta.size),'Incomplete download')
        const mime=bytes.readUInt16BE(0)===0xffd8?'image/jpeg':
          bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':
          bytes.toString('ascii',4,8)==='ftyp'?'video/mp4':null
        requireValue(mime && mime===meta.mimeType,'Unsupported or mismatched file')
        await mkdir(dir,{recursive:true})
        await writeFile(file,bytes)
        return route(mime)
      }
      case 'convert': case 'extract': case 'transcribe': case 'generate':
        if(preview&&action!=='convert')throw Error('AI disabled for Drive preview')
        return processMedia(action,p,j,file)
      case 'caption':
        return {captions:caption?Object.fromEntries(platforms.map(x=>[x,caption.trim()])):j.captions}
      case 'check': {
        requireValue(['image/jpeg','image/png','video/mp4'].includes(j.mime),'Unsupported format')
        requireValue(j.mime==='video/mp4'||platforms.every(x=>x==='instagram'),'Only Instagram images enabled')
        const texts=platforms.map(x=>j.captions[x])
        if(platforms.includes('youtube')) texts.push(j.input.title)
        for(const value of texts){
          requireValue(value?.trim() && value.length<=2000,'Missing or oversized copy')
          requireValue(!j.brand.blocked.some(x=>value.toLowerCase().includes(x.toLowerCase())),'Blocked brand term')
        }
        return {}
      }
      case 'upload': {
        if(dry) return {url:'https://example.invalid/demo.'+j.mime.split('/')[1]}
        const body=await readFile(j.converted?file+'.mp4':file)
        const ext={'image/jpeg':'jpg','image/png':'png','video/mp4':'mp4'}[j.mime]
        const {uploadUrl,publicUrl}=await api('media/presign',{filename:j.id+'.'+ext,contentType:j.mime,size:body.length})
        requireValue([uploadUrl,publicUrl].every(x=>new URL(x).protocol==='https:'),'Invalid media URLs')
        await call(uploadUrl,{method:'PUT',headers:{'Content-Type':j.mime},body})
        return {url:publicUrl}
      }
      case 'verify':
        if(!dry) {
          const r=await call(j.url,{method:'HEAD'})
          requireValue(r.headers.get('content-type')?.split(';')[0]===j.mime,'Unexpected hosted media type')
        }
        return {}
      case 'publish': {
        const target={platform:p,accountId:j.accounts[p]}
        if(p==='youtube') target.platformSpecificData={title:j.input.title}
        const result=await api('posts',{content:j.captions[p],platforms:[target],publishNow:true,externalId:j.id+'-'+p,
          mediaItems:[{type:j.mime.split('/')[0],url:j.url}]},j.keys[step])
        const id=dry?'demo-'+p:requireValue(result.post?._id,'Missing post ID')
        return {posts:{...j.posts,[p]:{id,status:'submitted'}}}
      }
      case 'status': {
        const post=j.posts[p]
        const status=dry?'simulated':(await api('posts/'+encodeURIComponent(post.id))).post?.status
        const pending=['pending','scheduled','publishing','processing'].includes(status)
        requireValue(pending||status===(dry?'simulated':'published'),'Review '+p+' status '+status)
        return {pending,posts:{...j.posts,[p]:{...post,status}}}
      }
      default: throw Error('Unknown stage')
    }
  }
}

