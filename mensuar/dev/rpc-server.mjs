// Servidor local que imita a rota /rest/v1/rpc/<função> do Supabase (PostgREST),
// usado só para desenvolvimento e testes. Não vai para produção.
//   DATABASE_URL=postgres://postgres@localhost:5499/mensuar node dev/rpc-server.mjs
import http from 'node:http'
import pg from 'pg'

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@%2Ftmp:5499/mensuar' })
const PORT = Number(process.env.PORT || 54321)

async function argTypes(fn) {
  const { rows } = await pool.query(
    `select unnest(proargnames) as name, unnest(proargtypes::regtype[]::text[]) as type
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = $1`, [fn])
  return rows
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  })
  res.end(JSON.stringify(body))
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, null)
  const m = req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)
  if (!m || req.method !== 'POST') return send(res, 404, { message: 'not found' })
  let body = ''
  for await (const chunk of req) body += chunk
  try {
    const args = body ? JSON.parse(body) : {}
    const types = await argTypes(m[1])
    if (!types.length) return send(res, 404, { message: 'function not found' })
    const names = Object.keys(args)
    const parts = names.map((k, i) => {
      const t = types.find((x) => x.name === k)
      if (!t) throw Object.assign(new Error(`unknown arg ${k}`), { code: 'PGRST' })
      return `${k} => $${i + 1}::${t.type}`
    })
    const values = names.map((k) => {
      const v = args[k]
      return v !== null && typeof v === 'object' ? JSON.stringify(v) : v
    })
    const { rows } = await pool.query(`select public.${m[1]}(${parts.join(', ')}) as r`, values)
    send(res, 200, rows[0].r)
  } catch (e) {
    send(res, 400, { code: e.code || null, message: e.message, details: null, hint: null })
  }
}).listen(PORT, () => console.log(`RPC dev server em http://localhost:${PORT}`))
