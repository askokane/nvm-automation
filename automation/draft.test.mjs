import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {draft} from './draft.mjs'

test('Instagram draft only, lost response, readback and repeat',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'draft-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let uploads=0,creates=0,body,idempotency
  const options={accountId:'ig',key:'dummy',video:Buffer.from('test'),receipt:join(dir,'receipt'),
    call:async(url,o)=>{
      const path=new URL(url).pathname
      if(path==='/api/v1/accounts')return Response.json({accounts:[{_id:'ig',isActive:true,platform:'instagram'}]})
      if(path.endsWith('/presign'))return Response.json({uploadUrl:'https://example.invalid/upload',publicUrl:'https://example.invalid/video'})
      if(path==='/upload'){
        assert.equal(o.method,'PUT')
        assert.equal(o.headers.Authorization,undefined)
        uploads++
        return new Response()
      }
      if(path==='/api/v1/posts'){
        body=JSON.parse(o.body)
        assert.equal(body.isDraft,true)
        assert.equal(body.publishNow,false)
        assert.equal(body.scheduledFor,undefined)
        assert.deepEqual(body.platforms,[{platform:'instagram',accountId:'ig'}])
        idempotency??=o.headers['Idempotency-Key']
        assert.equal(o.headers['Idempotency-Key'],idempotency)
        if(++creates===1)throw Error('timeout')
        return Response.json({post:{_id:'post1'}})
      }
      assert.equal(path,'/api/v1/posts/post1')
      assert.equal(o.method,'GET')
      return Response.json({post:{...body,status:'draft'}})
    }}
  await assert.rejects(draft({...options,accountId:'other'}),/unavailable/)
  await assert.rejects(draft(options),/timeout/)
  assert.equal(await draft(options),'post1')
  assert.equal(await draft(options),'post1')
  assert.equal(uploads,1)
  assert.equal(creates,2)
})

