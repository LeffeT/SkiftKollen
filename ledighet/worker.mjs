const dayMs = 86400000
function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day)
}
export default {
  async fetch(request, env) {
    const origin = 'https://leffet.github.io'
    const headers = {
      'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Headers':'Authorization, Content-Type',
      'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Cache-Control':'no-store'
    }
    const fail = status => new Response(null,{status,headers})
    if (request.headers.get('Origin') !== origin) return fail(403)
    if (request.method === 'OPTIONS') return fail(204)
    if (request.method !== 'POST') return fail(405)
    if (!env.LAGKOD || env.LAGKOD.length < 11 ||
        request.headers.get('Authorization') !== 'Bearer '+env.LAGKOD) return fail(401)
    const body = await request.json().catch(()=>null)
    if (body?.action === 'group') {
      const {team, date, shift} = body
      if (![1,2].includes(team) || !validDay(date)) return fail(400)
      const sql = env.DB
      const statements = [sql.prepare(`CREATE TABLE IF NOT EXISTS group_shifts (
        team INTEGER PRIMARY KEY, day TEXT NOT NULL, payload TEXT NOT NULL, revision TEXT NOT NULL
      )`)]
      if (shift !== undefined) {
        const {start,lengthMin,minutes,rest,names} = shift || {}
        if (typeof start !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)
            || ![420,450,480,600,720].includes(lengthMin)
            || !Number.isInteger(minutes) || minutes<1 || minutes>720
            || !Number.isInteger(rest) || rest<0 || rest>1440
            || !Array.isArray(names) || !names.length || names.length>40
            || names.some(n=>typeof n!=='string' || n.length>45 || n!==n.trim())
            || new Set(names.filter(Boolean)).size!==names.filter(Boolean).length) return fail(400)
        statements.push(sql.prepare(`INSERT OR REPLACE INTO group_shifts(team,day,payload,revision)
          VALUES(?,?,?,?)`).bind(team,date,JSON.stringify({start,lengthMin,minutes,rest,names}),crypto.randomUUID()))
      }
      statements.push(sql.prepare('SELECT day,payload,revision FROM group_shifts WHERE team=?').bind(team))
      const results = await sql.batch(statements)
      const row = results.at(-1).results[0]
      return Response.json({group:row ? {date:row.day,shift:JSON.parse(row.payload),revision:row.revision} : null},{headers})
    }
    if (!validDay(body?.start)) return fail(400)
    const {start,day,team,name,remove} = body
    const end = new Date(Date.parse(start)+6*dayMs).toISOString().slice(0,10)
    const statements = []
    if (remove) {
      if (typeof remove !== 'string') return fail(400)
      statements.push(env.DB.prepare('DELETE FROM leave_days WHERE id=? AND day BETWEEN ? AND ?').bind(remove,start,end))
    } else if (name !== undefined) {
      if (!validDay(day) || day < start || day > end || ![1,2].includes(team)
          || typeof name !== 'string' || !name.trim() || name.length > 40) return fail(400)
      statements.push(env.DB.prepare('INSERT OR IGNORE INTO leave_days(id,day,team,name,normalized) VALUES (?,?,?,?,?)')
        .bind(crypto.randomUUID(),day,team,name.trim(),name.trim().normalize().toLocaleLowerCase('sv')))
    }
    statements.push(env.DB.prepare('SELECT id,day,team,name FROM leave_days WHERE day BETWEEN ? AND ? ORDER BY day,team,name').bind(start,end))
    const result = await env.DB.batch(statements)
    return Response.json(result.at(-1).results,{headers})
  }
}
