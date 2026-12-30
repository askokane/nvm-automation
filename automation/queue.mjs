import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'

export function queue(path, execute) {
  const db = new DatabaseSync(path)
  // Keep the lock separate so operators can still inspect the jobs database.
  const lock = new DatabaseSync(path===':memory:'?path:path+'.lock')
  try { lock.exec('PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE') }
  catch { lock.close(); db.close(); throw Error('Queue is already in use or cannot be locked') }
  db.exec(`CREATE TABLE IF NOT EXISTS jobs(
    id TEXT PRIMARY KEY, source TEXT UNIQUE, state TEXT);
    CREATE TABLE IF NOT EXISTS history(
    id TEXT, time INTEGER, stage TEXT, result TEXT)`)
  const read = id => JSON.parse(db.prepare('SELECT state FROM jobs WHERE id=?').get(id)?.state ?? 'null')
  function save(j, result, stage=j.steps[0] ?? 'done') {
    db.exec('BEGIN')
    try {
      db.prepare('UPDATE jobs SET state=? WHERE id=?').run(JSON.stringify(j), j.id)
      db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(j.id, Date.now(), stage, result)
      db.exec('COMMIT')
    } catch(e) { db.exec('ROLLBACK'); throw e }
    return j
  }
  let busy = false
  return {
    read,
    recent(limit=50) {
      return db.prepare('SELECT state FROM jobs ORDER BY rowid DESC LIMIT ?').all(limit).map(row=>JSON.parse(row.state))
    },
    add(input,source=input.fileId) {
      if (!/^[\w-]{5,150}$/.test(input.fileId ?? '') || typeof input.fileId !== 'string') throw Error('Invalid Drive ID')
      const j = {id:randomUUID(), input, steps:['validate','download','caption','check','upload','verify'],
        status:'ready', due:0, attempts:0, posts:{}}
      db.prepare('INSERT OR IGNORE INTO jobs VALUES(?,?,?)').run(j.id,source,JSON.stringify(j))
      return JSON.parse(db.prepare('SELECT state FROM jobs WHERE source=?').get(source).state)
    },
    resume(id,input) {
      const j = read(id)
      if (j?.status !== 'paused') throw Error('Job must be paused')
      if (input) {
        if (Object.keys(j.posts).length || input.fileId !== j.input.fileId) throw Error('Cannot replace source or submitted job')
        j.input=input
        j.steps=['validate','download','caption','check','upload','verify']
        delete j.url
      }
      return save({...j,status:'ready',due:0,attempts:0,error:null},'resumed')
    },
    async tick(now=Date.now()) {
      if (busy) return {status:'busy'}
      const row=db.prepare(`SELECT state FROM jobs WHERE json_extract(state,'$.status')='ready'
        AND json_extract(state,'$.due')<=? ORDER BY json_extract(state,'$.due'),rowid LIMIT 1`).get(now)
      if (!row) return {status:'idle'}
      busy=true
      try {
        const j=JSON.parse(row.state), step=j.steps[0], submitting=step.startsWith('publish:')
        // A lost POST response requires reconciliation before another submission.
        if (submitting) {
          j.keys??={}
          j.keys[step]??=randomUUID()
          save({...j,status:'uncertain',error:'Check Zernio before proceeding'},'sending')
        }
        let patch
        try { patch=await execute(step,structuredClone(j)) }
        catch(e) {
          j.error=e.message
          j.attempts++
          j.status=submitting && !e.rejected ? 'uncertain' :
            e.retry && j.attempts<5 ? 'ready' : 'paused'
          j.due=now+30000*2**(j.attempts-1)
          return save(j,j.status+' '+j.error)
        }
        const {pending, ...output}=patch
        Object.assign(j,output,{attempts:0,error:null,due:now+(pending?60000:0)})
        if (pending) {
          j.steps.push(j.steps.shift())
          const platform=step.split(':')[1]
          j.polls??={}
          j.polls[platform]=(j.polls[platform]||0)+1
          if(j.polls[platform]>=60){
            j.status='paused'
            j.error='Still pending after 60 checks: '+platform
            j.polls[platform]=0
          }
        } else j.steps.shift()
        if (!j.steps.length) j.status='done'
        return save(j,j.error|| (pending?'waiting':'success'),step)
      } finally { busy=false }
    },
    close:()=>{db.close();lock.close()}
  }
}

