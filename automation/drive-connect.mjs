import {createServer} from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {spawn} from 'node:child_process'
import {parseEnv} from 'node:util'
process.chdir(import.meta.dirname)
const original=readFileSync('.env','utf8')
const env=parseEnv(original)
const client_id=env.GOOGLE_CLIENT_ID,client_secret=env.GOOGLE_CLIENT_SECRET
const random=()=>randomBytes(40).toString('base64url')
async function main(){
  if(!client_id||!client_secret)throw Error('Missing desktop credentials')
  const rl=createInterface({input:process.stdin,output:process.stdout})
  const raw=(await rl.question('Paste the Google Drive folder link or ID and press Enter: ')).trim()
  rl.close()
  const folder=raw.match(/^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)(?:[/?#]|$)/)?.[1]||raw
  if(!/^[\w-]{5,150}$/.test(folder))throw Error('Invalid Drive folder link')
  const state=random(),verifier=random()
  const server=createServer()
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  const redirect_uri='http://127.0.0.1:'+server.address().port+'/'
  const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth')
  auth.search=new URLSearchParams({client_id,redirect_uri,state,scope:'https://www.googleapis.com/auth/drive.readonly',
    response_type:'code',access_type:'offline',prompt:'select_account consent',code_challenge_method:'S256',
    code_challenge:createHash('sha256').update(verifier).digest('base64url')})
  let timer,callback
  try{
    const code=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('Consent timed out. Run again.')),300000)
      server.on('request',(req,res)=>{
        let url
        try{url=new URL(req.url,redirect_uri)}catch{res.writeHead(400).end();return}
        if(req.method!=='GET'||url.pathname!=='/'||url.searchParams.get('state')!==state){res.writeHead(404).end();return}
        if(callback){res.writeHead(409).end('Already processing authorization.');return}
        callback=res
        const value=url.searchParams.get('code')
        if(value)resolve(value)
        else reject(Error('Google authorization was declined or blocked. Check the OAuth test user.'))
      })
      console.log('Opening Google consent. Read-only access covers all Drive files. Only approve if you agree.')
      spawn('rundll32.exe',['url.dll,FileProtocolHandler',auth.href],{windowsHide:true}).once('error',()=>reject(Error('Could not open browser')))
    })
    const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(30000),
      body:new URLSearchParams({client_id,client_secret,code,code_verifier:verifier,redirect_uri,grant_type:'authorization_code'})})
    if(!token.ok)throw Error('Google token exchange failed: HTTP '+token.status)
    const {access_token,refresh_token}=await token.json()
    if(!access_token||!refresh_token||/[\r\n"]/.test(refresh_token))throw Error('Missing or invalid Google tokens')
    const r=await fetch('https://www.googleapis.com/drive/v3/files/'+folder+'?fields=mimeType,trashed&supportsAllDrives=true',
      {headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(30000)})
    if(!r.ok){
      const detail=await r.json().catch(()=>null)
      const reason=detail?.error?.details?.find(x=>x.reason)?.reason
      if(reason==='SERVICE_DISABLED')throw Error('Enable Google Drive API in the nvm-automation project, then try again.')
      if(r.status===404)throw Error('Folder not found. Check the link and that the selected account can open it.')
      throw Error('Folder check failed: HTTP '+r.status+'. Check Drive API and folder access.')
    }
    const data=await r.json()
    if(data.trashed||data.mimeType!=='application/vnd.google-apps.folder')throw Error('Choose a valid Drive folder')
    if(readFileSync('.env','utf8')!==original)throw Error('Settings changed. Run again.')
    const next=original.replace(/^(GOOGLE_REFRESH_TOKEN|DRIVE_FOLDER)=.*$/gm,(_,key)=>key+'="'+(key==='DRIVE_FOLDER'?folder:refresh_token)+'"')
    if(parseEnv(next).GOOGLE_REFRESH_TOKEN!==refresh_token||parseEnv(next).DRIVE_FOLDER!==folder)throw Error('Could not update settings')
    writeFileSync('.env.drive-'+state,next,{flag:'wx'})
    renameSync('.env.drive-'+state,'.env')
    const success='Drive connected. Folder verified. Restart the worker to load settings.'
    console.log(success)
    callback.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end(success)
  }catch(e){
    const safe=/^(Google authorization|Google token exchange|Missing or invalid|Enable Google Drive|Folder not found|Folder check failed|Choose a valid|Settings changed|Could not update)/.test(e.message)
    callback?.writeHead(400,{'Content-Type':'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end(
      'Drive connection failed. '+(safe?e.message:'Check the Connect Drive window for the error.'))
    throw e
  }finally{clearTimeout(timer);server.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})

