import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import {listAccounts} from './zernio.mjs'

const hash=value=>createHash('sha256').update(value).digest('hex')
const content='Testing our automated content publishing pipeline! #NVM'
const externalId='nvm-pip-a7c575da-9db1-4109-95be-2a4eeec7b9c7-instagram'
const assert=(ok,message)=>{if(!ok)throw Error(message)}
export async function draft({call=fetch,accountId,key,video,receipt,caption=content,mime='video/mp4',reference=externalId}){
  const extension={'video/mp4':'mp4','image/jpeg':'jpg','image/png':'png'}[mime]
  const type=mime.split('/')[0]
  assert(extension&&caption?.trim()&&caption.length<=2000,'Invalid draft media or caption')
  const accounts=await listAccounts(key,call)
  assert(accounts.some(a=>a.id===accountId&&a.platform==='instagram'),'Selected Instagram account unavailable.')
  const identity=hash(JSON.stringify([accountId,reference,mime,caption]))
  const state=existsSync(receipt)?JSON.parse(readFileSync(receipt,'utf8')):{key:randomUUID(),identity}
  assert(state.identity===identity||(!state.identity&&reference===externalId),'Draft details changed. Review the original receipt in Zernio.')
  const save=()=>{
    const tmp=receipt+'.'+randomUUID()
    writeFileSync(tmp,JSON.stringify(state),{flag:'wx'})
    renameSync(tmp,receipt)
  }
  async function api(path,data,headers={}){
    const response=await call('https://zernio.com/api/v1/'+path,{
      method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...headers},
      body:data?JSON.stringify(data):undefined})
    assert(response.ok,'Zernio '+path.split('/')[0]+' returned HTTP '+response.status)
    return response.json()
  }
  if(!state.id){
    if(!state.url){
      if(!existsSync(receipt))writeFileSync(receipt,JSON.stringify(state),{flag:'wx'})
      const {uploadUrl,publicUrl}=await api('media/presign',{filename:reference+'.'+extension,contentType:mime,size:video.length})
      assert([uploadUrl,publicUrl].every(u=>new URL(u).protocol==='https:'),'Missing secure media URL')
      const upload=await call(uploadUrl,{method:'PUT',headers:{'Content-Type':mime},body:video,
        redirect:'error',signal:AbortSignal.timeout(180000)})
      assert(upload.ok,'Video upload failed: HTTP '+upload.status)
      state.url=publicUrl
      save()
    }
    if(state.started)assert(Date.now()-state.started<23*3600000,'Previous request uncertain. Check Zernio drafts before retrying.')
    state.started??=Date.now()
    save()
    const {post}=await api('posts',{content:caption,externalId:reference,isDraft:true,publishNow:false,
      platforms:[{platform:'instagram',accountId}],mediaItems:[{type,url:state.url}]},
      {'Idempotency-Key':state.key})
    assert(post?._id,'No draft ID returned. Check Zernio drafts.')
    state.id=post._id
    save()
  }
  const result=await api('posts/'+encodeURIComponent(state.id))
  const post=result.post??result
  assert(post?.status==='draft'&&!post.scheduledFor&&(!post._id||post._id===state.id),'Draft status unconfirmed. Check Zernio.')
  const target=post.platforms?.[0]
  assert(post.platforms?.length===1&&target.platform==='instagram'&&
    (target.accountId?._id??target.accountId)===accountId&&post.content===caption&&
    post.mediaItems?.length===1&&post.mediaItems[0].type===type,'Draft saved but details could not be verified. Check Zernio.')
  state.verified=true
  delete state.url
  save()
  return state.id
}

if(import.meta.main){
  process.chdir(import.meta.dirname)
  try{
    const {MODE,INSTAGRAM_ID:accountId,ZERNIO_KEY:key}=process.env
    assert(MODE==='dry'&&accountId&&hash(accountId)==='3fe6395f625e2f73a2dfe5bbf98e24ac039c97f4dce3ea38f5dc5af505cec101','Expected original Instagram selection and dry mode.')
    const video=readFileSync('previews/media/4fc83bda-42ee-4d80-bfc7-de88afa935ef.media.mp4')
    assert(hash(video)==='61da15b8e05460dae34d99a9fc223345ce3803c316f5310cadcdf117d0e9ca2c','Video has changed. Stopping.')
    console.log('Checking Instagram account for Wheres-Pip.mp4. Draft only.')
    const id=await draft({accountId,key,video,receipt:resolve('.env.pip-draft.json')})
    console.log('Verified unpublished Instagram draft:',id)
  }catch(e){
    console.error('Draft not verified:',e.cause?.code||e.message)
    process.exitCode=1
  }
}

