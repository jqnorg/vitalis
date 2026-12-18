// Vitalis — service worker
// · Agenda: recibe los contactos de Vitalis y, a la hora, avisa.
// · CRM: pasa a Vitalis las ventas (solas, por Sales Rep, para el team leader) y todos los clientes que se ven (con su status);
//   una sola pestaña (la que elegís con el botón) se actualiza cada 10 s y avisa cuando entra un cliente en "new".
// Los avisos son:
//   · tarjeta en la pestaña que estés mirando (o una ventanita si esa pestaña no se puede usar)
//   · sonido
//   · notificación del sistema (si Windows/Mac la deja pasar)

const MAX_LATE = 6 * 3600e3; // al sincronizar, los vencidos hace más de 6 h no se avisan
const z = (n) => String(n).padStart(2, '0');
const hm = (ms) => { const d = new Date(ms); return `${z(d.getHours())}:${z(d.getMinutes())}`; };
const keyOf = (it) => it.k + '@' + it.due;

async function state() {
  const s = await chrome.storage.local.get(['items', 'fired', 'url', 'lastSync', 'cmds', 'importQ', 'leadQ', 'leadIds', 'crmQ']);
  return { items: s.items || [], fired: s.fired || {}, url: s.url || null, lastSync: s.lastSync || 0, cmds: s.cmds || [], importQ: s.importQ || [], leadQ: s.leadQ || [], leadIds: s.leadIds || [], crmQ: s.crmQ || [] };
}
const nrm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // igual que en Vitalis
const leadKey = (c) => nrm(c.id ? String(c.id).replace(/\s+/g, ' ').trim().slice(0, 60) : 'n:' + nrm(c.name));
const ymdLocal = () => { const d = new Date(); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const sess = {
  async get(k, d) { const s = await chrome.storage.session.get(k); return s[k] ?? d; },
  set(k, v) { return chrome.storage.session.set({ [k]: v }); },
};

/* ---------- modo prueba: la extensión sola, sin Vitalis (vTL y vAgente) ----------
   El zip de prueba trae prueba.json {role, url, key}: todo va directo a la base con el código de la mesa y el nombre (como aparece en el CRM).
   Solo lee el CRM: los news (New y Talking), las llamadas (Omega/Gizat/Voiso/VoiceSpin) y la info de la campaña. Nada de Vitalis ni snippets.
   La agenda de la prueba (15/12/2026) vive solo en este Chrome (`items` con k 'tr:<ID>', las mismas alarmas y tarjetas que la de Vitalis). */
let TRIAL = null;
const trialReady = fetch(chrome.runtime.getURL('prueba.json')).then((r) => (r.ok ? r.json() : null)).then((c) => { TRIAL = c && c.url && c.key ? { role: c.role === 'tl' ? 'tl' : 'agent', url: String(c.url).replace(/\/$/, ''), key: c.key } : null; return TRIAL; }).catch(() => null);
const trialCfg = () => trialReady;
const trialMe = async () => (await chrome.storage.local.get('trial')).trial || null; // {code, name, role, desk}
async function rpc(fn, args) { // una función de la base, con la clave pública (el código de la mesa es la llave)
  const T = await trialCfg(); if (!T) throw new Error('sin prueba');
  const r = await fetch(`${T.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: T.key, Authorization: 'Bearer ' + T.key }, body: JSON.stringify(args || {}) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function trialJoin(code, name) {
  const T = await trialCfg(); if (!T) return { ok: false, err: 'Esta no es la extensión de prueba' };
  let r; try { r = await rpc('trial_join', { code: String(code || '').trim().toUpperCase(), nm: String(name || '').trim(), rl: T.role, device: navigator.userAgent.slice(0, 80) }); } catch (e) { return { ok: false, err: 'No pude hablar con la base: ¿hay internet?' }; }
  if (!r || !r.ok) return r || { ok: false, err: 'No pude entrar' };
  const trial = { code: r.code, name: r.name, role: r.role, desk: r.desk, at: Date.now() };
  await chrome.storage.local.set({ trial, me: r.name, desk: { role: r.role === 'tl' ? 'leader' : 'agent', trial: 1, me: '', members: [] } });
  trialBoardTick(true);
  return { ok: true, trial };
}
async function trialOut() { await chrome.storage.local.remove(['trial', 'me', 'desk', 'watches']); await mut((st) => ({ items: st.items.filter((x) => !x.trial) })); for (const a of await chrome.alarms.getAll()) if (/^[ps]:tr:/.test(a.name)) await chrome.alarms.clear(a.name); /* la agenda del que sale no le suena al que entra */ await sess.set('trialBoard', null); await sess.set('trialCur', null); await dockSet({ off: 1 }); }
// la entrega en modo prueba: la cola de clientes del CRM va a la base (trial_seen) en vez de a Vitalis
const trialRow = ({ k, sig, ...r }) => r;
async function trialDeliver() {
  const me = await trialMe(); if (!me) return false;
  for (let round = 0; round < 10; round++) {
    const crmQ = await crmQGet(); if (!crmQ.length) return true;
    const part = crmQ.slice(0, 500);
    await lock('tcl', async () => { // lo que sé de cada cliente visto (campaña, afiliador, país): para la ficha
      const all = await sess.get('trialCl', {});
      for (const r of part) if (!r.ln && r.id) all[r.id] = { name: '', country: r.country, aff: r.aff, camp: r.camp, agent: r.agent, status: r.status, reg: r.reg, at: Date.now() };
      const ks = Object.keys(all); if (ks.length > 4000) for (const k of ks.sort((a, b) => all[a].at - all[b].at).slice(0, ks.length - 4000)) delete all[k];
      await sess.set('trialCl', all);
    });
    let r; try { r = await rpc('trial_seen', { code: me.code, nm: me.name, rows: part.map(trialRow) }); } catch (e) { return false; }
    if (!r || !r.ok) { if (r && /no existe/.test(r.err || '')) await seenDone(part.map((x) => x.k)); return false; }
    await seenDone(part.map((x) => x.k));
    if (Array.isArray(r.fresh) && r.fresh.length && me.role !== 'tl') await trialFresh(r.fresh);
    if (r.new || r.changed) trialBoardTick();
  }
  return true;
}
async function trialFresh(fresh) { // un new mío que vio otra pestaña (la del team leader): avisar como si lo hubiera visto yo
  const now = Date.now(), shown = new Set((await liveNow()).map((x) => x.k));
  for (const c of fresh.filter((c) => !shown.has('crm:id:' + c.id)).slice(0, 5)) {
    if (!(await newOnce(c.id))) continue;
    await alertCard({ k: 'crm:id:' + c.id, kind: 'crm', title: 'Lead new: llamalo ya', id: c.id, kw: '', meta: [c.country, 'entró ' + hm(now)].filter(Boolean).join(' · '), btns: [['crm', 'Ver en el CRM', 1], ['close', 'Ok']] }, 'crm', `Lead new: ${c.id}`, [c.country].filter(Boolean).join(' · '));
  }
}
// el tablero de la mesa (cada 30 s): el team leader recibe aviso por cada New sin llamar a los 5 min; el agente ve su siguiente new y sus números
const TR_SLOW = 5;
// el team leader de Vitalis (como en la prueba, lo pidió el dueño el 27/11/2026): una tarjeta urgente por cada New sin gestionar a los 5 min
// (`wait` lo calcula Vitalis y ya descuenta al agente que tiene otro en Talking); se cierra sola cuando lo gestionan
// mis avisos del team leader (17/12/2026, desde Ajustes de Vitalis, viajan en board.av y board.ev): cada new, a los cuántos minutos el new sin
// gestionar (0 = nunca), FTDs, agendas vencidas y descansos pasados (board.ev), con o sin sonido y una franja de no molestar. Sin board.av (modo prueba), lo de siempre.
const nqOn = (nq) => { if (!/^\d\d:\d\d-\d\d:\d\d$/.test(nq || '')) return false; const [a, b] = nq.split('-').map((t) => +t.slice(0, 2) * 60 + +t.slice(3, 5)), d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return a <= b ? m >= a && m < b : m >= a || m < b; };
const TLEV = { ftd: 'FTD de la mesa', agenda: 'Agenda vencida', rest: 'Descanso pasado' };
async function tlCards(b) { // una sola vez por cliente: cerrada con "Ok", no vuelve (antes volvía con cada tablero, cada 30 s: "la notificación se sigue spameando", el dueño)
  const av = b.av || null, slow = av ? +av.min || 0 : TR_SLOW, quiet = !!av && nqOn(av.nq), tone = av && !av.snd ? '' : 'crm', sys = (t, m) => (tone ? [t, m] : []);
  const late = slow ? (b.news || []).filter((x) => !x.talking && x.min >= slow && (av ? !x.hold : x.wait)) : [], lateK = new Set(late.map((x) => 'crm:tl:' + x.id)), shown = new Set((await liveNow()).map((x) => x.k));
  const done = (await chrome.storage.local.get('tlDone')).tlDone || {}; let ch = false; // en local: sobrevive al reinicio de Chrome y de la extensión
  const fresh = quiet ? [] : late.filter((x) => !shown.has('crm:tl:' + x.id) && !done['crm:tl:' + x.id]);
  if (fresh.length >= 3) { // varios a la vez: una sola tarjeta con todos (1/12/2026, menos ruido para el team leader)
    for (const x of fresh) done['crm:tl:' + x.id] = Date.now(); ch = true;
    const L = fresh.slice(0, 6).map((x) => `${x.id} (${x.agent || 'sin agente'})`).join(' · ') + (fresh.length > 6 ? ` y ${fresh.length - 6} más` : '');
    await alertCard({ k: 'crm:tl:varios', kind: 'crm', lvl: 'urg', title: `${fresh.length} news sin gestionar`, id: '', kw: L, meta: `hace más de ${slow} min`, btns: [['close', 'Ok', 1]] }, tone, ...sys(`${fresh.length} news sin gestionar`, L));
  }
  for (const x of (fresh.length >= 3 ? [] : fresh).slice(0, 6)) {
    done['crm:tl:' + x.id] = Date.now(); ch = true;
    await alertCard({ k: 'crm:tl:' + x.id, kind: 'crm', lvl: 'urg', title: 'New sin gestionar', id: x.id, kw: x.agent || 'sin agente', meta: `hace ${trMin(x.min)}${x.country ? ' · ' + x.country : ''}`, btns: [['crm', 'Ver en el CRM', 1], ['close', 'Ok']] }, tone, ...sys(`New sin gestionar: ${x.id}`, `${x.agent || 'sin agente'} · hace ${trMin(x.min)}`));
  }
  for (const k of shown) if (k.startsWith('crm:tl:') && k !== 'crm:tl:varios' && !lateK.has(k)) await dismiss(k);
  if (!late.length && shown.has('crm:tl:varios')) await dismiss('crm:tl:varios');
  if (av && av.nw && !quiet) { // cada new que entra (Gonzalo Gu): los que llegaron hace 5 min o menos, una vez cada uno
    const nw = (b.news || []).filter((x) => !x.talking && x.min <= 5 && !done['crm:tlnw:' + x.id]);
    for (const x of nw) { done['crm:tlnw:' + x.id] = Date.now(); ch = true; }
    if (nw.length >= 3) await alertCard({ k: 'crm:tlnw:varios', kind: 'crm', title: `entraron ${nw.length} news`, id: '', kw: nw.slice(0, 6).map((x) => `${x.id} (${x.agent || 'sin agente'})`).join(' · '), meta: 'recién entrados', btns: [['close', 'Ok', 1]] }, tone, ...sys(`${nw.length} news nuevos`, ''));
    else for (const x of nw) await alertCard({ k: 'crm:tlnw:' + x.id, kind: 'crm', title: 'Entró un new', id: x.id, kw: x.agent || 'sin agente', meta: [x.country, 'hace ' + trMin(x.min)].filter(Boolean).join(' · '), btns: [['crm', 'Ver en el CRM', 1], ['close', 'Ok']] }, tone, ...sys(`Entró un new: ${x.id}`, x.agent || 'sin agente'));
  }
  { const open = new Set((b.news || []).filter((x) => !x.talking).map((x) => 'crm:tlnw:' + x.id)); // se van solas cuando lo gestionan
    for (const k of shown) if (k.startsWith('crm:tlnw:') && k !== 'crm:tlnw:varios' && !open.has(k)) await dismiss(k);
    if (!open.size && shown.has('crm:tlnw:varios')) await dismiss('crm:tlnw:varios'); }
  if (av) { // FTDs, agendas vencidas y descansos pasados: una vez cada uno; agenda y descanso se van solos cuando se resuelven
    const evK = new Set((b.ev || []).map((e) => 'crm:tlev:' + e.k));
    for (const e of quiet ? [] : (b.ev || []).filter((e) => !done['crm:tlev:' + e.k] && !shown.has('crm:tlev:' + e.k)).slice(0, 6)) {
      const k = 'crm:tlev:' + e.k; done[k] = Date.now(); ch = true;
      await alertCard({ k, kind: 'crm', title: TLEV[e.kind] || 'Aviso', id: e.id || '', kw: e.t || '', meta: '', btns: [['close', 'Ok', 1]] }, tone, ...sys(TLEV[e.kind] || 'Aviso', e.t || ''));
    }
    for (const k of shown) if (k.startsWith('crm:tlev:') && !k.startsWith('crm:tlev:ftd:') && !evK.has(k)) await dismiss(k);
  }
  for (const k in done) if (Date.now() - done[k] > 12 * 36e5) { delete done[k]; ch = true; } // un cliente avisa una sola vez en 12 h, aunque entre y salga de la lista (30/11/2026: "está cayendo sin cesar", el dueño)
  if (ch) await chrome.storage.local.set({ tlDone: done });
}
let trialTicking = false, trialAgain = false;
async function trialBoardTick(force) {
  if (trialTicking) { trialAgain = true; return; } trialTicking = true; trialAgain = false;
  try {
    const me = await trialMe(); if (!me) return;
    let b; try { b = await rpc('trial_board', { code: me.code }); } catch (e) { return; }
    if (!b || !b.ok) return;
    await sess.set('trialBoard', { ...b, at: Date.now() });
    if (b.hours && +b.hours.to > +b.hours.from) { // el horario de la mesa de prueba (15/12/2026): fuera de él no se toca el CRM
      const { desk } = await chrome.storage.local.get('desk'), h = { from: +b.hours.from, to: +b.hours.to };
      if (desk && (!desk.hours || desk.hours.from !== h.from || desk.hours.to !== h.to)) await chrome.storage.local.set({ desk: { ...desk, hours: h } });
    }
    // el team leader: lo mismo que en Vitalis (tlCards): una vez por lead (cerrada con Ok no vuelve cada 30 s), varios juntos en una, sin nombres
    if (me.role === 'tl') await tlCards({ news: (b.news || []).map((x) => ({ id: x.id, agent: x.agent, country: x.country, min: x.min, talking: x.talking, wait: !x.called })) });
    else {
      // un new mío que entró hace poco y nadie me avisó (lo vio primero otra pestaña, la del team leader o una que no es la mía): aviso igual
      const low = (s) => String(s || '').trim().toLowerCase(), now = Date.now();
      const nu = (b.news || []).filter((x) => low(x.agent) === low(me.name) && !x.talking && !x.called && x.since && now - new Date(x.since) < 20 * 6e4);
      if (nu.length) await trialFresh(nu.map((x) => ({ id: x.id, country: x.country })));
      await trialNoWatch();
    }
    await trialDockPush();
  } finally { trialTicking = false; if (trialAgain) setTimeout(() => trialBoardTick(), 500); }
}
const trMin = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${z(m % 60)}` : `${Math.round(m / 1440)} días`);
async function trialCurrent(id, name, info) { // el cliente abierto en el CRM: lo que sé de él y la info de su campaña
  const me = await trialMe(); if (!me) return dockSet({ off: 1 });
  if (info && me.role !== 'tl') trialAlm(id, info).catch(() => {});
  const cl = { id, name: name || '', ...((await sess.get('trialCl', {}))[id] || {}) };
  try {
    const r = await rpc('trial_camp', { code: me.code, aff_: cl.aff || null, camp_: cl.camp || null, country_: cl.country || null, cid_: id });
    if (r && r.ok) { if (r.cl) for (const k of ['name', 'country', 'aff', 'camp', 'agent', 'status', 'reg', 'called']) if (r.cl[k] != null && !cl[k]) cl[k] = r.cl[k]; cl.camps = r.camps || []; cl.aff = cl.aff || r.aff || ''; cl.country = cl.country || r.country || ''; }
  } catch (e) { cl.camps = null; }
  if (!cl.name && name) cl.name = name;
  await sess.set('trialCur', { ...cl, at: Date.now() });
  await trialDockPush();
}
async function trialDockPush() {
  const me = await trialMe(); if (!me) return;
  if (me.role === 'tl') return dockSet({ off: 1 }); // el team leader no gestiona clientes: lo suyo está en el ícono
  const b = await sess.get('trialBoard', null), cur = await sess.get('trialCur', null), low = (s) => String(s || '').trim().toLowerCase();
  const mine = b ? b.news.filter((x) => low(x.agent) === low(me.name) && !x.talking).sort((a, c) => c.min - a.min) : [];
  const st = b ? (b.agents || []).find((a) => low(a.name) === low(me.name)) : null;
  const ag = cur ? ((await state()).items.find((x) => x.k === 'tr:' + cur.id) || null) : null;
  await dockSet({ trial: 1, me: { name: me.name, desk: me.desk }, cl: cur, ag: ag ? { due: ag.due } : null, next: mine.slice(0, 20).map((x) => ({ id: x.id, name: x.name, why: `En New: llamalo ya · hace ${trMin(x.min)}` })), stats: st ? { news: st.news, called: st.called, calls: st.calls, med: st.med, slow: st.slow } : null, inNew: mine.length });
}

// Almendra en la prueba (15/12/2026; el dueño: "¿Querés Almendra en la prueba?" → "Ok", solo avisos con reglas, sin IA): la misma regla
// que almFichaVer en la app (almficha.js): el día de contacto del status (No Answer, NA-2…NA-5, "NA - DAY4") contra los días distintos con
// llamadas en Communications. Avisa solo si está atrasado (se lo llamó más días antes de hoy que lo que dice el status), una vez por lead,
// día y por lo mismo. Nada va a la base.
const ALM_NA_MAX = 5;
const almNaDay = (st) => { st = String(st || '').trim(); if (/^no\s*answer$/i.test(st)) return 1; const m = st.match(/^na\s*-?\s*(?:day\s*)?(\d+)$/i) || st.match(/day\s*(\d+)/i); return m ? +m[1] : 0; };
const almNaTxt = (n) => (n <= 1 ? 'No Answer' : 'NA-' + n);
async function trialAlm(id, info) {
  if ((await chrome.storage.local.get('almOn')).almOn === false) return; // apagada desde el ícono (el dueño, 15/12/2026)
  const st = String(info.st || '').trim(), day = almNaDay(st), k = 'alm:cl:' + String(id).slice(0, 40); if (!day) return;
  const cm = Array.isArray(info.cm) ? info.cm : [];
  const dias = [...new Set(cm.filter((v) => Array.isArray(v) && v[4] !== 'n' && /^\d{4}-\d\d-\d\d/.test(String(v[0]))).map((v) => String(v[0]).slice(0, 10)))];
  if (!dias.length) return;
  const te = dayKey(new Date()), antes = dias.filter((d) => d < te).length, total = antes + (dias.some((d) => d >= te) ? 1 : 0);
  if (!(day < antes && day < ALM_NA_MAX && total <= ALM_NA_MAX)) { if ((await liveNow()).some((x) => x.k === k)) await dismiss(k); return; } // ya lo corrigió
  const said = (await chrome.storage.local.get('almSaid')).almSaid || {}, sig = te + '|' + id + '|' + total + '|' + st;
  if (said[sig]) return;
  for (const x in said) if (!x.startsWith(te)) delete said[x];
  said[sig] = 1; await chrome.storage.local.set({ almSaid: said });
  await alertCard({ k, kind: 'crm', title: 'Almendra · mal codificado', id: 'lead ' + id, kw: `Se lo llamó ${total} ${total === 1 ? 'día distinto' : 'días distintos'} y el status sigue en "${st}": tendría que estar en ${almNaTxt(total)}.`, meta: '', btns: [['close', 'Ok', 1]] }, 'social');
}

// la agenda de la prueba (el dueño, 15/12/2026: "Que también tenga la agenda. Que al tocar la extensión te diga: cuantas llamadas vas y
// una lista con tu agenda"): se agenda desde la mini ficha, avisa a la hora con la misma tarjeta, sonido y notificación que la de Vitalis
// (alertItem) y se ve en el ícono. Solo en este Chrome: no va a la base (son del agente, como la agenda de Vitalis).
// sin una pestaña de news que se actualice no llega ningún aviso: en horario, si el agente entró y no eligió ninguna, se lo recuerdo
// (una vez cada 30 min; antes solo avisaba si se soltaba sola)
async function trialNoWatch() {
  if (Object.keys(await allW()).length || !(await stHours())) return;
  if (!(await chrome.tabs.query({ url: await crmUrls() })).length) return; // sin el CRM abierto todavía, no molesto
  const last = await sess.get('noWatchAt', 0); if (Date.now() - last < 30 * 6e4) return;
  await sess.set('noWatchAt', Date.now());
  await alertCard({ k: 'crm:nowatch', kind: 'crm', title: 'No te puedo avisar de tus news', id: '', kw: 'Elegí tu lista de news: en el CRM, abrí tu lista de news y tocá "Actualizar esta pestaña" en el botón de Vitalis.', meta: hm(Date.now()), btns: [['crm', 'Ir al CRM', 1], ['close', 'Ok']] }, 'social');
}
// un mismo new avisa una sola vez, lo vea mi pestaña o la del team leader (antes podían llegar dos tarjetas del mismo)
function newOnce(id) {
  const k = String(id || '').replace(/\D/g, ''); if (!k) return Promise.resolve(true);
  return lock('nsaid', async () => {
    const m = (await chrome.storage.local.get('newSaid')).newSaid || {}, now = Date.now(); if (m[k] && now - m[k] < 12 * 36e5) return false; // en local: sobrevive al reinicio de Chrome
    m[k] = now; for (const x in m) if (now - m[x] > 12 * 36e5) delete m[x]; await chrome.storage.local.set({ newSaid: m }); return true;
  });
}
async function trialAgendaSet(id, country, due) {
  id = String(id || '').slice(0, 60); if (!id) return { ok: false };
  const k = 'tr:' + id;
  await chrome.alarms.clear('p:' + k); await chrome.alarms.clear('s:' + k);
  if ((await liveNow()).some((x) => x.k === k)) await dismiss(k);
  await mut((st) => ({ items: [...st.items.filter((x) => x.k !== k), ...(due ? [{ k, id, kw: String(country || '').slice(0, 60), due: +due, trial: 1 }] : [])].sort((a, b) => a.due - b.due).slice(-200) }));
  if (due && due > Date.now()) await chrome.alarms.create('p:' + k, { when: +due });
  await trialDockPush();
  return { ok: true };
}
async function trialAgendaCheck() { // por si Chrome perdió una alarma (se reinició, se durmió): lo vencido sin avisar avisa ahora
  const st = await state(), now = Date.now();
  for (const it of st.items) if (it.trial && it.due <= now && now - it.due < MAX_LATE && !st.fired[keyOf(it)]) await alertItem(it);
  for (const it of st.items) if (it.trial && it.due > now && !(await chrome.alarms.get('p:' + it.k))) await chrome.alarms.create('p:' + it.k, { when: it.due });
}

// Lo guardado se lee, se cambia y se vuelve a escribir: si dos cosas lo hacen a la vez, una pisa a la otra.
// Con esto van de a una (por lista): no se pierde un aviso, un cliente en cola ni una llamada.
const locks = {};
function lock(name, fn) { const p = (locks[name] || Promise.resolve()).then(fn); locks[name] = p.catch(() => {}); return p; }
const mut = (fn) => lock('st', async () => { const st = await state(); const upd = await fn(st); if (upd) await chrome.storage.local.set(upd); return st; }); // colas y agenda
const liveNow = async () => (await sess.get('live', [])).filter((x) => !x.exp || x.exp > Date.now()); // los mensajes del chat se van solos
const liveSet = (fn) => lock('live', async () => { const n = fn(await liveNow()); await sess.set('live', n); return n; });

function dayTxt(ms) {
  const d = new Date(ms), t = new Date();
  t.setHours(0, 0, 0, 0);
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  const diff = Math.round((x - t) / 864e5);
  const dd = diff === 0 ? 'hoy' : diff === 1 ? 'mañana' : diff === -1 ? 'ayer' : `${z(d.getDate())}/${z(d.getMonth() + 1)}`;
  return `${dd} ${hm(ms)}`;
}

/* ---------- sonido (documento offscreen) ---------- */
async function playSound(tone = 'agenda') {
  try {
    const has = chrome.offscreen.hasDocument ? await chrome.offscreen.hasDocument()
      : (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;
    if (!has) await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Sonido de los avisos de agenda' });
    await chrome.runtime.sendMessage({ type: 'play', target: 'offscreen', tone });
    return null;
  } catch (e) { return String(e && e.message || e); }
}

/* ---------- tarjeta en la pestaña ---------- */
// Esta función se inyecta en la página: tiene que ser autocontenida.
function ftdOverlay(items) {
  const ID = 'ftd-agenda-overlay';
  // estilo Claro, vivo: tarjeta blanca con un borde grueso de color arriba según la urgencia (rojo, ámbar o azul) y un ícono de trazo según el tipo
  const SEAL = '<svg class="mk" viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="12" fill="#7c5cf5"/><path d="M14 19 23.4 34.6" stroke="#fff" stroke-opacity=".6" stroke-width="8" stroke-linecap="round"/><path d="M23.4 34.6 34.2 13.4" stroke="#fff" stroke-width="8" stroke-linecap="round"/></svg>';
  const IC = {
    campana: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5zM10.5 20.5a1.8 1.8 0 0 0 3 0"/>',
    cliente: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.9-3.7 3.7-5.6 7-5.6s6.1 1.9 7 5.6"/>',
    tareas: '<path d="M9 4.5H7.5A2.5 2.5 0 0 0 5 7v11.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V7a2.5 2.5 0 0 0-2.5-2.5H15"/><rect x="9" y="3" width="6" height="3.2" rx="1.2"/><path d="m9 13.5 2.2 2.2L15.5 11"/>',
    chat: '<path d="M3.5 6.5A2.5 2.5 0 0 1 6 4h8a2.5 2.5 0 0 1 2.5 2.5v5A2.5 2.5 0 0 1 14 14H9.5L6 17v-3a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M19.6 8.6a2.4 2.4 0 0 1 .9 1.9v5a2.5 2.5 0 0 1-2.5 2.5v3l-3.5-3h-3.2a2.5 2.5 0 0 1-2-1"/>',
    banking: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10.5h18M7 15h3"/>',
    alerta: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5M12 17v.1"/>',
    social: '<path d="M6.6 9.5h10.8c.3 4.6-.7 8.5-2.6 10.4-.7.7-1.6 1.1-2.8 1.1s-2.1-.4-2.8-1.1C7.3 18 6.3 14.1 6.6 9.5z"/><path d="M6 9.5h12M13.5 9.2 15.6 4c.3-.6.7-.9 1.4-.9h1"/>',
  };
  const icOf = (d) => /^crm:(login|stlogin|nowatch)|^so:st:/.test(d.k) ? 'alerta' : /^crm:/.test(d.k) ? 'cliente' : /^so:t:/.test(d.k) ? 'tareas' : /^so:c:/.test(d.k) ? 'chat' : /^so:b:/.test(d.k) ? 'banking' : d.kind === 'social' ? 'social' : 'campana';
  let host = document.getElementById(ID);
  if (!host) {
    host = document.createElement('div');
    host.id = ID;
    host.style.cssText = 'all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;';
    (document.body || document.documentElement).appendChild(host);
    host.attachShadow({ mode: 'open' }).innerHTML = `<style>
      .stack{display:flex;flex-direction:column;gap:10px;width:min(372px,calc(100vw - 32px));font:13.5px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
      .card{--c:#ff6b6b;--cb:#ff6b6b;background:#1a2332;color:#f4f4f4;border:1px solid #2a3547;border-radius:10px;padding:13px 16px 14px;box-shadow:0 2px 6px rgba(0,0,0,.25),0 16px 40px rgba(0,0,0,.45);animation:in .22s ease-out}
      .card.urg{--c:#ff6b6b;--cb:#ff6b6b;border-color:rgba(255,107,107,.45)}
      .card.imp{--c:#f7c54b;--cb:#f7c54b}
      .card.info{--c:#8da6ff;--cb:#8da6ff}
      .card.urg,.card.imp{animation:in .22s ease-out,nudge .5s ease-in-out .3s 2}
      @keyframes in{from{opacity:0;transform:translateY(-8px)}}
      @keyframes nudge{50%{transform:rotate(-1.2deg) scale(1.02)}}
      @media (prefers-reduced-motion:reduce){.card{animation:none!important}}
      .h{display:flex;align-items:center;gap:8px;margin-bottom:8px}
      .mk{width:20px;height:20px;flex:none}
      .tag{font-weight:700;font-size:14.5px;letter-spacing:-.035em}
      .t{flex:1;display:flex;align-items:center;gap:5px;min-width:0;color:var(--c);font-weight:600;font-size:12.5px}
      .t svg{width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}
      .x{all:unset;cursor:pointer;color:#8799b5;width:24px;height:24px;display:grid;place-items:center;border-radius:8px;font-size:13px}.x:hover{background:#242f40;color:#f4f4f4}
      .id{font-size:22px;font-weight:650;letter-spacing:-.03em;line-height:1.2;word-break:break-word}
      .kw{margin:3px 0 1px;word-break:break-word}
      .kw:empty{display:none}
      .m{color:#8799b5;font-size:12.5px}
      .b{display:flex;gap:6px;margin-top:12px;flex-wrap:wrap}
      .b button{all:unset;cursor:pointer;font-size:12.5px;font-weight:700;color:#f4f4f4;background:#242f40;border-radius:6px;padding:7px 14px}
      .b button:hover{background:#2f3b50}
      .b button.p{background:#7c5cf5;color:#fff}
      .b button.p:hover{background:#6a4be0}
      .b button:focus-visible,.x:focus-visible{outline:2px solid #a78bfa;outline-offset:2px}
    </style><div class="stack"></div>`;
  }
  const stack = host.shadowRoot.querySelector('.stack');
  for (const d of items) {
    const had = stack.querySelector(`[data-k="${CSS.escape(d.k)}"]`);
    if (had && (had.dataset.v || '') === (d.v || '')) continue;
    if (had) had.remove(); // misma tarjeta con algo nuevo (otro mensaje del mismo chat)
    const card = document.createElement('div');
    // color según importancia: urgente (agenda) rojo, importante (clientes new, tareas, el team leader te nombra) ámbar, el resto (chat, social) azul
    const lvl = d.lvl || (d.kind === 'crm' ? 'imp' : d.kind === 'social' ? (/^so:t:/.test(d.k) ? 'imp' : 'info') : 'urg');
    card.className = 'card ' + lvl + (d.kind ? ' ' + d.kind : ''); card.dataset.k = d.k; card.dataset.v = d.v || ''; card.setAttribute('role', 'alert');
    card.innerHTML = `<div class="h">${SEAL}<span class="tag">vitalis</span><span class="t"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[icOf(d)]}</svg><span></span></span><button class="x" data-a="close" title="Cerrar" aria-label="Cerrar">✕</button></div><div class="id"></div><div class="kw"></div><div class="m"></div><div class="b"></div>`;
    card.querySelector('.t span').textContent = d.title || 'Contactar';
    card.querySelector('.id').textContent = d.id;
    card.querySelector('.kw').textContent = d.kw || '';
    card.querySelector('.m').textContent = d.meta || '';
    for (const [a, l, p] of d.btns || [['done', 'Hecho', 1], ['snooze', '+15 min'], ['open', 'Abrir Vitalis']]) {
      const b = document.createElement('button'); b.dataset.a = a; b.textContent = l; if (p) b.className = 'p'; card.querySelector('.b').appendChild(b);
    }
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      try { chrome.runtime.sendMessage({ type: 'overlay', a: b.dataset.a, k: d.k }); } catch (x) {}
      card.remove(); if (!stack.children.length) host.remove();
    });
    stack.appendChild(card);
    if (d.exp) { // un mensaje del chat: se va solo a los segundos (si tenés el mouse encima, espera)
      const bye = () => { if (!card.isConnected) return; if (card.matches(':hover')) return card.addEventListener('mouseleave', () => setTimeout(bye, 1200), { once: true }); card.remove(); if (!stack.children.length) host.remove(); };
      setTimeout(bye, Math.max(1500, d.exp - Date.now()));
    }
  }
}
function ftdOverlayRemove(k) {
  const host = document.getElementById('ftd-agenda-overlay'); if (!host) return;
  const stack = host.shadowRoot.querySelector('.stack');
  const c = stack.querySelector(`[data-k="${CSS.escape(k)}"]`); if (c) c.remove();
  if (!stack.children.length) host.remove();
}

// donde la tarjeta molesta (el softphone de Voiso, y el de VoiceSpin si lo abren en Chrome): ahí no se muestra; aparece en la próxima pestaña que abras
const NOCARD = /^https?:\/\/([^/]+\.)?(voiso|voicespin)\.com(\/|$)/i;
const cardOk = (t) => !!t && t.id != null && !NOCARD.test(t.url || t.pendingUrl || '');
async function cardTab() { // la pestaña activa de la última ventana normal que usaste (no la ventanita de Voiso ni otros popups)
  let t = null;
  try { const w = await chrome.windows.getLastFocused({ populate: true, windowTypes: ['normal'] }); t = w && w.tabs && w.tabs.find((x) => x.active); } catch (e) {}
  if (!t) [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t || cardOk(t)) return { tab: t || null };
  const otra = (await chrome.tabs.query({ active: true, windowType: 'normal' })).find(cardOk); // Voiso en una pestaña: otra ventana, si hay
  return { tab: otra || null, blocked: !otra };
}
async function injectInto(tabId) {
  const live = await liveNow();
  if (!live.length) return true;
  try {
    if (!cardOk(await chrome.tabs.get(tabId))) return false;
    await chrome.scripting.executeScript({ target: { tabId }, func: ftdOverlay, args: [live] });
    const tabs = await sess.get('tabs', []);
    if (!tabs.includes(tabId)) await sess.set('tabs', [...tabs, tabId].slice(-50));
    return true;
  } catch (e) { return false; }
}
async function showNow(noWin) {
  const { tab, blocked } = await cardTab();
  if (tab && await injectInto(tab.id)) {
    try { await chrome.windows.update(tab.windowId, { drawAttention: true }); } catch (e) {}
    return 'pestaña';
  }
  if (blocked || noWin) return 'espera'; // estás en Voiso: no te tapo nada, la tarjeta te espera en la próxima pestaña
  await openAlertWindow();
  return 'ventana';
}
async function openAlertWindow() {
  const wid = await sess.get('win', null);
  if (wid != null) { try { await chrome.windows.update(wid, { focused: true, drawAttention: true }); return; } catch (e) {} }
  const w = await chrome.windows.create({ url: 'alarm.html', type: 'popup', width: 420, height: 300, focused: true });
  await sess.set('win', w.id);
}
chrome.windows.onRemoved.addListener(async (id) => { if (id === await sess.get('win', null)) await sess.set('win', null); });

async function dismiss(k) {
  const live = await liveSet((l) => l.filter((x) => x.k !== k));
  try { chrome.notifications.getAll((all) => { for (const nid in all || {}) if (kOf(nid) === k) chrome.notifications.clear(nid); }); } catch (e) {} // y la notificación del sistema de ese aviso
  for (const tabId of await sess.get('tabs', [])) {
    chrome.scripting.executeScript({ target: { tabId }, func: ftdOverlayRemove, args: [k] }).catch(() => {});
  }
  if (!live.length) await sess.set('tabs', []);
}
// al cambiar de pestaña (o cargar otra página) el aviso te sigue hasta que lo atiendas
chrome.tabs.onActivated.addListener(async ({ tabId }) => { if ((await liveNow()).length) injectInto(tabId); });
chrome.windows.onFocusChanged.addListener(async (wid) => { // volvés a Chrome (o cambiás de ventana): el aviso pendiente está ahí
  if (wid === chrome.windows.WINDOW_ID_NONE || !(await liveNow()).length) return;
  try { const [t] = await chrome.tabs.query({ active: true, windowId: wid }); if (t) injectInto(t.id); } catch (e) {}
});
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status === 'complete' && tab.active && (await liveNow()).length) injectInto(tabId);
});

/* ---------- aviso completo ---------- */
const createN = (id, opt) => new Promise((r) => chrome.notifications.create(id, opt, () => r(chrome.runtime.lastError ? chrome.runtime.lastError.message : null)));
const level = () => new Promise((r) => chrome.notifications.getPermissionLevel(r));

async function alertItem(it, { snooze = false } = {}) {
  await mut((st) => { st.fired[keyOf(it)] = Date.now(); return { fired: st.fired }; });
  const late = Date.now() - it.due > 5 * 6e4;
  const tag = snooze ? 'recordatorio' : late ? 'atrasado' : '';
  const info = { k: it.k, kind: 'agenda', title: 'Hora de contactar', id: it.id, kw: it.kw || '(sin palabra clave)', meta: `${dayTxt(it.due)}${tag ? ', ' + tag : ''}`,
    btns: [['done', 'Hecho', 1], ['snooze', '+15 min'], it.trial ? ['crm', 'Ver en el CRM'] : ['open', 'Abrir Vitalis']] };
  await liveSet((l) => [...l.filter((x) => x.k !== it.k), info]);
  const sound = await playSound('agenda');
  const where = await showNow();
  const sys = await createN('n|' + Date.now() + '|' + it.k, {
    type: 'basic', iconUrl: 'icons/128.png', title: `Contactar ${it.id}`, message: info.kw,
    contextMessage: info.meta,
    priority: 2, requireInteraction: true, buttons: [{ title: it.trial ? 'Ver en el CRM' : 'Abrir Vitalis' }, { title: 'Recordar en 15 min' }],
  });
  return { where, sound, sys };
}

/* ---------- sincronización con el panel ---------- */
async function sync(msg) {
  const { items, url, known } = msg;
  const now = Date.now();
  const keys = new Set(items.map(keyOf));
  const fired = {};
  let upd = null;
  const st = await mut((st) => {
    for (const k in st.fired) if (keys.has(k)) fired[k] = st.fired[k];
    upd = { items, url: url || st.url, lastSync: now, fired, cmds: [] };
    if (known) upd.known = { ids: known.ids, txs: known.txs, at: now }; // para que el botón del CRM sepa cuáles ya están
    if (Array.isArray(msg.snips)) upd.snips = msg.snips; // los snippets que pega snip.js en cualquier página
    if (msg.user) upd.me = msg.user;
    if (msg.desk) upd.desk = msg.desk; // para el botón del CRM del team leader
    if (Array.isArray(msg.leadIds)) { upd.leadIds = msg.leadIds; const have = new Set(msg.leadIds); upd.leadQ = st.leadQ.filter((c) => !have.has(leadKey(c))); }
    return upd;
  });

  const alive = new Set(items.map((x) => x.k));
  for (const a of await chrome.alarms.getAll()) {
    if (a.name.startsWith('p:') || (a.name.startsWith('s:') && !alive.has(a.name.slice(2)))) await chrome.alarms.clear(a.name);
  }
  // solo las tarjetas de agenda ya resueltas en el panel: las demás (clientes new, tareas, chat, fallas de pago) quedan hasta que las cierres
  for (const l of await liveNow()) if (l.kind === 'agenda' && l.k !== 'test' && !alive.has(l.k)) await dismiss(l.k);
  let scheduled = 0;
  for (const it of items) {
    if (fired[keyOf(it)]) continue;
    if (it.due > now) { await chrome.alarms.create('p:' + it.k, { when: it.due }); scheduled++; }
    else if (now - it.due < MAX_LATE) await alertItem(it);
  }
  return { scheduled, cmds: st.cmds, imports: st.importQ, leads: upd.leadQ || st.leadQ, seen: (await seenHold()) ? [] : st.crmQ.slice(0, 500) };
}

/* ---------- clientes new del CRM → registro de Vitalis ---------- */
async function crmLeads(clients) {
  const today = ymdLocal(), fresh = [];
  const cl = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  await mut((st) => {
    const have = new Set(st.leadIds), inQ = new Set(st.leadQ.map(leadKey));
    for (const c of clients.slice(0, 300)) {
      const k = leadKey(c);
      if (!k || k === 'n:' || have.has(k) || inQ.has(k)) continue;
      inQ.add(k); fresh.push({ id: cl(c.id, 60), name: cl(c.name, 120), country: cl(c.country, 60), date: today });
    }
    return fresh.length ? { leadQ: [...st.leadQ, ...fresh].slice(-500) } : null;
  });
  if (!fresh.length) return { ok: true, fresh: 0 };
  await deliverLeads();
  return { ok: true, fresh: fresh.length };
}
async function deliverLeads() {
  const st = await state();
  if (!st.leadQ.length) return false;
  for (const t of await vitalisTabs()) {
    try {
      const r = await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'leads', rows: st.leadQ }), 10000);
      if (r && !r.noPanel && !r.err) { await leadsDone(r.keys || []); return true; }
    } catch (e) {}
  }
  return false; // Vitalis cerrado: quedan en cola hasta que se abra
}
async function leadsDone(keys) {
  const ks = new Set(keys.map(String));
  await mut((st) => ({ leadQ: st.leadQ.filter((c) => !ks.has(leadKey(c))), leadIds: [...new Set([...st.leadIds, ...ks])].slice(-50000) }));
}

/* ---------- todos los clientes que se ven en el CRM → registro de clientes de Vitalis ---------- */
// cola por marca y cliente con la última foto de cada uno; cada fila lleva k = clave@hora, y Vitalis devuelve las que guardó
const seenKey = (r) => nrm(r.brand) + '|' + nrm(r.id);
const REG_RE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;
// la cola de clientes del CRM se lee y se escribe sola (no todo el estado de la extensión): la estación manda tandas muy seguido
const crmQGet = async () => (await chrome.storage.local.get('crmQ')).crmQ || [];
const crmQMut = (fn) => lock('st', async () => { const n = fn(await crmQGet()); if (n) await chrome.storage.local.set({ crmQ: n }); });
async function crmSeen(rows) {
  const now = Date.now();
  const cl = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  await crmQMut((crmQ) => {
  const q = new Map(crmQ.map((r) => [r.ln || r.full || r.ros ? r.k : seenKey(r), r])); // las llamadas, la lista completa y las partes de la lista de leads tienen su propia clave
  for (const r of rows.slice(0, 1000)) {
    const id = cl(r.id, 60); if (!id) continue;
    if (/^(omega|gizat|voiso|voicespin)$/.test(r.ln || '')) { // una llamada: va aparte, cada una con su clave
      const at = new Date(r.at); const row = { id, brand: cl(r.brand, 40), ln: r.ln, at: isFinite(at) ? at.toISOString() : new Date(now).toISOString() };
      if (Number.isFinite(+r.dur) && r.dur !== null && r.dur !== '') { row.dur = Math.max(0, Math.min(36000, Math.round(+r.dur))); row.res = cl(r.res, 40); } // lo que dice el CRM de la llamada (duración real)
      row.k = 'call|' + seenKey(row) + '|' + row.ln + '|' + row.at + (row.dur != null ? '|d' + row.dur : ''); q.set(row.k, row); continue;
    }
    const row = { id, brand: cl(r.brand, 40), name: cl(r.name, 120), country: cl(r.country, 60), status: cl(r.status, 60), reg: REG_RE.test(r.reg || '') ? r.reg : '',
      agent: cl(r.agent, 80), camp: cl(r.camp, 120), aff: cl(r.aff, 60), call: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.call || '') ? r.call : '', note: cl(r.note, 200), ftd: /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(r.ftd || '') ? r.ftd : '', desk: cl(r.desk, 80) };
    if (r.gone) row.gone = 1; // salió de Talking en la pestaña que se actualiza
    row.k = seenKey(row) + '@' + now;
    q.set(seenKey(row), row);
  }
  return [...q.values()].slice(-5000);
  });
  // un new que recién entra, uno que sale de new o un toque en una línea van al instante; lo demás (un cambio de nota, el "sigue ahí" de cada 20 min, el historial de
  // llamadas) espera 2,5 s y sale junto con lo que llegue mientras tanto: un pedido a la base en vez de varios (18/12/2026)
  if (rows.some((r) => r && (r.fresh || r.gone || (r.ln && (r.dur == null || r.dur === ''))))) { clearTimeout(seenT); seenT = null; await deliverSeen(); }
  else if (!seenT) seenT = setTimeout(() => { seenT = null; deliverSeen(); }, SEEN_WAIT);
  return { ok: true };
}
const SEEN_WAIT = 2500;
let seenT = null;
// la lista completa de la estación de news: va por la misma cola, una sola (la última), y Vitalis la manda a crm_full
async function crmFull(ids) {
  const cl = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const row = { full: 1, ids: ids.slice(0, 2000).map((c) => ({ id: cl(c.id, 60), brand: cl(c.brand, 40) })).filter((c) => c.id), k: 'full@' + Date.now() };
  if (!row.ids.length) return { ok: false };
  await crmQMut((q) => [...q.filter((r) => !r.full), row]);
  await deliverSeen();
  return { ok: true };
}
// si Vitalis contesta con error (la base caída o lenta), no se insiste cada 30 s desde las 13 compus: la espera se duplica, de 30 s a 5 min
// (18/12/2026, auditoría; la base es chica y el 16/12 se cayó dos veces). Con la primera entrega buena vuelve a lo normal.
const seenWait = (f) => (f && f.n ? Math.min(3e4 * 2 ** (f.n - 1), 5 * 6e4) : 0);
const seenHold = async () => { const f = await sess.get('seenFail', null); return !!f && Date.now() - f.at < seenWait(f) - 2000; };
let delivering = false;
async function deliverSeen() {
  if (delivering) return false; delivering = true;
  try {
    if (await trialCfg()) return await trialDeliver();
    if (await seenHold()) return false;
    for (let round = 0; round < 10; round++) {
      let crmQ = await crmQGet();
      if (crmQ.some((r) => r.ros && Date.now() - (r.at || 0) > SW.old)) { await crmQMut((q) => q.filter((r) => !(r.ros && Date.now() - (r.at || 0) > SW.old))); crmQ = await crmQGet(); } // una lista de leads de hace rato ya no sirve (Vitalis estuvo cerrado)
      if (!crmQ.length) return true;
      let done = false, failed = false;
      for (const t of await vitalisTabs()) {
        try {
          let nr = 0; const batch = crmQ.filter((r) => !r.ros || ++nr <= 2).slice(0, 500); // las partes de la lista de leads son grandes: de a dos
          const r = await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'seen', rows: batch }), 20000);
          if (r && !r.noPanel && !r.err) { await seenDone(r.keys || []); done = true; break; }
          if (r && r.err) failed = true; // contestó con error (si hay otra pestaña de Vitalis, se prueba: el error puede ser de esa sola)
        } catch (e) {}
      }
      if (done) { if (await sess.get('seenFail', null)) await sess.set('seenFail', null); }
      else if (failed) { const f = (await sess.get('seenFail', null)) || { n: 0 }; await sess.set('seenFail', { n: Math.min(f.n + 1, 6), at: Date.now() }); }
      if (!done) return false; // Vitalis cerrado (o sin la base nueva): quedan en cola
    }
    return true;
  } finally { delivering = false; }
}
async function seenDone(keys) { const ks = new Set(keys.map(String)); await crmQMut((q) => q.filter((r) => !ks.has(r.k))); }

/* ---------- ventas desde el CRM ---------- */
const CRM_URLS = ['https://crmnovaramarkets.com/*', 'https://*.crmnovaramarkets.com/*', 'https://crmtrade24seven.com/*', 'https://*.crmtrade24seven.com/*'];
async function crmUrls() { const s = (await chrome.storage.local.get('crmSites')).crmSites || {}; return [...CRM_URLS, ...Object.keys(s).map((h) => `https://${h}/*`)]; }
// "Usar en este CRM" desde el ícono: registra crm.js para ese sitio y le asigna la marca
async function crmSiteAdd(tab, brandName) {
  const u = new URL(tab.url); if (u.protocol !== 'https:') throw new Error('El CRM tiene que ser https');
  const sites = (await chrome.storage.local.get('crmSites')).crmSites || {};
  sites[u.hostname] = brandName; await chrome.storage.local.set({ crmSites: sites });
  const id = 'crm-' + u.hostname.replace(/[^a-z0-9]/gi, '-');
  try { await chrome.scripting.unregisterContentScripts({ ids: [id] }); } catch (e) {}
  await chrome.scripting.registerContentScripts([{ id, matches: [`https://${u.hostname}/*`], js: ['crm.js'], allFrames: true, runAt: 'document_idle', persistAcrossSessions: true }]);
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['crm.js'] });
}
async function vitalisTabs() { // pestañas abiertas de Vitalis (la dirección la aprende al sincronizar)
  const { url } = await state(); let origin = null;
  try { origin = new URL(url).origin; } catch (e) {}
  if (!origin) return [];
  return (await chrome.tabs.query({})).filter((t) => t.url && t.url.startsWith(origin + '/'));
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
// Recargar una pestaña del CRM es como apretar F5: se nota (16/12/2026, el dueño: "se está actualizando entera, como si estuviera apretando F5").
// Como mucho una vez cada 10 min por pestaña, pase lo que pase (no contesta, sin botón, dormida).
const RELOAD_MS = 10 * 6e4;
// La pestaña no contesta: casi siempre es que la extensión no está adentro (se abrió antes, se actualizó). Se la vuelve a poner sin recargar
// (como al instalar), así el CRM no se entera y Advanced no pierde el filtro. Como mucho una vez por minuto por pestaña.
// Si no se puede (la pestaña muestra la página de error de Chrome, sin el CRM), ahí sí se recarga, con el tope de safeReload.
function revive(tabId) {
  return lock('reviveAt', async () => {
    const at = await sess.get('reviveAt', {}), now = Date.now();
    if (now - (at[tabId] || 0) < 6e4) return null; // ya se probó hace poco
    for (const k of Object.keys(at)) if (now - at[k] > 6e4) delete at[k];
    at[tabId] = now; await sess.set('reviveAt', at);
    try { const r = await withTimeout(chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['crm.js'] }), 8000); return r === null ? null : true; } catch (e) { return false; } // null: no terminó en 8 s (un marco colgado): no se sabe // false: no se puede (p. ej. Chrome muestra su página de error)
  });
}
function safeReload(tabId) {
  return lock('reloadAt', async () => {
    const at = await sess.get('reloadAt', {}), now = Date.now();
    if (now - (at[tabId] || 0) < RELOAD_MS) return false;
    for (const k of Object.keys(at)) if (now - at[k] > RELOAD_MS) delete at[k];
    at[tabId] = now; await sess.set('reloadAt', at);
    try { await chrome.tabs.reload(tabId); } catch (e) {}
    return true;
  });
}
async function crmImport(rows) {
  const tabs = await vitalisTabs();
  for (const t of tabs) {
    try {
      const r = await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'import', rows }), 60000); // muchas de una (toda la historia) pueden tardar
      if (r && !r.noPanel) return r;
    } catch (e) {}
  }
  // Vitalis no está abierto: quedan en espera hasta la próxima vez que se abra
  await mut((st) => {
    const seen = new Set(), q = [];
    for (const x of [...st.importQ, ...rows]) { const k = x.brand + '|' + x.id; if (!seen.has(k)) { seen.add(k); q.push(x); } }
    return { importQ: q.slice(-500) };
  });
  return { queued: rows.length };
}
/* ---------- una sola pestaña del CRM se actualiza sola cada 10 s: la que se eligió con el botón ---------- */
const EVERY = 10; // segundos, fijo
async function allW() { return (await chrome.storage.local.get('watches')).watches || {}; }
async function getW(tabId) { return (await allW())[tabId] || null; }
const updW = (tabId, fn) => lock('w', async () => { // fn recibe la vigilancia de esa pestaña como está ahora y devuelve la nueva (null = soltarla)
  const all = await allW(), cur = all[tabId] || null, w = fn(cur);
  if (w === cur) return cur;
  if (w) all[tabId] = w; else delete all[tabId];
  await chrome.storage.local.set({ watches: all }); return w;
});
const setW = (tabId, w) => updW(tabId, () => w);
let wCache = {}; chrome.storage.local.get('watches').then((s) => { wCache = s.watches || {}; }); chrome.storage.onChanged.addListener((ch) => { if (ch.watches) wCache = ch.watches.newValue || {}; });
const watchedTab = (id) => !!wCache[id];
const isCrmUrl = async (url) => { try { const h = new URL(url).hostname, s = (await chrome.storage.local.get('crmSites')).crmSites || {}; return /(^|\.)crm(novaramarkets|trade24seven)\.com$/.test(h) || !!s[h]; } catch (e) { return false; } };
// el team leader no gestiona clientes: puede tener varias pestañas actualizándose (para el registro, sin avisos de new)
const deskRole = async () => (((await chrome.storage.local.get('desk')).desk) || {}).role || '';
let ROLE = ''; deskRole().then((r) => { ROLE = r; }); chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.desk) ROLE = ((ch.desk.newValue || {}).role) || ''; }); // el rol a mano para lo que no puede esperar
const MAX_WATCH = 8;
const watchStart = (tab) => lock('w', () => watchStart0(tab)).then(async (r) => { if (r && r.ok) { await ensureLoop(); if ((await liveNow()).some((x) => x.k === 'crm:nowatch')) await dismiss('crm:nowatch'); } return r; });
async function watchStart0(tab) {
  const all = await allW(), multi = (await deskRole()) === 'leader';
  for (const w of Object.values(all)) { // ya hay otra elegida (y sigue abierta en el CRM): no se puede elegir esta (salvo el team leader)
    if (!w || w.tabId === tab.id) continue;
    let t = null; try { t = await chrome.tabs.get(w.tabId); } catch (e) {}
    if (!(t && await isCrmUrl(t.url))) { delete all[w.tabId]; continue; }
    if (!multi) return { busy: true, tabId: w.tabId, title: t.title || w.title || '' };
  }
  if (multi && !all[tab.id] && Object.keys(all).length >= MAX_WATCH) return { busy: true, max: MAX_WATCH };
  const old = all[tab.id];
  all[tab.id] = { tabId: tab.id, url: tab.url, title: tab.title, seen: old ? old.seen : {}, base: old ? old.base : false, since: old ? old.since : Date.now(), lastRefresh: old ? old.lastRefresh : 0, loginAt: old ? old.loginAt : 0, inNew: old ? old.inNew : null };
  await chrome.storage.local.set({ watches: all });
  await tabOkAdd(tab.id);
  try { await chrome.tabs.update(tab.id, { autoDiscardable: false, pinned: true }); } catch (e) {} // que Chrome no la duerma para ahorrar memoria; fijada, así el agente no la cierra ni la pierde por error (como en la prueba, 1.28.0)
  return { ok: true };
}
// Al reabrir Chrome, las pestañas fijadas vuelven con otro número (18/12/2026, auditoría): la estación abría una pestaña más por vista cada mañana
// (y la de ayer quedaba fijada, huérfana) y la del agente dejaba de actualizarse sin avisar. Antes de darla por cerrada se busca una pestaña fijada
// del mismo CRM, que no sea de nadie, con la misma dirección (loose: o la única fijada de ese CRM, para el agente) y se sigue con esa.
// Chrome además vuelve a numerar desde el principio: el número guardado ayer hoy puede ser OTRA pestaña (p. ej. Vitalis). Por eso un número vale
// solo si se confirmó en este arranque (tabOk, en storage.session: se borra al cerrar Chrome) o si sigue siendo una pestaña fijada de ese CRM.
const BOOT_MS = 9e4; // recién arrancado, Chrome todavía puede estar restaurando pestañas: se espera antes de soltar o reabrir
const bootAt = () => lock('boot', async () => { let b = await sess.get('bootAt', 0); if (!b) { b = Date.now(); await sess.set('bootAt', b); } return b; }); bootAt();
const booting = async () => Date.now() - (await bootAt()) < BOOT_MS;
const tabOkAdd = (id) => lock('tabOk', async () => { const o = await sess.get('tabOk', {}); if (!o[id]) { o[id] = 1; await sess.set('tabOk', o); } });
const tabHost = (u) => { try { return new URL(u).hostname; } catch (e) { return ''; } };
async function sameTab(id, url) { // la pestaña guardada con ese número, si sigue siendo ella (null: no está, o ese número ahora es de otra)
  let tab = null; try { tab = await chrome.tabs.get(id); } catch (e) {} if (!tab) return null;
  if ((await sess.get('tabOk', {}))[id]) return tab;
  const h = tabHost(url); if (!(tab.pinned && h && tabHost(tab.url || tab.pendingUrl || '') === h)) return null;
  await tabOkAdd(id); return tab;
}
async function adoptTab(url, loose) {
  const host = tabHost(url); if (!host) return null;
  let tabs = []; try { tabs = await chrome.tabs.query({ pinned: true }); } catch (e) { return null; }
  const ok = await sess.get('tabOk', {}), used = new Set([...Object.keys(await allW()).map(Number), ...Object.values((await stGet()).views || {}).map((c) => c.tabId)].filter((id) => ok[id])); // los números sin confirmar no cuentan: son de otro arranque
  const U = (t) => t.url || t.pendingUrl || '', norm = (u) => String(u || '').replace(/\/+$/, '');
  const free = tabs.filter((t) => !used.has(t.id) && tabHost(U(t)) === host).sort((a, b) => a.windowId - b.windowId || a.index - b.index);
  return free.find((t) => norm(U(t)) === norm(url)) || (loose && free.length === 1 ? free[0] : null);
}
// las vistas de la estación primero (dirección exacta), y de a una adopción por vez: así la pestaña del agente/admin no se queda con una de la estación
const stAdopt = () => lock('adopt', async () => {
  for (const [v, cfg] of Object.entries((await stGet()).views || {})) {
    if (await sameTab(cfg.tabId, cfg.url)) continue;
    const a = await adoptTab(cfg.url, false); if (!a) continue;
    await stUpd((st) => (st.views[v] ? { ...st, views: { ...st.views, [v]: { ...st.views[v], tabId: a.id } } } : null)); await tabOkAdd(a.id);
    try { await chrome.tabs.update(a.id, { autoDiscardable: false }); } catch (e) {}
    await stRun(v, { nextAt: Date.now() + 8000, noTable: 0 });
  }
});
const moveW = (from, to) => lock('w', async () => { const all = await allW(), w = all[from]; if (!w || all[to]) return false; delete all[from]; all[to] = { ...w, tabId: to }; await chrome.storage.local.set({ watches: all }); return true; });
async function watchGo() { const w = Object.values(await allW())[0]; if (!w) return; try { const t = await chrome.tabs.get(w.tabId); await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {} }
async function watchPrune() { // de la versión anterior (todas las pestañas): queda solo la más reciente (el team leader puede tener varias)
  const ws = Object.values(await allW()); if (ws.length <= 1 || (await deskRole()) === 'leader') return;
  const keep = ws.sort((a, b) => (b.lastRefresh || b.since || 0) - (a.lastRefresh || a.since || 0))[0];
  await chrome.storage.local.set({ watches: { [keep.tabId]: keep } });
}
watchPrune();
async function watchStop(tabId, keepPin) { await setW(tabId, null); if (!keepPin) { try { await chrome.tabs.update(tabId, { pinned: false }); } catch (e) {} } if (!Object.keys(await allW()).length) { loopOn = false; clearTimeout(loopT); await chrome.alarms.clear('crm-watch'); } }
async function tickOne(w) {
  const tab = await sameTab(w.tabId, w.url);
  if (!tab) { // no está (o ese número ya es de otra): ¿Chrome se reabrió y es la misma con otro número?
    await stAdopt();
    const tc = await trialCfg(), agent = tc ? tc.role === 'agent' : (await deskRole()) === 'agent'; // el agente tiene una sola: vale la única fijada de ese CRM; los demás, solo la de la misma dirección
    const moved = await lock('adopt', async () => { const a = await adoptTab(w.url, agent); if (!(a && await moveW(w.tabId, a.id))) return false; await tabOkAdd(a.id); try { await chrome.tabs.update(a.id, { autoDiscardable: false }); } catch (e) {} return true; });
    if (moved || await booting()) return;
    return watchStop(w.tabId, true); // se cerró (no se le saca el fijado a ese número: puede ser otra pestaña)
  }
  if (!(await isCrmUrl(tab.url))) return watchStop(w.tabId); // se fue del CRM
  // fuera de la jornada no se toca el CRM, tampoco la pestaña que se actualiza sola (7/12/2026: apretaba "Search" cada 10 s de noche y el
  // fin de semana si la compu quedaba prendida, y eso el CRM lo ve). Vuelve sola a las 8:30 (stHours). Como la estación y el modo prueba.
  if (!(await stHours())) return;
  if (tab.discarded) { await safeReload(w.tabId); return; }
  let r = null;
  try { r = await withTimeout(chrome.tabs.sendMessage(w.tabId, { type: 'crm-refresh' }), 5000); } catch (e) {}
  const tl = (await deskRole()) === 'leader';
  // la página no responde: la del agente se recarga (como mucho cada 10 min); la del team leader nunca, porque al recargar
  // Clients / Advanced vuelve en "All" y pierde su filtro (análisis del CRM, 16/12/2026; el dueño: "Haz el 2 también")
  if (!r && tab.status === 'complete') { // sin respuesta: primero se la revive adentro; si no se puede, o el agente ya la revivió hace poco, se recarga
    const v = await revive(w.tabId);
    if (v === false || (v === null && !tl)) await safeReload(w.tabId);
  }
  if (r && r.none && !tl) await safeReload(w.tabId); // sin botón: el agente, recarga cada 10 min como mucho; el team leader, nunca
  if (r && (r.clicked || r.reload)) await updW(w.tabId, (cur) => (cur ? { ...cur, lastRefresh: Date.now() } : cur)); // sin botón o sin respuesta no se actualizó
}
let ticking = false;
async function watchTick() {
  if (ticking) return; ticking = true;
  try { for (const w of Object.values(await allW())) await tickOne(w); } finally { ticking = false; }
}
// Las alarmas de Chrome no bajan de 30 s: para 10 s uso un temporizador propio, y la alarma de 30 s lo revive si Chrome lo frena.
let loopT = null, loopOn = false;
async function ensureLoop() {
  if (!Object.keys(await allW()).length) { loopOn = false; clearTimeout(loopT); return chrome.alarms.clear('crm-watch'); }
  if (!(await chrome.alarms.get('crm-watch'))) await chrome.alarms.create('crm-watch', { periodInMinutes: 0.5, delayInMinutes: 0.5 });
  if (loopOn) return;
  loopOn = true; clearTimeout(loopT);
  const step = async () => {
    if (!loopOn) return;
    if (!Object.keys(await allW()).length) { loopOn = false; return; }
    await watchTick();
    loopT = setTimeout(step, EVERY * 1000);
  };
  loopT = setTimeout(step, EVERY * 1000);
}
chrome.runtime.onStartup.addListener(() => ensureLoop());
ensureLoop(); // Chrome apaga y prende este proceso: al volver, el temporizador de 10 s arranca enseguida (no espera a la alarma)
chrome.storage.local.remove('watch'); // la vigilancia vieja (una sola pestaña, con opciones)
chrome.tabs.onRemoved.addListener(async (tabId, info) => { if (info && info.isWindowClosing) return; if (await getW(tabId)) await watchStop(tabId, true); }); // al cerrar Chrome no se suelta: mañana se sigue con la misma (tickOne la adopta, o la suelta si no volvió)
async function crmClients(tabId, m) {
  const w = await getW(tabId);
  if (!w) return { watched: false };
  const now = Date.now();
  if (m.login) { // se cerró la sesión del CRM: aviso una vez por hora
    if (now - (w.loginAt || 0) > 3600e3) {
      await updW(tabId, (c) => (c ? { ...c, loginAt: now } : c));
      await alertCard({ k: 'crm:login', kind: 'crm', title: 'El CRM cerró la sesión', id: 'Volvé a entrar al CRM', kw: 'Mientras tanto no puedo ver los leads nuevos.', meta: hm(now), btns: [['crm', 'Ir al CRM', 1], ['close', 'Ok']] }, 'crm', 'El CRM cerró la sesión', 'Volvé a entrar para seguir vigilando los leads nuevos.');
    }
    return { watched: true };
  }
  if (!m.ok) return { watched: true };
  if ((await liveNow()).some((x) => x.k === 'crm:login')) await dismiss('crm:login'); // volvió la sesión
  const fresh = [];
  const got = await updW(tabId, (w) => { // con la vigilancia como está ahora: dos listas seguidas no avisan dos veces del mismo cliente
    if (!w) return w;
    const seen = { ...w.seen };
    for (const c of m.clients) { if (!seen[c.key]) { if (w.base) fresh.push(c); seen[c.key] = now; } }
    const keys = Object.keys(seen); if (keys.length > 3000) for (const k of keys.sort((a, b) => seen[a] - seen[b]).slice(0, keys.length - 3000)) delete seen[k];
    return { ...w, seen, base: true, inNew: m.clients.length, loginAt: 0 };
  });
  if (!got) return { watched: false };
  if ((await deskRole()) === 'leader') return { watched: true, fresh: 0 }; // el team leader no recibe avisos de new: los gestionan los agentes
  if (!(await trialCfg())) for (const c of fresh.slice(0, 10)) if (c.id) await sendCmd({ cmd: 'nuevo', k: String(c.id).slice(0, 60), at: now }); // en Vitalis se abre la ficha
  const shown = new Set((await liveNow()).map((x) => x.k)); // Vitalis ya avisó por la estación: no repito tarjeta ni sonido
  for (const c of fresh.filter((c) => !shown.has('crm:' + c.key)).slice(0, 5)) {
    if ((await trialCfg()) && !(await newOnce(c.id))) continue;
    await alertCard({ k: 'crm:' + c.key, kind: 'crm', title: 'Lead nuevo en el CRM', id: c.id || '', kw: '', meta: [c.country, 'entró ' + hm(now)].filter(Boolean).join(' · '),
      btns: [['crm', 'Ver en el CRM', 1], ['close', 'Ok']] }, 'crm', `Lead nuevo: ${c.id || ''}`, [c.country].filter(Boolean).join(' · '));
  }
  if (fresh.length > 5) await alertCard({ k: 'crm:mas' + now, kind: 'crm', title: 'Leads nuevos en el CRM', id: `+${fresh.length - 5} más`, kw: 'Hay más leads en new.', meta: hm(now), btns: [['crm', 'Ver en el CRM', 1], ['close', 'Ok']] }, null);
  return { watched: true, fresh: fresh.length };
}
const CHAT_MS = 8000; // un mensaje del chat se va solo; todo lo demás queda hasta que lo cierres
async function alertCard(info, tone, sysTitle, sysMsg) {
  await liveSet((l) => [...l.filter((x) => x.k !== info.k), info]);
  if (tone) await playSound(tone);
  await showNow(!!info.exp); // por un mensaje del chat no abro una ventanita; por un new sí, si la pestaña activa es de Chrome (pestaña nueva, Configuración…) y no se puede dibujar ahí: tiene que llegar sí o sí
  if (info.exp) setTimeout(() => liveSet((l) => l.filter((x) => !(x.k === info.k && x.exp === info.exp))), info.exp - Date.now() + 300);
  if (sysTitle) await createN('n|' + Date.now() + '|' + info.k, { type: 'basic', iconUrl: 'icons/128.png', title: sysTitle, message: sysMsg || '', priority: 2, requireInteraction: true, buttons: [{ title: 'Ver en el CRM' }] });
}
async function focusCrm() { // la pestaña de clientes (la que tiene clientes en new), si no cualquiera del CRM
  const ws = Object.values(await allW()), w = ws.find((x) => x.inNew != null) || ws[0] || null;
  let tab = null;
  if (w) { try { tab = await chrome.tabs.get(w.tabId); } catch (e) {} }
  if (!tab) [tab] = await chrome.tabs.query({ url: await crmUrls() });
  if (tab) { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); }
  else if (w) await chrome.tabs.create({ url: w.url });
}

/* ---------- estación: el Chrome del team leader con una pestaña propia por vista del CRM ---------- */
// El team leader arma cada vista una vez (filtro, orden, filas por página) y en el botón de Vitalis del CRM dice cuál es.
// Desde ahí la extensión la fija, la actualiza a su ritmo (con un poco de variación) y, si se cierra, la vuelve a abrir.
// Solo en horario: fuera de hora no toca el CRM. Cada 30 s le cuenta a Vitalis cómo le fue con cada vista (latido).
// Nuevo rumbo (24/11/2026): Vitalis es solo news y FTDs. La estación son dos pestañas: la lista de news (New y Talking) y la de depósitos.
const SVIEWS = { news: { n: 'News', every: 10 }, trx: { n: 'Transactions', every: 15 }, leads: { n: 'Leads', every: 0 } }; // leads no se actualiza con ⟳: se recorre (stSweepTick)
const ST_HOURS = { days: [1, 2, 3, 4, 5], from: 9 * 60, to: 17 * 60 + 30 }; // lunes a viernes, 9:00 a 17:30
async function stGet() { return (await chrome.storage.local.get('station')).station || { views: {} }; }
const stUpd = (fn) => lock('station', async () => { const s = await stGet(), n = fn(s); if (n && n !== s) await chrome.storage.local.set({ station: n }); return n || s; }); // fn devuelve la nueva (o null si no cambia)
const stRun = (v, patch) => lock('stRuns', async () => { const all = await sess.get('stRuns', {}); all[v] = { ...(all[v] || {}), ...patch }; await sess.set('stRuns', all); return all[v]; });
// "Hoy trabajo" (12/12/2026): un sábado o domingo que a alguien le toca trabajar, lo marca en el panel del CRM (workDay = la fecha de hoy,
// en este Chrome). Vale solo ese día y en el horario de la mesa; al otro día ya no cuenta.
const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
// el horario de la mesa (lo manda Vitalis en desk.hours, 15/12/2026: Toty trabaja hasta las 00:00); stationHours es el de las pruebas
const hoursOf = (s) => s.stationHours || (s.desk && s.desk.hours ? { days: ST_HOURS.days, ...s.desk.hours } : ST_HOURS);
// El horario de la mesa queda para las pruebas (stationHours), el modo prueba y un Vitalis viejo que todavía no manda desk.calls.
// (del 16 al 17/12/2026, 1.45.0, anduvo de la primera llamada de la mesa a 30 min después de la última)
// 17/12/2026 (1.46.0; el dueño, cuando a Gonzalo Gu, TL de Toty, no se le actualizaba la estación: "Necesito que la actualización de la estación funcione 10/10",
// "que Vitalis funcione desde 8:30 a 00:30"): con Vitalis al día, la extensión anda todos los días de 8:30 a 00:30, sin mirar las llamadas
// (en Toty casi no llegan llamadas a Vitalis: solo dos agentes, la primera a las 11:38, y la estación quedaba quieta toda la mañana).
// Sábado y domingo, solo si alguien de la mesa llamó ese día o se marcó "Hoy trabajo" (7/12/2026: un CRM tocado el fin de semana sin nadie llama la atención).
const JORNADA = { from: 8 * 60 + 30, to: 30 }; // minutos desde las 0:00; termina pasada la medianoche (de 0:00 a 0:30 es del día anterior)
// 18/12/2026 (Alpha-1.0, para no reinstalar por un cambio de horario): si Vitalis manda desk.jornada ({from,to} en minutos) se usa ese, y los días
// de desk.off (feriados, 'AAAA-MM-DD') valen como sábado y domingo. Hoy Vitalis no manda ninguno de los dos: sigue de 8:30 a 00:30.
const jorOf = (desk) => { const j = desk && desk.jornada; return j && j.from >= 0 && j.from < 1440 && j.to >= 0 && j.to < 1440 && j.from !== j.to ? j : JORNADA; };
const jornadaOn = (d = new Date(), calls = null, wd = '', desk = null) => {
  const J = jorOf(desk), x = J.to <= J.from, m = d.getHours() * 60 + d.getMinutes(); if (x ? !(m >= J.from || m < J.to) : !(m >= J.from && m < J.to)) return false;
  const j = new Date(+d - (x ? J.to : 0) * 6e4), k = dayKey(j), off = !!desk && Array.isArray(desk.off) && desk.off.includes(k); // el día de la jornada
  return (j.getDay() >= 1 && j.getDay() <= 5 && !off) || wd === k || (!!calls && calls.last > 0 && dayKey(new Date(calls.last)) === k);
};
async function stHours() {
  const s = await chrome.storage.local.get(['stationHours', 'workDay', 'desk']), h = hoursOf(s), d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  if (!s.stationHours && s.desk && 'calls' in s.desk && !(await trialCfg())) { // Vitalis al día: la jornada fija de 8:30 a 00:30
    return jornadaOn(d, s.desk.calls, s.workDay, s.desk);
  }
  return (h.days.includes(d.getDay()) || s.workDay === dayKey(d)) && m >= h.from && m < h.to;
}
let stCache = { views: {} }; chrome.storage.local.get('station').then((s) => { stCache = s.station || { views: {} }; }); chrome.storage.onChanged.addListener((ch) => { if (ch.station) stCache = ch.station.newValue || { views: {} }; });
const stViewOf = async (tabId) => (Object.entries((await stGet()).views || {}).find(([, c]) => c.tabId === tabId) || [null])[0]; // leído de verdad: recién despierto, stCache todavía puede estar vacío
const stationOf = (tabId) => (Object.entries(stCache.views || {}).find(([, c]) => c.tabId === tabId) || [null])[0];
async function stationSet(tab, view) { // "Esta pestaña es la de…" desde el botón del CRM ('' = ya no es parte de la estación)
  if (!['leader', 'admin'].includes(await deskRole())) return { err: 'Solo el team leader o el administrador' };
  if (view && !SVIEWS[view]) return { err: 'vista desconocida' };
  if (view === 'leads' && (await trialCfg())) return { err: 'En la prueba la estación es News y Transactions' };
  const freed = [];
  await stUpd((s) => {
    const views = { ...s.views };
    for (const [k, c] of Object.entries(views)) if (c.tabId === tab.id) delete views[k];
    if (view) { if (views[view]) freed.push(views[view].tabId); views[view] = { tabId: tab.id, url: tab.url, title: tab.title || '', at: Date.now() }; }
    return { ...s, views };
  });
  if (view) await tabOkAdd(tab.id);
  for (const id of freed) if (id !== tab.id) { try { await chrome.tabs.update(id, { pinned: false }); } catch (e) {} } // la que tenía esa vista antes queda como una pestaña común
  try { await chrome.tabs.update(tab.id, view ? { pinned: true, autoDiscardable: false } : { pinned: false }); } catch (e) {}
  if (view) {
    if (await getW(tab.id)) await watchStop(tab.id); // si se actualizaba para los news, ahora la maneja la estación
    await stRun(view, { nextAt: 0, problem: '', noTable: 0, ...(view === 'leads' ? { swBusy: 0, swTry: 0, swPrep: 0, swAt: 0, swFullAt: 0, swProb: '', swSoft: 0 } : {}) }); // la de Leads arranca con una lectura del mes
  }
  await stLoop(); stFlushSoon();
  return { ok: true, freed: 0 };
}
async function stationOff() { // apagar la estación entera (desde el ícono): las pestañas quedan como pestañas comunes
  const s = await stGet();
  for (const c of Object.values(s.views)) { try { await chrome.tabs.update(c.tabId, { pinned: false }); } catch (e) {} }
  await stUpd((x) => ({ ...x, views: {} }));
  await stLoop(); await stFlush();
  return { ok: true };
}
async function stReopen(v, cfg, s) { // se cerró: la abro de nuevo, fija y en segundo plano, al lado de las otras de la estación
  let windowId;
  for (const o of Object.values(s.views)) { if (o.tabId === cfg.tabId) continue; try { windowId = (await chrome.tabs.get(o.tabId)).windowId; break; } catch (e) {} }
  if (windowId == null) { try { const w = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }); windowId = w && w.id; } catch (e) {} }
  try {
    const t = await chrome.tabs.create({ url: cfg.url, pinned: true, active: false, ...(windowId != null ? { windowId } : {}) }); await tabOkAdd(t.id);
    try { await chrome.tabs.update(t.id, { autoDiscardable: false }); } catch (e) {}
    await stUpd((st) => (st.views[v] ? { ...st, views: { ...st.views, [v]: { ...st.views[v], tabId: t.id } } } : null));
    await stRun(v, { nextAt: Date.now() + 8000, noTable: 0 }); // recién abierta: se lee sola al cargar
    return t;
  } catch (e) { return null; }
}
async function stVitalis() { // la estación necesita Vitalis abierto: por ahí llegan los clientes a la base
  if ((await vitalisTabs()).length) return;
  const { url } = await state(); if (!url) return;
  if (Date.now() - (await sess.get('stVitAt', 0)) < 5 * 6e4) return;
  await sess.set('stVitAt', Date.now());
  try { const t = await chrome.tabs.create({ url, pinned: true, active: false }); await chrome.tabs.update(t.id, { autoDiscardable: false }); } catch (e) {}
}
let stBusy = false;
async function stTick() {
  if (stBusy) return; stBusy = true;
  try {
    if (!Object.keys((await stGet()).views || {}).length) return;
    await stAdopt(); // Chrome se reabrió: cada vista sigue con su pestaña de ayer (si no, se abría una más por vista cada mañana). No toca el CRM
    const s = await stGet(), views = Object.entries(s.views);
    if (!(await stHours())) { await stVitalis(); return; } // fuera de la jornada no se toca el CRM; pero Vitalis queda abierto: por ahí llegan las llamadas de la mesa (el fin de semana)
    const runs = await sess.get('stRuns', {}), now = Date.now();
    for (const [v, cfg] of views) {
      const r = runs[v] || {};
      const tab = await sameTab(cfg.tabId, cfg.url);
      if (!tab && await booting()) continue; // Chrome recién abre: todavía puede estar restaurándola
      if (!tab || !(await isCrmUrl(tab.url || tab.pendingUrl || ''))) {
        if (now - (r.reopenAt || 0) < 6e4) continue; // no la abro una y otra vez
        await stRun(v, { reopenAt: now });
        if (!(await stReopen(v, cfg, s))) await stRun(v, { problem: 'cerrada', lastTry: now });
        continue;
      }
      if (tab.discarded) { await safeReload(tab.id); continue; }
      if (v === 'leads') { await stSweepTick(tab, r, now); continue; }
      if ((r.nextAt || 0) > now) continue;
      await stRun(v, { lastTry: now, nextAt: now + SVIEWS[v].every * 1000 * (0.7 + Math.random() * 0.6) }); // un poco de variación: no es un reloj exacto
      let res = null; try { res = await withTimeout(chrome.tabs.sendMessage(tab.id, { type: 'crm-refresh' }), 5000); } catch (e) {}
      // la estación no se recarga porque no conteste: al recargar, Advanced vuelve en "All" y la vista pierde su filtro (16/12/2026)
      if (!res && tab.status === 'complete' && (await revive(tab.id)) === false) await safeReload(tab.id); // se la revive adentro, sin recargar (salvo la página de error de Chrome)
    }
    await stVitalis();
  } finally { stBusy = false; }
}
/* ---------- leads exactos: la pestaña de Leads recorre la lista entera (9/12/2026) ----------
   Cada 15 min, lo registrado ayer y hoy; cada 2 h, el mes (y la primera semana del mes, también el anterior). Antes de recorrer, un ⟳ (si no contesta, recarga: como mucho cada 10 min)
   para que la primera página tenga lo último. Lo hace crm.js en la pestaña (solo lee y toca el paginado) y devuelve todo junto (`crm-roster`);
   de acá va por partes a Vitalis por la misma cola de los clientes vistos, y la base lo toma solo si llegó completo (roster_put / roster_fin). */
const SW = { quick: 15 * 6e4, full: 2 * 36e5, retry: 3 * 6e4, hard: 10 * 6e4, long: 30 * 6e4, max: 25 * 6e4, lost: 6e4, part: 400, old: 20 * 6e4 };
const ymdOf = (ms) => { const d = new Date(ms), z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const SW_SOFT = ['en-uso', 'nada', 'sin-lectura', 'salto', 'sin-tabla', 'login', 'error', '']; // de paso: se prueba de nuevo en un rato
async function stSweepFail(err, diag) { // el recorrido no sirvió: cuándo se prueba de nuevo y si la vista queda marcada
  const now = Date.now(), r = (await sess.get('stRuns', {})).leads || {}, soft = SW_SOFT.includes(err), free = err === 'en-uso' || err === 'nada';
  const n = free ? r.swSoft || 0 : (r.swSoft || 0) + 1; // tres seguidos que no son "la estás usando": se avisa y se espera media hora (no cada 3 min todo el día)
  await stRun('leads', { swBusy: 0, swSoft: n, swTry: now + (!soft ? SW.hard : n >= 3 ? SW.long : SW.retry),
    ...(!soft ? { swProb: err, swDiag: String(diag || '').slice(0, 4000) } : n >= 3 ? { swProb: 'sin-lectura' } : {}), ...(err === 'nada' ? { swAt: now, swProb: '' } : {}) });
  stFlushSoon();
}
async function stSweepTick(tab, r, now) {
  const step = async (m) => { let res = null; try { res = await withTimeout(chrome.tabs.sendMessage(tab.id, { type: 'crm-sweep', ...m }), 5000); } catch (e) {} return res; };
  if (r.swBusy) { // en medio del recorrido: un paso por vez (una página cada 5 a 10 s), mientras sea horario
    if (now - r.swBusy > SW.max) return stSweepFail('sin-lectura');
    if (Math.random() < 0.3) return; // sin ritmo fijo
    const res = await step({});
    if (res && (res.busy || res.done)) { if (res.busy) await stRun('leads', { swSeen: now }); return; } // al terminar, la pestaña manda todo junto (crm-roster)
    if ((res && (res.lost || res.err)) || now - (r.swSeen || r.swBusy) > SW.lost) await stSweepFail('sin-lectura'); // la página se recargó o no contesta
    return;
  }
  if (r.problem === 'login' || tab.status !== 'complete') return;
  const hs = await chrome.storage.local.get(['stationHours', 'desk']), h = hoursOf(hs), d = new Date(now), byC = !hs.stationHours && hs.desk && 'calls' in hs.desk && !(await trialCfg());
  const dl = (jorOf(hs.desk).to - d.getHours() * 60 - d.getMinutes() + 1440) % 1440, late = byC ? (dl > 0 && dl <= 20) : d.getHours() * 60 + d.getMinutes() > h.to - 20; // la del mes no arranca sobre el cierre (con la jornada, de 0:10 a 0:30)
  const dueFull = (!r.swFullAt || now - r.swFullAt > SW.full) && !late, due = dueFull || !r.swAt || now - r.swAt > SW.quick;
  if (!due || (r.swTry && now < r.swTry)) return;
  if (!r.swPrep || now - r.swPrep > 6e4) { // primero, lo último del CRM en la primera página
    await stRun('leads', { swPrep: now, lastTry: now });
    const res = await (async () => { try { return await withTimeout(chrome.tabs.sendMessage(tab.id, { type: 'crm-refresh' }), 5000); } catch (e) { return null; } })();
    // sin respuesta no se recarga: se prueba de nuevo en el próximo turno (recargar le saca el filtro)
    if (!res && (await revive(tab.id)) === false) await safeReload(tab.id);
    return;
  }
  if (now - r.swPrep < 8000) return;
  const cutoff = dueFull ? ymdOf(now - 7 * 864e5).slice(0, 8) + '01' : ymdOf(now - 864e5);
  await stRun('leads', { swPrep: 0, swTry: now + SW.retry });
  const res = await step({ start: true, cutoff, full: dueFull });
  if (res && res.busy) await stRun('leads', { swBusy: now, swSeen: now });
}
async function stRoster(tabId, m) { // lo que leyó la pestaña de Leads
  if ((await stViewOf(tabId)) !== 'leads') return { ok: false };
  const now = Date.now(), err = String(m.err || '').slice(0, 12), cl = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  if (!m.ok || !Array.isArray(m.rows) || !m.rows.length) { await stSweepFail(err, m.diag); return { ok: true }; }
  const rows = m.rows.slice(0, 30000).map((r) => ({ id: cl(r.id, 60), country: cl(r.country, 60), reg: REG_RE.test(r.reg || '') ? r.reg : '', agent: cl(r.agent, 80), status: cl(r.status, 60), camp: cl(r.camp, 120), aff: cl(r.aff, 60), desk: cl(r.desk, 80) })).filter((r) => r.id && r.reg);
  const pass = 'p' + now.toString(36) + Math.random().toString(36).slice(2, 8), parts = Math.ceil(rows.length / SW.part), q = [];
  const fin = { parts, from: /^\d{4}-\d{2}-\d{2}$/.test(m.from || '') ? m.from : ymdOf(now), full: !!m.full, total: m.total == null ? null : +m.total || 0, pages: +m.pages || 0, brand: cl(m.brand, 40), at: new Date(now).toISOString() };
  for (let i = 0; i < parts; i++) q.push({ ros: 1, k: 'ros|' + pass + '|' + i, pass, part: i, at: now, rows: rows.slice(i * SW.part, (i + 1) * SW.part), fin: i === parts - 1 ? fin : null });
  if (!q.length) { await stSweepFail('nada'); return { ok: false }; }
  await crmQMut((old) => [...old.filter((r) => !r.ros), ...q]); // una lectura a la vez: la de antes, si no salió, ya no sirve
  await stRun('leads', { swBusy: 0, swSoft: 0, swAt: now, swOk: now, swN: rows.length, swPages: fin.pages, swTotal: fin.total, swProb: '', swDiag: '', ...(fin.full ? { swFullAt: now } : {}) });
  deliverSeen(); stFlushSoon();
  return { ok: true };
}
// lo que vio una pestaña de la estación al leer (lo manda crm.js después de cada lectura)
async function stScan(tabId, m, url) {
  const v = Object.entries((await stGet()).views).find(([, c]) => c.tabId === tabId);
  if (!v) return { station: null };
  const [view] = v, now = Date.now(), prev = (await sess.get('stRuns', {}))[view] || {};
  const patch = { n: Math.max(0, +m.n || 0), total: m.total == null ? null : +m.total, statuses: m.statuses || {}, seenAt: now };
  if (m.login) { patch.problem = 'login'; patch.noTable = 0; }
  else if (m.table && m.cols === false) { patch.problem = 'columnas'; patch.noTable = 0; } // la de Leads sin registro, Sales Rep o Sales Status
  else if (m.table) { patch.problem = ''; patch.lastOk = now; patch.noTable = 0; }
  else if (!prev.noTable) patch.noTable = now; // la lista desaparece un momento al actualizar: recién a los 20 s es un problema
  else if (now - prev.noTable > 2e4) patch.problem = 'sin-tabla';
  await stRun(view, patch);
  if (url && await isCrmUrl(url)) await stUpd((s) => (s.views[view] && s.views[view].url !== url ? { ...s, views: { ...s.views, [view]: { ...s.views[view], url } } } : null)); // el filtro puede vivir en la dirección: guardo la última
  if ((patch.problem ?? prev.problem ?? '') !== (prev.problem || '')) {
    stFlushSoon();
    if (patch.problem === 'login' && now - (await sess.get('stLoginAt', 0)) > 3600e3) { // el team leader está ahí: se lo digo en su Chrome (una vez por hora)
      await sess.set('stLoginAt', now);
      await alertCard({ k: 'crm:stlogin', kind: 'crm', title: 'La estación quedó sin sesión', id: 'Volvé a entrar al CRM', kw: `La pestaña de ${SVIEWS[view].n} pide entrar de nuevo. Mientras tanto no se leen leads.`, meta: hm(now), btns: [['crm', 'Ir al CRM', 1], ['close', 'Ok']] }, 'crm', 'La estación quedó sin sesión del CRM', 'Volvé a entrar para que siga leyendo.');
    }
  }
  return { station: view, problem: (patch.problem ?? prev.problem ?? '') || (view === 'leads' ? prev.swProb || '' : ''), sweep: view === 'leads' ? { n: prev.swN || 0, pages: prev.swPages || 0, at: prev.swOk || 0 } : undefined };
}
// cada 30 s (y cuando algo cambia) le cuento a Vitalis cómo está cada vista; al apagarla, una vez más vacía
async function stFlush() {
  const s = await stGet(), views = Object.keys(s.views);
  if (views.length && !(await stHours())) return false; // fuera de horario no hay nada que contar
  if (!views.length && !(await sess.get('stWasOn', false))) return false; // acá nunca hubo estación
  const runs = await sess.get('stRuns', {}), iso = (ms) => (ms ? new Date(ms).toISOString() : null);
  const rows = views.map((v) => { const r = runs[v] || {};
    if (v === 'leads') return { vista: v, ok: iso(r.swOk), try: iso(r.lastTry || r.seenAt), n: r.swN || 0, total: r.swTotal ?? r.total ?? null, statuses: {}, problem: r.problem || r.swProb || '' }; // la última lectura entera
    return { vista: v, ok: iso(r.lastOk), try: iso(r.lastTry || r.seenAt), n: r.n || 0, total: r.total ?? null, statuses: r.statuses || {}, problem: r.problem || '' }; });
  let sent = false; // a todas las pestañas de Vitalis: lo guarda la del team leader (o admin); las demás lo ignoran
  for (const t of await vitalisTabs()) { try { const r = await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'station', views: rows }), 8000); if (r && r.ok) sent = true; } catch (e) {} }
  if (sent) await sess.set('stWasOn', views.length > 0);
  return sent;
}
let stFlushT = null;
const stFlushSoon = () => { clearTimeout(stFlushT); stFlushT = setTimeout(() => stFlush(), 1500); };
// temporizador propio cada 5 s (las alarmas no bajan de 30 s); la alarma "st" lo revive si Chrome lo frena
let stT = null, stOn = false;
async function stLoop() {
  if (!Object.keys((await stGet()).views).length) { stOn = false; clearTimeout(stT); return chrome.alarms.clear('st'); }
  if (!(await chrome.alarms.get('st'))) await chrome.alarms.create('st', { periodInMinutes: 0.5, delayInMinutes: 0.5 });
  if (stOn) return;
  stOn = true; clearTimeout(stT);
  const step = async () => { if (!stOn) return; try { await stTick(); } catch (e) {} stT = setTimeout(step, 5000); };
  stT = setTimeout(step, 1000);
}
chrome.runtime.onStartup.addListener(() => stLoop());
stLoop();

async function tellCrm(res) {
  for (const t of await chrome.tabs.query({ url: await crmUrls() })) { try { await chrome.tabs.sendMessage(t.id, { type: 'import-result', res }); } catch (e) {} }
}

/* ---------- la mini ficha del CRM: lo que manda Vitalis (cliente actual, el siguiente new, el turno) ----------
   Solo en memoria (storage.session): se borra al cerrar Chrome. Va a todas las pestañas del CRM menos las de la estación. */
async function dockSet(d) {
  const dk = { ...(d && typeof d === 'object' ? d : { off: 1 }), at: Date.now() };
  await sess.set('dock', dk);
  if (dk.board && dk.board.tl) lock('tl', () => tlCards(dk.board)).catch(() => {}); // de a uno: dos tableros casi juntos sonaban dos veces por el mismo new
  for (const t of await chrome.tabs.query({ url: await crmUrls() })) { if (stationOf(t.id)) continue; try { chrome.tabs.sendMessage(t.id, { type: 'dock', d: dk }).catch(() => {}); } catch (e) {} }
}
async function toVitalis(cmd) { // solo si Vitalis está abierto (marcar el baño con Vitalis cerrado no puede quedar para después)
  for (const t of await vitalisTabs()) { try { const r = await chrome.tabs.sendMessage(t.id, { type: 'cmds', cmds: [cmd] }); if (r && r.ok) return true; } catch (e) {} }
  return false;
}
async function dockTr(txt) { // el comentario, al inglés con el traductor de la pestaña de Vitalis
  for (const t of await vitalisTabs()) { try { const r = await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'tr', txt }), 15000); if (r && !r.noPanel) return r; } catch (e) {} }
  return { why: 'cerrado' };
}


async function sendCmd(cmd) { // "hecho" desde el aviso: se lo paso a Vitalis si está abierto; si no, queda en cola
  const tabs = await vitalisTabs();
  for (const t of tabs) {
    try { const r = await chrome.tabs.sendMessage(t.id, { type: 'cmds', cmds: [cmd] }); if (r && r.ok) return true; } catch (e) {}
  }
  await mut((st) => ({ cmds: [...st.cmds, cmd].slice(-200) })); // con Vitalis cerrado no crece sin fin
  return false;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.target === 'offscreen') return false;
  if (msg.type === 'sync' && Array.isArray(msg.items)) {
    sync(msg).then(reply).catch(() => reply({ scheduled: 0, cmds: [] }));
    return true;
  }
  if (msg.type === 'crm-import' && Array.isArray(msg.rows)) {
    crmImport(msg.rows.slice(0, 500)).then(reply).catch((e) => reply({ err: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'crm-leads' && Array.isArray(msg.clients)) { crmLeads(msg.clients).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'leads-done' && msg.res && Array.isArray(msg.res.keys)) { leadsDone(msg.res.keys); return false; }
  if (msg.type === 'import-done') { // se cargaron las que estaban en espera
    mut(() => ({ importQ: [] })).then(() => tellCrm(msg.res));
    return false;
  }
  if (msg.type === 'open-panel') { openPanel(); return false; }
  if (msg.type === 'social' && msg.card) {
    const card = msg.card;
    if (/^so:c:/.test(card.k) && card.lvl !== 'imp') card.exp = Date.now() + CHAT_MS; // mensaje común del chat: se va solo (si te nombran o es el team leader, queda)
    if (/^crm:id:/.test(card.k)) { alertCard({ ...card, kind: 'crm' }, 'crm', `Lead nuevo: ${card.id}`, [card.kw, card.meta].filter(Boolean).join(' · ')); return false; } // un new que Vitalis vio por la estación
    if (/^alm:/.test(card.k)) { chrome.storage.local.get('almOn').then((s) => { if (s.almOn !== false) alertCard(card, 'social'); }); return false; } // Almendra se apaga desde el ícono (15/12/2026)
    alertCard(card, 'social'); return false;
  }
  if (msg.type === 'social-close' && msg.k) { dismiss(msg.k); return false; }
  if (msg.type === 'crm-site-add' && msg.tabId) {
    chrome.tabs.get(msg.tabId).then((tab) => crmSiteAdd(tab, String(msg.brand || 'Novara Markets'))).then(() => reply({ ok: true })).catch((e) => reply({ ok: false, err: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'dock' && msg.d) { dockSet(msg.d).then(() => reply({ ok: true }), () => reply(null)); return true; }
  if (msg.type === 'dock-get') { Promise.all([sess.get('dock', null), sess.get('dockDrafts', {})]).then(([d, drafts]) => reply({ d, drafts, station: !!(sender.tab && stationOf(sender.tab.id)) }), () => reply(null)); return true; }
  if (msg.type === 'dock-draft' && msg.id) { // lo que escribió en el comentario: no se pierde al minimizar o cambiar de página
    lock('dd', async () => { const all = await sess.get('dockDrafts', {}); const id = String(msg.id).slice(0, 60), t = String(msg.txt || '').slice(0, 4000);
      if (t) all[id] = t; else delete all[id];
      const ks = Object.keys(all); for (const k of ks.slice(0, Math.max(0, ks.length - 30))) delete all[k];
      await sess.set('dockDrafts', all); }).then(() => reply({ ok: true }), () => reply(null));
    return true;
  }
  if (msg.type === 'dock-act' && msg.a) {
    const a = String(msg.a);
    if (['bano', 'd10', 'd30', 'vuelta'].includes(a)) { toVitalis({ cmd: 'turno', k: a, at: Date.now() }).then((ok) => reply({ ok }), () => reply({ ok: false })); return true; }
    if (a === 'abrir') { openPanel().then(() => reply({ ok: true }), () => reply({ ok: false })); return true; }
    if (a === 'kb' && msg.k) { (async () => { const ok = await toVitalis({ cmd: 'kb', k: String(msg.k).slice(0, 60), at: Date.now() }); if (ok) await openPanel(); return ok; })().then((ok) => reply({ ok }), () => reply({ ok: false })); return true; } // una guía del knowledgebase desde la mini ficha
    if (a === 'agendar' && msg.id) { (async () => { const ok = await toVitalis({ cmd: 'agendar', k: String(msg.id).slice(0, 60), at: Date.now() }); if (ok) await openPanel(); return ok; })().then((ok) => reply({ ok }), () => reply({ ok: false })); return true; } // agendar desde la mini ficha: Vitalis abre el modal y pasa al frente
    return false;
  }
  if (msg.type === 'dock-tr' && typeof msg.txt === 'string') { dockTr(msg.txt.slice(0, 4000)).then(reply, () => reply({ why: 'no' })); return true; }
  if (msg.type === 'whoami') { Promise.all([trialCfg(), trialMe()]).then(([T, me]) => reply({ tabId: sender.tab ? sender.tab.id : null, trial: T ? { role: T.role, joined: !!me, name: me ? me.name : '', desk: me ? me.desk : '', code: me ? me.code : '' } : null })); return true; }
  if (msg.type === 'trial-get') { Promise.all([trialCfg(), trialMe(), sess.get('trialBoard', null)]).then(([T, me, board]) => reply({ trial: T ? { role: T.role } : null, me, board })); return true; }
  if (msg.type === 'trial-join') { trialJoin(msg.code, msg.name).then(reply, (e) => reply({ ok: false, err: String(e && e.message || e) })); return true; }
  if (msg.type === 'trial-out') { trialOut().then(() => reply({ ok: true }), () => reply({ ok: false })); return true; }
  if (msg.type === 'trial-ftds' && Array.isArray(msg.rows)) { (async () => { const me = await trialMe(); if (!me || me.role !== 'tl') return { ok: false }; try { return await rpc('trial_ftds', { code: me.code, nm: me.name, rows: msg.rows.slice(0, 500) }); } catch (e) { return { ok: false }; } })().then(reply, () => reply({ ok: false })); return true; }
  if (msg.type === 'trial-agenda') { trialAgendaSet(msg.id, msg.country, msg.due ? Math.max(Date.now() + 6e4, +msg.due) : 0).then(reply, () => reply({ ok: false })); return true; }
  if (msg.type === 'trial-board') { trialBoardTick(true).then(() => sess.get('trialBoard', null)).then(reply, () => reply(null)); return true; }
  if (msg.type === 'dock-camp-set' && msg.aff && msg.camp) {
    (async () => {
      if (!TRIAL) { const ok = await toVitalis({ cmd: 'campset', r: { aff: String(msg.aff).slice(0, 60), camp: String(msg.camp).slice(0, 120), country: String(msg.country || '').slice(0, 60), min: String(msg.min || '').slice(0, 60), ad: String(msg.ad || '').slice(0, 2000) } }); return ok ? { ok: true } : { ok: false, err: 'Abrí Vitalis para guardarlo.' }; }
      const me = await trialMe(); if (!me) return { ok: false, err: 'Entrá con tu código' };
      const r = await rpc('trial_camp_set', { code: me.code, nm: me.name, aff_: String(msg.aff).slice(0, 60), camp_: String(msg.camp).slice(0, 120), country_: String(msg.country || '').slice(0, 60), min_: String(msg.min || '').slice(0, 60), ad_: String(msg.ad || '').slice(0, 2000) });
      const cur = await sess.get('trialCur', null); if (cur) await trialCurrent(cur.id, cur.name);
      return r;
    })().then(reply, (e) => reply({ ok: false, err: 'No pude guardarlo: ¿hay internet?' }));
    return true;
  }
  if (msg.type === 'crm-watch-start' && sender.tab) { watchStart(sender.tab).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'crm-watch-go') { watchGo().then(() => reply({ ok: true })); return true; }
  if (msg.type === 'crm-current' && msg.id && sender.tab && (stationOf(sender.tab.id) || (watchedTab(sender.tab.id) && ROLE === 'leader'))) { reply({ sent: false, watched: true }); return false; } // las pestañas de la estación y las del team leader no cuentan (no gestiona clientes); la de news del agente sí: abre la ficha desde ahí (como en la prueba, 1.28.0)
  if (msg.type === 'station-set' && sender.tab) { stationSet(sender.tab, String(msg.view || '')).then(reply).catch((e) => reply({ err: String(e && e.message || e) })); return true; }
  if (msg.type === 'crm-roster' && sender.tab) { stRoster(sender.tab.id, msg).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'station-scan' && sender.tab) { stScan(sender.tab.id, msg, sender.tab.url).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'station-off') { stationOff().then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'crm-current' && msg.id) { // el cliente abierto en el CRM: Vitalis lo muestra como cliente actual (en la cola queda solo el último)
    (async () => {
      if (await trialCfg()) { await trialCurrent(String(msg.id).slice(0, 60), String(msg.name || '').slice(0, 120), msg.info && typeof msg.info === 'object' ? msg.info : null); await chrome.storage.local.set({ curLast: { id: String(msg.id).slice(0, 60), sent: true, at: Date.now() } }); return true; }
      const i = msg.info && typeof msg.info === 'object' ? Object.fromEntries(['aff', 'camp', 'country'].filter((k) => msg.info[k]).map((k) => [k, String(msg.info[k]).slice(0, 80)])) : {};
      if (msg.info && typeof msg.info === 'object') { // Almendra: status, KYC y depósito de la ficha, y las llamadas de Communications (fecha, línea, segundos, motivo; sin nombres)
        for (const k of ['st', 'kyc', 'dep']) if (msg.info[k]) i[k] = String(msg.info[k]).slice(0, 60);
        if (Array.isArray(msg.info.cm)) i.cm = msg.info.cm.slice(-80).filter(Array.isArray).map((v) => [String(v[0] || '').slice(0, 16), String(v[1] || '').slice(0, 10), Number.isFinite(+v[2]) && v[2] !== null ? +v[2] : null, String(v[3] || '').slice(0, 20), v[4] === 'n' ? 'n' : 'c']);
      }
      const c = { cmd: 'actual', k: String(msg.id).slice(0, 60), r: String(msg.name || '').slice(0, 120), i, at: Date.now() };
      const done = (sent) => chrome.storage.local.set({ curLast: { id: c.k, sent, at: c.at } }).then(() => sent, () => sent); // para el ícono de la extensión
      for (const t of await vitalisTabs()) { try { const r = await chrome.tabs.sendMessage(t.id, { type: 'cmds', cmds: [c] }); if (r && r.ok) return done(true); } catch (e) {} }
      await mut((st) => ({ cmds: [...st.cmds.filter((x) => x.cmd !== 'actual'), c] }));
      return done(false);
    })().then((sent) => reply({ ok: true, sent }), () => reply({ ok: true, sent: false }));
    return true;
  }
  if (msg.type === 'crm-seen' && Array.isArray(msg.rows)) { crmSeen(msg.rows).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'crm-full' && Array.isArray(msg.ids) && sender.tab) { stViewOf(sender.tab.id).then((v) => (v === 'news' ? crmFull(msg.ids) : null)).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'seen-done' && Array.isArray(msg.keys)) { seenDone(msg.keys).then(() => deliverSeen()); return false; } // si quedaron más en cola, siguen
  if (msg.type === 'crm-watch-stop' && sender.tab) {
    watchStop(sender.tab.id).then(async () => {
      reply({ ok: true });
      // se soltó sola (esa pestaña se fue de la lista de clientes) y no queda ninguna: sin esto no llegan los avisos de new
      if (msg.auto && !Object.keys(await allW()).length && (await deskRole()) !== 'leader') {
        await alertCard({ k: 'crm:nowatch', kind: 'crm', title: 'Ninguna pestaña se actualiza sola', id: 'Elegí una en el CRM', kw: 'La que se actualizaba salió de la lista de leads. Sin una elegida no te aviso de los leads nuevos.', meta: hm(Date.now()), btns: [['crm', 'Ir al CRM', 1], ['close', 'Ok']] }, 'social');
      }
    });
    return true;
  }
  if (msg.type === 'crm-clients' && sender.tab && Array.isArray(msg.clients)) { crmClients(sender.tab.id, msg).then(reply).catch(() => reply(null)); return true; }
  if (msg.type === 'test') {
    alertItem({ k: 'test', n: 0, id: 'PRUEBA', kw: 'Así te van a llegar los avisos', due: Date.now() })
      .then(async (r) => reply({ ok: true, ...r, level: await level() }))
      .catch((e) => reply({ ok: false, err: String(e) }));
    return true;
  }
  if (msg.type === 'overlay' && msg.k) {
    (async () => {
      await dismiss(msg.k);
      if (msg.k.startsWith('crm:')) { if (msg.a === 'crm') await focusCrm(); return; }
      if (msg.k.startsWith('so:b:')) { // falla de pago: abrir Vitalis en Banking
        if (msg.a === 'open') { await openPanel(); await sendCmd({ cmd: 'banking', k: msg.k.slice(5), at: Date.now() }); }
        return;
      }
      if (msg.k.startsWith('so:c:')) { // mensaje del chat: abrir Vitalis en ese chat
        if (msg.a === 'open') { await openPanel(); await sendCmd({ cmd: 'chat', k: msg.k.slice(5), at: Date.now() }); }
        return;
      }
      if (msg.k.startsWith('so:')) { // tarjeta social: la respuesta va a Vitalis
        const id = msg.k.slice(3);
        if (msg.a.startsWith('r:')) await sendCmd({ cmd: 'reply', k: id, r: msg.a.slice(2), at: Date.now() });
        else if (msg.a === 'quiet') await sendCmd({ cmd: 'quiet', k: id, at: Date.now() });
        return;
      }
      if (msg.k === 'test') { if (msg.a === 'open') await openPanel(); return; }
      if (msg.a === 'done') {
        await mut((st) => ({ items: st.items.filter((x) => x.k !== msg.k) }));
        await chrome.alarms.clear('p:' + msg.k); await chrome.alarms.clear('s:' + msg.k);
        if (msg.k.startsWith('tr:')) await trialDockPush(); else await sendCmd({ cmd: 'done', k: msg.k, at: Date.now() });
      } else if (msg.a === 'snooze') {
        await chrome.alarms.create('s:' + msg.k, { when: Date.now() + 15 * 6e4 });
      } else if (msg.a === 'open') await openPanel();
      else if (msg.a === 'crm') await focusCrm();
    })();
    return false;
  }
  return false;
});

// cada 30 s despierto a Vitalis si está en segundo plano (Chrome frena sus relojes): se pone al día con lo social y el chat
// hace cuánto no se toca la compu (teclado o mouse, en cualquier programa): con eso Vitalis se tapa y pide el PIN
async function idleMs() {
  try {
    const st = await chrome.idle.queryState(60), now = Date.now();
    let { idleAct: act } = await chrome.storage.session.get('idleAct');
    if (st === 'active' || !act) { act = st === 'active' ? now : now - 60e3; await chrome.storage.session.set({ idleAct: act }); }
    return Math.max(0, now - act);
  } catch (e) { return null; }
}
async function tickVitalis() {
  const idle = await idleMs();
  for (const t of await vitalisTabs()) { try { await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'tick', idle }), 4000); } catch (e) {} } // una pestaña congelada no frena el resto
  // lo que quedó en cola (Vitalis estaba cargando o cerrado) se vuelve a intentar; y el aviso pendiente sigue a la vista
  const st = await state();
  if (st.crmQ.length) deliverSeen();
  if (st.leadQ.length) deliverLeads();
  if ((await liveNow()).length) { const { tab } = await cardTab(); if (tab) injectInto(tab.id); }
  if (await trialCfg()) { trialAgendaCheck().catch(() => {}); return trialBoardTick(); }
  stFlush(); // la estación (si esta compu lo es): el latido
}
chrome.alarms.get('vt').then((a) => { if (!a) chrome.alarms.create('vt', { periodInMinutes: 0.5 }); });
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === 'vt') return tickVitalis();
  if (a.name === 'crm-watch') return ensureLoop(); // revive el temporizador de 10 s si Chrome lo frenó
  if (a.name === 'st') return stLoop(); // y el de la estación
  const snooze = a.name.startsWith('s:');
  if (!snooze && !a.name.startsWith('p:')) return;
  const k = a.name.slice(2);
  const st = await state();
  const it = st.items.find((x) => x.k === k);
  if (!it) return;
  if (!snooze && st.fired[keyOf(it)]) return;
  await alertItem(it, { snooze });
});

async function openPanel() {
  const { url } = await state();
  if (!url) return;
  const [tab] = await vitalisTabs();
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}
const kOf = (nid) => nid.split('|').slice(2).join('|');

chrome.notifications.onClicked.addListener((nid) => { chrome.notifications.clear(nid); const k = kOf(nid); if (k.startsWith('crm:') || k.startsWith('tr:')) { dismiss(k); focusCrm(); } else openPanel(); });
chrome.notifications.onButtonClicked.addListener(async (nid, btn) => {
  chrome.notifications.clear(nid);
  const k = kOf(nid);
  if (k) await dismiss(k);
  if (k.startsWith('crm:')) return focusCrm();
  if (btn === 0) return k.startsWith('tr:') ? focusCrm() : openPanel();
  if (k && k !== 'test') await chrome.alarms.create('s:' + k, { when: Date.now() + 15 * 6e4 });
});

/* ---------- snippets en todo Chrome ---------- */
// al instalar o actualizar, los pongo en las pestañas que ya estaban abiertas (sin tener que recargarlas)
const VITALIS_URL = ['https://vitalis.joaquin-or24.workers.dev/*', 'https://*.joaquin-or24.workers.dev/*', 'https://vitaliscrm.netlify.app/*']; // Cloudflare (y un dominio por mesa: vitalis-<mesa>.joaquin-or24.workers.dev), y la vieja mientras dure el cambio
chrome.runtime.onInstalled.addListener(async () => {
  if (!(await trialCfg())) {
    snipMenu();
    for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })) {
      chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['snip.js'] }).catch(() => {});
    }
    for (const t of await chrome.tabs.query({ url: VITALIS_URL })) {
      chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['bridge.js'] }).catch(() => {});
    }
  }
  // las pestañas del CRM abiertas también reciben la copia nueva (si no, quedaban sin andar hasta recargarlas)
  for (const t of await chrome.tabs.query({ url: await crmUrls() })) {
    chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['crm.js'] }).catch(() => {});
  }
});
chrome.runtime.onStartup.addListener(async () => { if (!(await trialCfg())) snipMenu(); });
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.snips) snipMenu(); });
// clic derecho en cualquier campo → Snippets de Vitalis → el que quieras (por si el /atajo no anda en alguna página)
let menuT = null;
function snipMenu() {
  clearTimeout(menuT);
  menuT = setTimeout(async () => {
    if (!chrome.contextMenus || (await trialCfg())) return;
    const { snips = [] } = await chrome.storage.local.get('snips');
    await new Promise((r) => chrome.contextMenus.removeAll(r));
    chrome.contextMenus.create({ id: 'snip', title: 'Snippets de Vitalis', contexts: ['editable'] });
    if (!snips.length) { chrome.contextMenus.create({ id: 'snip:none', parentId: 'snip', title: 'Abrí Vitalis para traer tus snippets', contexts: ['editable'], enabled: false }); return; }
    for (const x of snips.slice(0, 60)) {
      const pv = (x.t || x.b || '').replace(/\s+/g, ' ').trim();
      chrome.contextMenus.create({ id: 'snip:' + x.s, parentId: 'snip', title: `/${x.s}${pv ? '  ·  ' + (pv.length > 40 ? pv.slice(0, 39) + '…' : pv) : ''}`, contexts: ['editable'] });
    }
  }, 300);
}
chrome.contextMenus && chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId || '');
  if (!id.startsWith('snip:') || !tab || tab.id == null) return;
  const { snips = [], me = '' } = await chrome.storage.local.get(['snips', 'me']);
  const x = snips.find((s) => s.s === id.slice(5));
  if (!x) return;
  const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const text = x.b.replace(/\{fecha\}/g, `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`).replace(/\{hora\}/g, `${p2(d.getHours())}:${p2(d.getMinutes())}`).replace(/\{yo\}/g, me);
  const target = { tabId: tab.id }; if (info.frameId) target.frameIds = [info.frameId];
  chrome.scripting.executeScript({ target, func: pasteSnip, args: [text] }).catch(() => {});
});
function pasteSnip(text) { // corre en la página: pega en el campo donde estás (aunque esté en un shadow DOM)
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  if (!el) return false;
  const cur = text.indexOf('{cursor}'); text = text.replace(/\{cursor\}/g, '');
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a, was = el.value;
    el.focus();
    if (!document.execCommand('insertText', false, text) || el.value === was) { el.setRangeText(text, a, b, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); }
    if (cur >= 0 && el.setSelectionRange) { const q = a + cur; el.setSelectionRange(q, q); }
    return true;
  }
  if (el.isContentEditable) {
    let ok = false;
    if (text.includes('\n')) { try { const dt = new DataTransfer(); dt.setData('text/plain', text); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); el.dispatchEvent(ev); ok = ev.defaultPrevented; } catch (e) {} }
    if (!ok) document.execCommand('insertText', false, text);
    return true;
  }
  return false;
}
