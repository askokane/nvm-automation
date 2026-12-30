import {brand} from './processing.mjs'
import {execFileSync} from 'node:child_process'

export async function validateConfig(env){
  const issues=[]
  if(!['live','dry'].includes(env.MODE))issues.push('MODE must be dry or live')
  if(!env.WORKER_KEY||env.WORKER_KEY.length<24)issues.push('WORKER_KEY must have at least 24 characters')
  if(env.PORT && (!/^\d+$/.test(env.PORT)||Number(env.PORT)>65535))issues.push('Invalid PORT')
  if(env.CLIENT_ID && !/^[a-zA-Z0-9_-]+$/.test(env.CLIENT_ID))issues.push('Invalid CLIENT_ID')
  try{await brand(env)}catch{issues.push('Check BRAND_FILE or BLOCKED_TERMS')}
  if(env.MODE==='live'){
    for(const key of ['DRIVE_FOLDER','ZERNIO_KEY'])if(!env[key]?.trim())issues.push('Missing '+key)
    if((env.GOOGLE_REFRESH_TOKEN||!env.DRIVE_TOKEN) && ![env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET,env.GOOGLE_REFRESH_TOKEN].every(Boolean))
      issues.push('Missing Drive OAuth credentials')
    if(!['INSTAGRAM_ID','TIKTOK_ID','YOUTUBE_ID'].some(k=>env[k]?.trim()))issues.push('Missing destination account')
    if(Boolean(env.TELEGRAM_TOKEN)!==Boolean(env.TELEGRAM_CHAT_ID))issues.push('Incomplete Telegram settings')
  }
  return issues
}

export function mediaCheck(env){
  try{
    const codecs=execFileSync(env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-encoders'],{encoding:'utf8',windowsHide:true,timeout:10000})
    return ['libx264','aac','libmp3lame','mjpeg'].filter(x=>!codecs.includes(' '+x+' ')).map(x=>'Missing FFmpeg encoder '+x)
  }catch{return ['FFmpeg unavailable']}
}

