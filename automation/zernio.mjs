import {parseEnv} from 'node:util'
export const platforms=['instagram','tiktok','youtube']
export async function listAccounts(key,call=fetch){
  if(!/^[A-Za-z0-9._~-]+$/.test(key||''))throw Error('Paste only the Zernio key, without Bearer or quotes.')
  const accounts=new Map(),seen=new Set()
  let cursor
  do{
    const url=new URL('https://zernio.com/api/v1/accounts')
    url.searchParams.set('limit','100')
    if(cursor)url.searchParams.set('cursor',cursor)
    const r=await call(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+key}})
    if(!r.ok)throw Error('Zernio HTTP '+r.status+'. '+({401:'Check the key.',403:'Check profile access.',429:'Try again later.'}[r.status]||'Could not read accounts.'))
    const page=await r.json()
    if(!Array.isArray(page.accounts))throw Error('Unexpected Zernio account response')
    for(const a of page.accounts){
      if(!platforms.includes(a.platform)||a.isActive!==true||a.needsReconnection)continue
      if(!/^[\w-]+$/.test(a._id||''))throw Error('Invalid account identifier')
      const label=String(a.username||a.displayName||a._id).replace(/[\p{Cc}\p{Cf}]/gu,'').slice(0,100)
      accounts.set(a._id,{id:a._id,platform:a.platform,label})
    }
    cursor=page.pagination?.nextCursor
    if(cursor&&seen.has(cursor))throw Error('Repeated account page')
    seen.add(cursor)
  }while(cursor)
  if(!accounts.size)throw Error('No eligible accounts. Connect or reconnect Instagram, TikTok or YouTube in Zernio and check key access.')
  return [...accounts.values()]
}

export function configure(original,key,accounts,answer){
  if(parseEnv(original).MODE!=='dry')throw Error('Setup requires dry mode.')
  const selected=new Map()
  for(const item of answer.split(',').map(x=>x.trim())){
    const a=accounts[Number(item)-1]
    if(!/^\d+$/.test(item)||!a)throw Error('Select valid account numbers.')
    if(selected.has(a.platform))throw Error('Choose only one account per platform.')
    selected.set(a.platform,a.id)
  }
  const fields={ZERNIO_KEY:key}
  for(const p of platforms)fields[p.toUpperCase()+'_ID']=selected.get(p)||''
  let next=original
  for(const [name,value] of Object.entries(fields)){
    next=next.replace(new RegExp('^'+name+'=.*$','m'),()=>name+'='+value)
    if(parseEnv(next)[name]!==value)throw Error('Check the '+name+' field in .env')
  }
  return next
}

