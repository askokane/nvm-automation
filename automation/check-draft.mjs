import {readFileSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'

export function inspect(post,account,id){
  const target=post?.platforms?.[0]
  return {
    status:String(post?.status??'unknown').replace(/[^a-z_-]/gi,'').slice(0,32),
    idMatches:!!id&&post?._id===id,
    draft:post?.status==='draft',
    noSchedule:!post?.scheduledFor,
    instagramOnly:post?.platforms?.length===1&&target?.platform==='instagram',
    accountMatches:!!account&&(target?.accountId?._id??target?.accountId)===account,
    captionMatches:post?.content==='Testing our automated content publishing pipeline! #NVM',
    singleVideo:post?.mediaItems?.length===1&&post.mediaItems[0]?.type==='video'
  }
}

if(import.meta.main){
  process.chdir(import.meta.dirname)
  try{
    const {id}=JSON.parse(readFileSync('.env.pip-draft.json','utf8'))
    if(!id||!process.env.ZERNIO_KEY)throw Error('Missing post ID or key.')
    for(let attempt=0;attempt<3;attempt++){
      const r=await fetch('https://zernio.com/api/v1/posts/'+encodeURIComponent(id),{
        method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{Authorization:'Bearer '+process.env.ZERNIO_KEY}})
      if([404,502,503].includes(r.status)&&attempt<2){await wait(2500);continue}
      const report={checkedAt:new Date().toISOString(),http:r.status}
      if(r.ok){
        const body=await r.json()
        Object.assign(report,inspect(body.post??body,process.env.INSTAGRAM_ID,id))
        report.verified=Object.values(report).every(v=>v!==false)
      }
      writeFileSync('.env.draft-check.json',JSON.stringify(report))
      console.table(report)
      if(!report.verified)console.log('Review the existing post in Zernio. No changes were made.')
      break
    }
  }catch(e){console.error('Could not check draft:',e.cause?.code||e.message);process.exitCode=1}
}
