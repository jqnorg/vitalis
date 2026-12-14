// Filtrar preguntando (el dueño, 14/12/2026: "una IA a la que preguntarle qué filtrar"; eligió la opción A).
// Recibe la pregunta y lo que se puede elegir en Ventas (marcas, afiliadores, campañas, países y los nombres de la mesa) y devuelve
// solo el filtro, que Vitalis vuelve a revisar contra esas listas antes de usarlo. A Anthropic va la pregunta y esas listas:
// nunca clientes, IDs ni ventas. La clave, en el secreto ANTHROPIC_API_KEY de esta función (no llega al navegador).
//   POST {q, hoy:'AAAA-MM-DD', opc:{marcas, afs, camps, paises, gente}}  →  {f:{periodo, desde, hasta, marca, afiliador, campana, pais, tipo, quien}}
//   sin clave: {nokey:true}  ·  si no se pudo: {error} (la app usa entonces su lector sin IA)
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const PERIODOS = ['', 'hoy', 'ayer', 'sem', 'semp', 'd7', 'mes', 'mesp', 'd30', 'fechas'];
const S = { type: 'string' };
const SCHEMA = {
  type: 'object',
  properties: {
    periodo: { type: 'string', enum: PERIODOS },
    desde: S, hasta: S, marca: S, afiliador: S, campana: S, pais: S,
    tipo: { type: 'string', enum: ['', 'late', 'new'] },
    quien: S,
  },
  required: ['periodo', 'desde', 'hasta', 'marca', 'afiliador', 'campana', 'pais', 'tipo', 'quien'],
  additionalProperties: false,
};
const SYSTEM = `Traducís preguntas de agentes de ventas (español rioplatense) a un filtro de la pantalla Ventas de Vitalis.
Devolvé solo el filtro. Cada campo vacío ("") si la pregunta no lo pide.
- periodo: hoy · ayer · sem (esta semana) · semp (la semana pasada) · d7 (últimos 7 días) · mes (este mes) · mesp (el mes pasado) · d30 (últimos 30 días) · fechas (otras fechas: completá desde y hasta como AAAA-MM-DD, o AAAA-MM para un mes entero). Sin período: "".
- marca, afiliador, campana, pais: copiá exactamente un valor de la lista que te paso. Si no está en la lista, "".
- tipo: "late" (el depósito cayó otro día que el registro), "new" (mismo día), o "".
- quien: "me" (lo mío: mis, yo, mías), "all" (la mesa, todos, el equipo) o exactamente un nombre de la lista de gente. Si no se dice, "".
No inventes valores.`;

const list = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, n);

export function armar(b: any) {
  const q = String(b?.q ?? '').replace(/\d{4,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200); // los números largos (IDs) no salen
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(b?.hoy) ? b.hoy : new Date().toISOString().slice(0, 10);
  const o = b?.opc || {};
  const L = { marcas: list(o.marcas, 20), afiliadores: list(o.afs, 200), campanas: list(o.camps, 300), paises: list(o.paises, 40), gente: list(o.gente, 40) };
  const user = `Hoy es ${hoy}.\n` + Object.entries(L).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n') + `\n\nPregunta: ${q}`;
  return { q, user };
}

// solo alguien de una mesa, activo (no basta con la clave pública): su perfil, leído con su propia sesión
async function activo(req: Request) {
  try {
    const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_ANON_KEY');
    const auth = req.headers.get('authorization') || '';
    if (!url || !key || !auth) return false;
    const u = await fetch(`${url}/auth/v1/user`, { headers: { authorization: auth, apikey: key }, signal: AbortSignal.timeout(4000) });
    if (!u.ok) return false;
    const id = (await u.json())?.id;
    if (!id) return false;
    const r = await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(id)}&select=active,team_id`, { headers: { authorization: auth, apikey: key }, signal: AbortSignal.timeout(4000) });
    const p = r.ok ? (await r.json())[0] : null;
    return !!(p && p.active && p.team_id);
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });
  if (req.method !== 'POST') return json({ error: 'solo POST' }, 405);
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ nokey: true });
  if (!(await activo(req))) return json({ error: 'sin permiso' }, 403);
  let b: any = {};
  try { b = await req.json(); } catch { return json({ error: 'sin pregunta' }, 400); }
  const { q, user } = armar(b);
  if (q.length < 2) return json({ error: 'sin pregunta' }, 400);
  try {
    const client = new Anthropic({ timeout: 7000, maxRetries: 0 }); // el navegador espera 10 s
    const r = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 2048,
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    } as any);
    if (r.stop_reason !== 'end_turn') return json({ error: 'no entendí (' + r.stop_reason + ')' }, 422);
    const t = r.content.find((c: any) => c.type === 'text') as any;
    const f = JSON.parse(t?.text || '{}');
    console.log('filtros-ia', r.usage?.input_tokens, r.usage?.output_tokens);
    return json({ f });
  } catch (e) {
    console.error('filtros-ia:', e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : (e as Error).message);
    return json({ error: 'no se pudo preguntar' }, 502);
  }
});
