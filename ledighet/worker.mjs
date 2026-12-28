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
