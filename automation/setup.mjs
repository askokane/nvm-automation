import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync,mkdtempSync} from 'node:fs'
import {resolve,delimiter} from 'node:path'
process.chdir(import.meta.dirname)
const tools=resolve('../tools')
mkdirSync(tools,{recursive:true})
const node=resolve(tools,'node24/node.exe')
const pkg=resolve(tools,'n8n/node_modules/n8n')
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true})
async function download(name){
  const r=await fetch('https://nodejs.org/dist/latest-v24.x/'+name,{signal:AbortSignal.timeout(180000)})
  if(!r.ok)throw Error('Download failed: '+r.status)
  return Buffer.from(await r.arrayBuffer())
}
async function setup(){
  if(!existsSync(node)){
    console.log('Downloading Node 24 from nodejs.org')
    const sums=(await download('SHASUMS256.txt')).toString()
    const match=sums.match(/^([a-f0-9]{64})\s+(node-v24\.\d+\.\d+-win-x64\.zip)\s*$/m)
    if(!match)throw Error('Missing official Windows x64 checksum')
    const [,hash,name]=match
    const data=await download(name)
    if(createHash('sha256').update(data).digest('hex')!==hash)throw Error('Checksum mismatch')
    const temp=mkdtempSync(resolve(tools,'download-'))
    const archive=resolve(temp,name)
    writeFileSync(archive,data)
    run(resolve(process.env.SystemRoot,'System32/tar.exe'),['-xf',archive,'-C',temp])
    renameSync(resolve(temp,name.slice(0,-4)),resolve(tools,'node24'))
  }
  process.env.PATH=resolve(tools,'node24')+delimiter+process.env.PATH
  run(node,['-v'])
  console.log('Installing project-local n8n')
  run(node,[resolve(tools,'node24/node_modules/npm/bin/npm-cli.js'),'install','--prefix',resolve(tools,'n8n'),'--no-audit','--no-fund','n8n@2.50.21'])
  if(JSON.parse(readFileSync(resolve(pkg,'package.json'))).version!=='2.50.21')throw Error('Unexpected n8n version')
  run(node,[resolve(pkg,'bin/n8n'),'--version'])
  console.log('Setup complete. Use Start n8n.cmd and Start worker.cmd.')
}
setup().catch(e=>{console.error(e.message,e.cause?.message||'');process.exitCode=1})

