import {validateConfig,mediaCheck} from './config.mjs'
import {readFileSync} from 'node:fs'
process.chdir(import.meta.dirname)
const issues=await validateConfig({...process.env,MODE:'live'})
issues.push(...mediaCheck(process.env))
if(!process.env.OPENAI_API_KEY)issues.push('Missing OPENAI_API_KEY for AI captions')
if(!process.env.TELEGRAM_TOKEN)issues.push('Telegram alerts disabled')
const workflow=JSON.parse(readFileSync('nvm.json'))
if(workflow.nodes.some(n=>n.parameters.url && new URL(n.parameters.url).port!==(process.env.PORT||'8787')))
  issues.push('Workflow URL ports differ from worker PORT')
if(issues.length){
  console.error(issues.join('\n'))
  process.exitCode=1
}else console.log('Local configuration passed. Verify credentials and n8n separately.')
