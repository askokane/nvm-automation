import {listAccounts,configure} from './zernio.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {parseEnv} from 'node:util'
const original='MODE=dry\r\nZERNIO_KEY=\r\nINSTAGRAM_ID=\r\nTIKTOK_ID=old\r\nYOUTUBE_ID=\r\n'
test('read-only account discovery and explicit selection',async()=>{
  let pages=0
  const accounts=await listAccounts('demo',async(url,opts)=>{
    assert.equal(url.origin+url.pathname,'https://zernio.com/api/v1/accounts')
    assert.equal(opts.method,'GET')
    assert.equal(opts.headers.Authorization,'Bearer demo')
    pages++
    const a={_id:'inst',platform:'instagram',username:'Studio',isActive:true}
    return Response.json(url.searchParams.has('cursor')?{accounts:[{...a,_id:'yt',platform:'youtube'}]}:
      {accounts:[a,{...a,_id:'bad',needsReconnection:true},{...a,_id:'off',isActive:false}],pagination:{nextCursor:'page2'}})
  })
  assert.equal(pages,2)
  assert.equal(accounts.length,2)
  const saved=parseEnv(configure(original,'demo',accounts,'1, 2'))
  assert.equal(saved.MODE,'dry')
  assert.equal(saved.INSTAGRAM_ID,'inst')
  assert.equal(saved.YOUTUBE_ID,'yt')
  assert.equal(saved.TIKTOK_ID,'')
  assert.throws(()=>configure(original,'demo',accounts,'1,1'))
  assert.throws(()=>configure(original,'demo',accounts,'3'))
  assert.throws(()=>configure(original.replace('dry','live'),'demo',accounts,'1'))
})
test('Zernio authentication failure does not disclose key',async()=>{
  await assert.rejects(listAccounts('demo',async()=>new Response('',{status:401})),e=>e.message.includes('401')&&!e.message.includes('demo'))
})

