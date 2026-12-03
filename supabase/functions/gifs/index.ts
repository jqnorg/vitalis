// GIFs para el chat de Vitalis (el dueño, 3/12/2026: "quiero poder enviar gifs de tenor al chat").
// Google apagó la API de Tenor el 30/06/2026: la búsqueda va por Klipy (lo que usan Discord, Ghost y otros), con la clave en el
// secreto KLIPY_KEY de esta función (no llega al navegador). Los links que se pegan (tenor.com, giphy.com, klipy.com) se resuelven
// leyendo la página: Tenor sigue sirviendo sus GIFs aunque no tenga API.
//   POST {q?, page?}  → {items:[{id, t, p:{u,w,h}, g:{u,w,h}}], next}   (sin q: los del momento)   ·  sin clave: {nokey:true}
//   POST {url}        → {g:{u,w,h}}  ·  {error}
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// de dónde puede venir un GIF del chat (lo mismo valida msg_guard en la base)
export const MEDIA_OK = /^https:\/\/((media\d?|c)\.tenor\.com|(media\d?|i)\.giphy\.com|static\.klipy\.com)\/[A-Za-z0-9._~%/+=-]{1,255}$/;
const PAGE_OK = /^https:\/\/(www\.)?(tenor\.com|giphy\.com|klipy\.com)\/[^\s]{1,400}$/i;
type M = { u: string; w: number; h: number };
const med = (x: any): M | null =>
  x && typeof x.url === 'string' && MEDIA_OK.test(x.url) && +x.width > 0 && +x.height > 0 ? { u: x.url, w: +x.width, h: +x.height } : null;

// Tenor: el GIF chico (tinygif, 220 px de ancho) en vez del grande: el chat carga rápido
export function tenorTiny(u: string) {
  const m = u.match(/^https:\/\/media\d?\.tenor\.com\/(?:m\/)?([A-Za-z0-9_-]{11})AAAA[A-Za-z0-9]\/([^/?#]+\.gif)$/);
  return m ? `https://media.tenor.com/${m[1]}AAAAM/${m[2]}` : u;
}

// la página de un GIF: la imagen de og:/twitter: y su tamaño
export function fromPage(html: string): M | null {
  const meta = (k: string) => {
    const r = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)["']`, 'i').exec(html) ||
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, 'i').exec(html);
    return r ? r[1].replace(/&amp;/g, '&') : '';
  };
  const cands = [meta('og:image'), meta('twitter:image'), meta('og:image:secure_url')].filter((u) => /\.gif(\?|$)/i.test(u));
  let u = cands.find((x) => MEDIA_OK.test(x.split('?')[0])) || '';
  if (!u) { // si no está en los meta, el primer .gif de un host conocido
    const m = html.match(/https:\/\/((media\d?|c)\.tenor\.com|(media\d?|i)\.giphy\.com|static\.klipy\.com)\/[A-Za-z0-9._~%/+=-]+\.gif/);
    u = m ? m[0] : '';
  }
  if (!u) return null;
  u = u.split('?')[0];
  const w = +(meta('og:image:width') || meta('twitter:player:width') || meta('twitter:image:width')) || 0;
  const h = +(meta('og:image:height') || meta('twitter:player:height') || meta('twitter:image:height')) || 0;
  return { u: tenorTiny(u), w, h };
}

async function customer(req: Request) { // un número fijo por persona, sin mandar quién es
  try {
    const t = (req.headers.get('authorization') || '').split('.')[1] || '';
    const sub = JSON.parse(atob(t.replace(/-/g, '+').replace(/_/g, '/'))).sub || 'anon';
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vitalis:' + sub));
    return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return 'anon'; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });
  let b: any = {};
  try { b = await req.json(); } catch { /* sin cuerpo: los del momento */ }
  try {
    if (typeof b.url === 'string') { // un link pegado
      const url = b.url.trim();
      if (MEDIA_OK.test(url.split('?')[0])) return json({ g: { u: tenorTiny(url.split('?')[0]), w: 0, h: 0 } });
      if (!PAGE_OK.test(url)) return json({ error: 'no es un link de tenor.com, giphy.com o klipy.com' }, 400);
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Vitalis)', accept: 'text/html,image/gif' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
      if (!r.ok) return json({ error: 'no se pudo abrir el link' }, 502);
      const fin = r.url.split('?')[0];
      if (/^image\//.test(r.headers.get('content-type') || '') && MEDIA_OK.test(fin)) { await r.body?.cancel(); return json({ g: { u: tenorTiny(fin), w: 0, h: 0 } }); }
      const g = fromPage((await r.text()).slice(0, 600000));
      return g ? json({ g }) : json({ error: 'no encontré el GIF en ese link' }, 404);
    }
    const key = Deno.env.get('KLIPY_KEY');
    if (!key) return json({ nokey: true });
    const q = String(b.q || '').trim().slice(0, 80), page = Math.max(1, Math.min(20, +b.page || 1));
    const p = new URLSearchParams({ page: String(page), per_page: '24', customer_id: await customer(req), locale: 'es', content_filter: 'medium' });
    if (q) p.set('q', q);
    const r = await fetch(`https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/${q ? 'search' : 'trending'}?${p}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) { console.error('gifs: klipy', r.status); return json({ error: 'Klipy respondió ' + r.status }, 502); }
    const d = (await r.json())?.data || {};
    const items = (d.data || []).filter((x: any) => x && x.type !== 'ad' && x.file).map((x: any) => {
      const f = x.file, p_ = med(f.sm?.webp) || med(f.sm?.gif) || med(f.xs?.gif), g = med(f.md?.gif) || med(f.sm?.gif) || med(f.hd?.gif);
      return p_ && g ? { id: String(x.slug || x.id), t: String(x.title || '').slice(0, 80), p: p_, g } : null;
    }).filter(Boolean);
    return json({ items, next: d.has_next ? page + 1 : 0 });
  } catch (e) {
    console.error('gifs:', (e as Error).message);
    return json({ error: (e as Error).message }, 502);
  }
});
