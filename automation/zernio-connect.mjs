import {listAccounts,configure} from './zernio.mjs'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {randomUUID} from 'node:crypto'
import {parseEnv} from 'node:util'
process.chdir(import.meta.dirname)
const rl=createInterface({input:process.stdin,output:process.stdout})
try{
  const original=readFileSync('.env','utf8')
  const key=process.env.NVM_TEMP_KEY?.trim()||parseEnv(original).ZERNIO_KEY
  delete process.env.NVM_TEMP_KEY
  const accounts=await listAccounts(key)
  accounts.forEach((a,i)=>console.log(i+1,a.platform,a.label,'(ID ending '+a.id.slice(-6)+')'))
  const answer=await rl.question('Choose one per desired platform, e.g. 1,3 (blank cancels): ')
  if(answer.trim()){
    const next=configure(original,key,accounts,answer)
    console.log('Selected:',answer.split(',').map(x=>accounts[Number(x)-1]).map(a=>a.platform+' '+a.label).join(', '))
    const confirm=await rl.question('Replace saved Zernio key and account selections? Unselected platforms will be cleared. Type YES: ')
    if(confirm.trim()==='YES'){
      if(readFileSync('.env','utf8')!==original)throw Error('Settings changed. Run again.')
      const temp='.env.'+randomUUID()
      writeFileSync(temp,next,{flag:'wx'})
      renameSync(temp,'.env')
      console.log('Account selection saved. Still in dry mode. Nothing uploaded or published.')
    }else console.log('Cancelled.')
  }
}catch(e){
  console.error(e instanceof SyntaxError?'Could not parse the response.':e.message)
  process.exitCode=1
}finally{rl.close()}

