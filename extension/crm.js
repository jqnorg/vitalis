// Vitalis · en el CRM:
//   1) botón para pasar a Vitalis las ventas aprobadas que todavía no están
//   2) los clientes en "new" se anotan en el registro de Vitalis (conversión del día)
//   3) una sola pestaña del CRM (la que elegís con el botón) se actualiza cada 10 s y avisa cuando entra un cliente en "new";
//      todas las pestañas mandan al registro de Vitalis los clientes que se ven, con su status
(() => {
  // al actualizar la extensión, sw.js inyecta la copia nueva en las pestañas del CRM abiertas: la vieja se apaga sola
  const ME = {}; window.__ftdCrm = true; window.__ftdCrmMe = ME;
  const live = () => { try { return window.__ftdCrmMe === ME && !!chrome.runtime.id; } catch (e) { return false; } };

  const BRANDS = { 'crmnovaramarkets.com': 'Novara Markets', 'crmtrade24seven.com': 'Trade24Seven' };
  const host = location.hostname;
  let brand = (Object.entries(BRANDS).find(([h]) => host === h || host.endsWith('.' + h)) || [, host])[1];
  // CRMs agregados desde el ícono de la extensión ("Usar en este CRM") y datos de la mesa para el team leader
  let desk = null;
  const loadCfg = () => chrome.storage.local.get(['crmSites', 'desk']).then((st) => {
    if (st.crmSites && st.crmSites[host]) brand = st.crmSites[host];
    desk = st.desk || null;
    if (typeof render === 'function') try { render(); } catch (e) {}
  }).catch(() => {});
  loadCfg();
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.desk || ch.crmSites)) loadCfg(); }); } catch (e) {}
  const brandOf = (v) => (/novara/i.test(v) ? 'Novara Markets' : /trade\s*24|t24/i.test(v) ? 'Trade24Seven' : v);
  const z = (n) => String(n).padStart(2, '0');
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); // igual que en el panel
  const lab = (s) => norm(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const cellText = (el) => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const escH = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : (b || a + 's'));
  const VER = (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return ''; } })();
  const VNAME = (() => { try { return chrome.runtime.getManifest().version_name || VER; } catch (e) { return VER; } })(); // el nombre que se ve (Alpha-1.0); VER es el número, que es lo que compara la app
  const send = (msg) => new Promise((res) => { try { chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? null : r)); } catch (e) { res(null); } });

  // lo que no se puede perder (una llamada, un cliente nuevo): si la extensión no contesta, pruebo de nuevo
  const sendSure = async (msg, tries = 3) => { for (let i = 0; i < tries; i++) { const r = await send(msg); if (r || !live()) return r; await new Promise((ok) => setTimeout(ok, 700 * (i + 1))); } return null; };

  /* ================= tablas de la página ================= */
  const match = (l, al) => al.some((a) => l === a || l.startsWith(a + ' '));
  const idxOf = (labels, al) => { // el alias más específico primero: "client id" no es el nombre aunque empiece con "client"
    for (const a of al) { const i = labels.findIndex((l) => l === a); if (i >= 0) return i; }
    for (const a of al) { const i = labels.findIndex((l) => l.startsWith(a + ' ')); if (i >= 0) return i; }
    return -1;
  };
  // la fila de filtros del CRM (Search…, Filter…, el rango de fechas) no es un cliente
  const FORM = 'input:not([type=checkbox]):not([type=radio]):not([type=hidden]),select,textarea';
  const filterRow = (r, cells) => /filter/i.test(String(r.className || '')) || (r.querySelectorAll(FORM).length >= 2 && cells.filter((c) => cellText(c)).length <= Math.max(2, Math.floor(cells.length / 3)));
  const dataRow = (r, cells) => !filterRow(r, cells) && cells.filter((c) => cellText(c)).length >= 2;
  function tables() { // [{labels, rows: [[texto de cada celda]]}]
    const out = [];
    for (const t of document.querySelectorAll('table')) {
      const rows = [...t.rows];
      let hdr = null;
      for (const r of rows.slice(0, 5)) {
        const labels = [...r.cells].map((c) => lab(cellText(c)));
        if (labels.filter(Boolean).length >= 3 && !filterRow(r, [...r.cells])) { hdr = { r, labels }; break; }
      }
      if (!hdr) continue;
      const n = hdr.labels.length;
      let data = rows.filter((r) => r !== hdr.r && !(r.parentElement && r.parentElement.tagName === 'THEAD') && dataRow(r, [...r.cells]));
      if (!data.some((r) => r.cells.length >= n - 1)) { // encabezado fijo: los datos están en otra tabla al lado (la que tenga más filas)
        data = [];
        let box = t.parentElement;
        for (let i = 0; i < 6 && box && !data.length; i++, box = box.parentElement) {
          for (const t2 of box.querySelectorAll('table')) {
            if (t2 === t || t2.contains(t) || t.contains(t2)) continue;
            const rr = [...t2.rows].filter((r) => Math.abs(r.cells.length - n) <= 1 && dataRow(r, [...r.cells]));
            if (rr.length > data.length) data = rr;
          }
        }
      }
      out.push({ labels: hdr.labels, rows: data.map((r) => [...r.cells].map(cellText)) });
    }
    const first = document.querySelector('[role=columnheader]');
    if (first) {
      const hr = first.closest('[role=row]') || first.parentElement;
      const hc = [...hr.querySelectorAll('[role=columnheader]')];
      const byIdx = hc.every((c) => c.hasAttribute('aria-colindex')), idx = hc.map((c) => c.getAttribute('aria-colindex'));
      const rows = [...document.querySelectorAll('[role=row]')].filter((r) => r !== hr && r.querySelector('[role=gridcell],[role=cell]') && dataRow(r, [...r.querySelectorAll('[role=gridcell],[role=cell]')]));
      const ri = (r) => parseInt(r.getAttribute('aria-rowindex') || r.getAttribute('row-index'), 10);
      if (rows.length > 1 && rows.every((r) => Number.isFinite(ri(r)))) rows.sort((a, b) => ri(a) - ri(b)); // en el orden de la pantalla (la grilla reusa las filas)
      out.push({ labels: hc.map((c) => lab(cellText(c))), rows: rows.map((r) => {
        const cs = [...r.querySelectorAll('[role=gridcell],[role=cell]')];
        if (!byIdx) return cs.map(cellText);
        const by = {}; for (const c of cs) by[c.getAttribute('aria-colindex')] = cellText(c);
        return idx.map((i) => by[i] || '');
      }) });
    }
    return out;
  }

  /* ================= 1) ventas aprobadas → panel ================= */
  const COLS = {
    status: ['status', 'estado'],
    date: ['time of ftd', 'ftd time', 'ftd date', 'date of ftd', 'fecha ftd'],
    id: ['user id', 'userid', 'client id', 'customer id'],
    name: ['full name', 'client name', 'name'],
    country: ['country', 'pais'],
    camp: ['user source', 'campaign', 'source'],
    aff: ['affiliate', 'affiliate id', 'afiliado', 'afiliador'],
    amount: ['amount', 'monto'],
    desk: ['sales desk', 'desk'],
    tx: ['transaction id', 'transaction', 'tx id'],
    reg: ['registration time', 'registration date', 'registration', 'registered'],
    agent: ['agent', 'agent name', 'sales agent', 'retention agent', 'conversion agent', 'assigned agent', 'assigned to', 'owner', 'account manager', 'employee', 'sales rep', 'rep', 'agente', 'asignado', 'vendedor', 'responsable'],
    brand: ['brand', 'marca', 'platform', 'plataforma'],
  };
  function mapFtd(labels) { const m = {}; for (const k in COLS) m[k] = idxOf(labels, COLS[k]); return m; }
  const isFtdTable = (m) => m.date >= 0 && m.id >= 0 && m.amount >= 0;
  function parseDT(s) { // 17/11/2026 13:59 · 2026-11-17 13:59:00 · 11/17/2026 1:59 PM
    s = String(s || '').trim();
    let y, mo, d, h = null, mi = null, m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2}))?/);
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; if (m[4] != null) { h = +m[4]; mi = m[5]; } }
    else {
      m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?\s?m\.?)?)?/i);
      if (!m) return null;
      const a = +m[1], b = +m[2]; y = +m[3]; if (y < 100) y += 2000;
      if (b > 12 && a <= 12) { mo = a; d = b; } else { d = a; mo = b; } // día/mes, como en tu CRM
      if (m[4] != null) { h = +m[4]; mi = m[5]; if (m[6]) h = (h % 12) + (/p/i.test(m[6]) ? 12 : 0); }
    }
    const dt = new Date(y, mo - 1, d);
    if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return { date: `${y}-${z(mo)}-${z(d)}`, time: h != null ? `${z(h)}:${mi}` : '' };
  }
  function parseAmount(s) {
    s = String(s ?? '').trim().replace(/us\$|usd|uyu|u\$s|\$|\s/gi, '');
    if (!s || !/^-?[\d.,]+$/.test(s)) return NaN;
    const hasC = s.includes(','), hasD = s.includes('.');
    if (hasC && hasD) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (hasC) { const p = s.split(','); s = p.length === 2 && p[1].length !== 3 ? s.replace(',', '.') : s.replace(/,/g, ''); }
    else if (hasD) { const p = s.split('.'); if (p.length > 2 || p[1].length === 3) s = s.replace(/\./g, ''); }
    const n = Number(s); return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }
  function toSale(cells, m, off) {
    const g = (k) => (m[k] >= 0 ? (cells[m[k] + off] || '') : '');
    if (m.status >= 0 && !/success|approved|aprobad|exitos/i.test(g('status'))) return null;
    const dt = parseDT(g('date')), amount = parseAmount(g('amount')), id = g('id');
    if (!dt || !id || isNaN(amount)) return null;
    const r = m.reg >= 0 ? parseDT(g('reg')) : null;
    let reg = r ? r.date + (r.time ? ' ' + r.time : '') : dt.date;
    if (reg.slice(0, 10) > dt.date) reg = dt.date;
    const b = g('brand');
    return { date: dt.date, time: dt.time, id, name: '', country: g('country'), aff: g('aff'), camp: g('camp'), amount, tx: g('tx'), reg, brand: b ? brandOf(b) : brand, agent: g('agent'), desk: g('desk') };
  }
  let agentHead = '';
  function salesOf(t) {
    const m = mapFtd(t.labels);
    let best = [];
    for (const off of [0, 1, -1]) { // por si las filas tienen una columna de más o de menos que el encabezado
      const sales = t.rows.map((c) => toSale(c, m, off)).filter(Boolean);
      if (sales.length > best.length) best = sales;
      if (off === 0 && sales.length) break;
    }
    const seen = new Set();
    return best.filter((s) => { const k = s.id + '|' + s.tx; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function scanSales(T) {
    const C = T.filter((x) => isFtdTable(mapFtd(x.labels)));
    if (!C.length) return null;
    let t = C[0], best = null;
    for (const x of C) { const s = salesOf(x); if (!best || s.length > best.length) { best = s; t = x; } }
    const m = mapFtd(t.labels);
    agentHead = m.agent >= 0 ? String(t.labels[m.agent] || '').replace(/\b\w/g, (c) => c.toUpperCase()) : '';
    return best;
  }

  /* ================= 2) clientes en "new" ================= */
  const CL = {
    status: ['sales status', 'retention status', 'lead status', 'status', 'estado'], // si hay "Sales Status" y "Status" (el de registro), el de venta
    id: ['client id', 'user id', 'lead id', 'customer id', 'account id', 'id', 'cid'],
    name: ['full name', 'client name', 'lead name', 'name', 'client', 'nombre'],
    first: ['first name'], last: ['last name'],
    country: ['country', 'pais'],
    created: ['registration time', 'registration date', 'created at', 'created', 'registered', 'date'],
    agent: COLS.agent, camp: ['campaign', 'user source', 'utm campaign', 'source'], aff: ['affiliate', 'affiliate id', 'afiliado', 'afiliador', 'aff id'],
    call: ['last communication time', 'last communication', 'last call time', 'last call', 'last contact', 'ultima comunicacion', 'ultimo contacto'],
    note: ['last note', 'note', 'notes', 'last comment', 'comment', 'nota', 'notas'],
    ftd: ['time of ftd', 'ftd time', 'ftd date', 'fecha ftd'], desk: ['sales desk', 'desk'],
    mod: ['modified time', 'modified at', 'modified date', 'last modified', 'modified', 'updated at', 'last update'], // la estación "Clientes": el último que cambió, arriba
  };
  // la columna "Status" de algunas pestañas es la del registro (Full Registration) o la de una transacción (Success, TimeOut…): no es su status
  const NOT_SALES = /^(full|partial)?\s*registration$|^(registered|success|successful|failure|failed|time ?out|approved|rejected|cancell?ed|pending|processing|completed|error|active|inactive|verified|unverified)$/i;
  const CANON = { nuevo: 'New', hablando: 'Talking', 'llamar de nuevo': 'Call Again', 'volver a llamar': 'Call Again', 'sin respuesta': 'No Answer', 'no contesta': 'No Answer', 'colgó': 'Hang Up', colgo: 'Hang Up', 'no interesado': 'Not Interested', 'bajo potencial': 'Low Potential', 'no llamar': 'Do Not Call', 'número inválido': 'Invalid Number', 'numero invalido': 'Invalid Number', 'pago pendiente': 'Pending Payment' }; // el CRM en español
  const canon = (st) => CANON[st.toLowerCase().replace(/\s+/g, ' ')] || st;
  let clHead = null; // la tabla de clientes que encontré (para el diagnóstico)
  function scanAll(T) { // tabla con columna de estado que no sea la de FTDs: todas las filas, con su status
    const C = T.filter((x) => idxOf(x.labels, CL.status) >= 0 && !isFtdTable(mapFtd(x.labels)) && (idxOf(x.labels, CL.id) >= 0 || idxOf(x.labels, CL.name) >= 0 || idxOf(x.labels, CL.first) >= 0));
    clHead = C.length ? C[0].labels : null;
    if (!C.length) return null;
    let best = null;
    for (const x of C) { const r = clientsOf(x); if (!r.length && r.ns) continue; if (!best || r.length > best.length) best = r; } // una tabla de transacciones o de registros no es una lista de clientes
    return best;
  }
  function clientsOf(t) {
    const ix = {}; for (const k in CL) ix[k] = idxOf(t.labels, CL[k]);
    const g = (c, k) => (ix[k] >= 0 ? c[ix[k]] || '' : '');
    const out = []; out.ns = 0; out.mod = ix.mod >= 0 ? { n: 0, bad: 0, old: '' } : null; let pm = '';
    for (const c of t.rows) {
      let status = canon(g(c, 'status').trim()); if (NOT_SALES.test(status)) { status = ''; out.ns++; }
      const name = g(c, 'name') || [g(c, 'first'), g(c, 'last')].filter(Boolean).join(' ');
      const id = g(c, 'id');
      if ((!id && !name) || !status) continue;
      if (out.mod) { const m = parseDT(g(c, 'mod')), k = m ? m.date + ' ' + m.time : ''; if (k) { if (pm && k > pm) out.mod.bad++; out.mod.n++; pm = k; out.mod.old = pm; } } // ¿de la más nueva a la más vieja? (old: la más vieja de la página)
      const r = parseDT(g(c, 'created')), lc = parseDT(g(c, 'call')), fd = parseDT(g(c, 'ftd'));
      out.push({ key: id ? 'id:' + id : 'n:' + norm(name) + '|' + g(c, 'created'), id, name, country: g(c, 'country'), created: g(c, 'created'), status,
        reg: r ? r.date + (r.time ? ' ' + r.time : '') : '', agent: g(c, 'agent'), camp: g(c, 'camp'), aff: g(c, 'aff'), brand,
        call: lc && lc.time ? lc.date + ' ' + lc.time : '', note: g(c, 'note').slice(0, 200), ftd: fd ? fd.date + (fd.time ? ' ' + fd.time : '') : '', desk: g(c, 'desk').slice(0, 80) });
    }
    return out;
  }
  const scanClients = (all) => (all ? all.filter((c) => /^new\b/i.test(c.status)) : null); // los que están en "new"
  const loginPage = () => !!document.querySelector('input[type=password]');

  /* ================= cuáles ya están en el panel ================= */
  let known = null, queued = new Set();
  const qset = (q) => new Set((q || []).map((x) => norm(x.brand) + '|' + norm(x.id)));
  const prep = () => { if (known && !known.idSet) { known.idSet = new Set(known.ids || []); known.txSet = new Set(known.txs || []); } };
  chrome.storage.local.get(['known', 'importQ', 'watches', 'station', 'stationHours', 'workDay', 'desk']).then((s) => { deskJ(s.desk); deskHrs = (s.desk && s.desk.hours) || null; deskCalls = s.desk && 'calls' in s.desk ? s.desk.calls : undefined; known = s.known || null; queued = qset(s.importQ); setWatch(s.watches); setStation(s.station); stHoursCfg = s.stationHours || null; workDay = s.workDay || ''; refresh(); }).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.known) known = ch.known.newValue || null;
    if (ch.importQ) queued = qset(ch.importQ.newValue);
    if (ch.watches) setWatch(ch.watches.newValue);
    if (ch.station) setStation(ch.station.newValue);
    if (ch.stationHours) stHoursCfg = ch.stationHours.newValue || null;
    if (ch.desk) { deskJ(ch.desk.newValue); deskHrs = (ch.desk.newValue && ch.desk.newValue.hours) || null; deskCalls = ch.desk.newValue && 'calls' in ch.desk.newValue ? ch.desk.newValue.calls : undefined; }
    if (ch.workDay) workDay = ch.workDay.newValue || '';
    if (ch.known || ch.importQ || ch.watches || ch.station || ch.stationHours || ch.workDay || ch.desk) refresh();
    if (ch.dockMin && TOP) { dMin = !!ch.dockMin.newValue; dockDraw(); } // minimizada en una pestaña, minimizada en todas
  });
  const isKnown = (s) => { if (!known) return false; prep(); const b = norm(s.brand); return (s.tx && known.txSet.has(b + '|' + s.tx)) || known.idSet.has(b + '|' + norm(s.id)); };
  const isQueued = (s) => queued.has(norm(s.brand) + '|' + norm(s.id));

  /* ================= vigilancia: una sola pestaña, la que se elige con el botón ================= */
  // la elegida se actualiza cada 10 s y avisa de los new; las demás quedan quietas y solo suman clientes al registro
  let myTab = null, watches = {}, watch = null, watched = false, owner = null, noTableSince = 0;
  // estación (el Chrome del team leader): esta pestaña puede ser la de una vista; la extensión la actualiza a su ritmo, solo en horario
  const SV = [['news', 'News (New y Talking)', 10], ['trx', 'Transactions', 15], ['leads', 'Leads (todos los status)', 0]]; // solo news y FTDs (24/11/2026); leads: la lista entera, para contarlos exacto (9/12/2026)
  let stProb = '';
  const ST_HOURS = { days: [1, 2, 3, 4, 5], from: 9 * 60, to: 17 * 60 + 30 };
  let station = { views: {} }, stView = '', stHoursCfg = null, deskHrs = null, workDay = '';
  let deskJor = null, deskOff = []; // desk.jornada y desk.off (jorOf en sw.js): el horario y los feriados, si Vitalis los manda
  const deskJ = (dk) => { const j = dk && dk.jornada; deskJor = j && j.from >= 0 && j.from < 1440 && j.to >= 0 && j.to < 1440 && j.from !== j.to ? j : null; deskOff = dk && Array.isArray(dk.off) ? dk.off : []; };
  const jorTxt = () => { const J = deskJor || { from: 510, to: 30 }, f = (m, p) => String(Math.floor(m / 60)).padStart(p, '0') + ':' + String(m % 60).padStart(2, '0'); return f(J.from, 1) + ' a ' + f(J.to, 2); };
  let deskCalls; // 16/12/2026: primera y última llamada de hoy de la mesa (desk.calls); undefined = Vitalis viejo o modo prueba: el horario de antes
  const byCalls = () => !stHoursCfg && deskCalls !== undefined && !trial;
  const jornadaOn = () => { const J = deskJor || { from: 510, to: 30 }, x = J.to <= J.from, d = new Date(), m = d.getHours() * 60 + d.getMinutes(); if (x ? !(m >= J.from || m < J.to) : !(m >= J.from && m < J.to)) return false; const j = new Date(+d - (x ? J.to : 0) * 6e4), k = dayKey(j); return (j.getDay() >= 1 && j.getDay() <= 5 && !deskOff.includes(k)) || workDay === k || (!!deskCalls && deskCalls.last > 0 && dayKey(new Date(deskCalls.last)) === k); }; // 17/12/2026: de 8:30 a 00:30; sábado y domingo, con llamadas de la mesa (JORNADA en sw.js)
  const hrs = () => stHoursCfg || (deskHrs ? { days: ST_HOURS.days, ...deskHrs } : ST_HOURS); // el de la mesa (desk.hours, 15/12/2026); stationHours, el de las pruebas
  const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function setStation(s) { station = s || { views: {} }; stView = myTab == null ? '' : (Object.entries(station.views || {}).find(([, c]) => c.tabId === myTab) || [''])[0]; }
  const stInHours = () => { if (byCalls()) return jornadaOn(); const h = hrs(), d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return (h.days.includes(d.getDay()) || workDay === dayKey(d)) && m >= h.from && m < h.to; };
  // sábado o domingo, en el horario de siempre: se ofrece "Hoy trabajo" (vale solo hoy, en este Chrome)
  const stOffDay = () => { if (byCalls()) return false; const h = hrs(), d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return !h.days.includes(d.getDay()) && workDay !== dayKey(d) && m >= h.from && m < h.to; };
  const WORK_BTN = ' <button class="lnk" data-work>Hoy trabajo</button>';
  const workClick = (e) => { if (e.target.closest('[data-work]')) chrome.storage.local.set({ workDay: dayKey() }).catch(() => {}); };
  // modo prueba (vTL / vAgente): la extensión sola, sin Vitalis. Solo lee: news, llamadas y la info de la campaña. Sin ventas, snippets ni estación.
  let trial = null; // {role, joined, name, desk, code}
  const who = () => send({ type: 'whoami' }).then((r) => { myTab = r && r.tabId; trial = (r && r.trial) || null; setWatch(watches); setStation(station); refresh(); });
  who();
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.trial) who(); }); } catch (e) {}
  const trialOff = () => !!(trial && !trial.joined); // extensión de prueba sin código: no se manda nada
  function setWatch(all) {
    watches = all || {}; watch = myTab != null ? watches[myTab] || null : null; watched = !!watch;
    owner = Object.values(watches).find((w) => w && w.tabId !== myTab) || null; // otra pestaña ya tiene la vigilancia
  }
  const multiWatch = () => !!(desk && desk.role === 'leader'); // el team leader puede tener varias pestañas actualizándose
  const nWatch = () => Object.keys(watches).length;
  function autoWatch(hasTable) { // si la elegida se queda sin tabla un rato (te fuiste a otra parte del CRM), se libera
    if (myTab == null || !watched) return;
    if (hasTable || loginPage()) { noTableSince = 0; return; } // si el CRM cerró la sesión, la pestaña sigue elegida: al volver a entrar sigue sola
    if (!noTableSince) noTableSince = Date.now();
    else if (Date.now() - noTableSince > 20000) { noTableSince = 0; send({ type: 'crm-watch-stop', auto: 1 }); }
  }
  async function watchBtn() {
    if (trialOff()) { setMsg('Primero entrá con tu código: tocá el ícono de Vitalis arriba a la derecha de Chrome.', 'warn', 8000); return; }
    if (watched) { await send({ type: 'crm-watch-stop' }); return; }
    if (owner && !multiWatch()) { await send({ type: 'crm-watch-go' }); return; }
    const r = await send({ type: 'crm-watch-start' });
    if (r && r.busy) setMsg(r.max ? `Ya se actualizan ${r.max} pestañas: es el máximo.` : 'Ya se actualiza otra pestaña del CRM.', 'warn', 6000);
    else if (!r) setMsg('La extensión se actualizó: recargá la página.', 'err');
  }
  let lastInput = 0, tapAt = 0;
  // después del toque se lee cuando el CRM termina de cargar (hasta 15 s), no a los 2,5 s con la lista vieja
  const LOADING = '.ant-btn-loading,.ant-table-wrapper .ant-spin-spinning,.ant-table-loading';
  const afterTap = () => { const t0 = Date.now(); const go = () => { const busy = document.querySelector('.ant-btn-loading,.ant-table-wrapper .ant-spin-spinning,.ant-table-loading'); if (busy && Date.now() - t0 < 15000) return setTimeout(go, 700); refresh(true); }; setTimeout(go, 1500); setTimeout(() => refresh(true), 10000); setTimeout(() => refresh(true), 16000); }; // el Refresh de Advanced (ng-table) no muestra spinner de ant: se lee también a los 10 y 16 s
  for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (!live()) return false;
    if (m && m.type === 'import-result') { result(m.res); return false; }
    if (m && m.type === 'dock') { if (TOP) { dock = m.d || null; dockDraw(); } return false; } // la mini ficha: lo nuevo de Vitalis
    if (m && m.type === 'crm-sweep') { reply(sweepStep(m)); return false; } // la pestaña de Leads de la estación: un paso del recorrido (solo lee y pasa de página)
    if (m && m.type === 'crm-refresh') { // pedido de la extensión: refrescar la lista
      if (!TOP) return false; // contesta solo la página de arriba (un marco sin botón no puede ganarle la respuesta)
      if (document.hasFocus() && Date.now() - lastInput < 15000) { reply({ skipped: true }); return false; } // la estás usando: no te la muevo
      if (sweepingNow()) { reply({ skipped: true }); return false; } // en medio del recorrido de la lista de leads no se actualiza
      // el Refresh del CRM del team leader tarda ~9 s (análisis del CRM real, 16/12/2026): mientras carga no se toca de nuevo,
      // y el team leader y la estación dejan al menos 20 s entre toques (si no, el CRM queda buscando casi sin parar)
      const loading = Date.now() - tapAt < 30000 && !!document.querySelector('.ant-btn-loading,.ant-table-wrapper .ant-spin-spinning,.ant-table-loading');
      if (loading || ((multiWatch() || stView) && Date.now() - tapAt < 20000)) { reply({ skipped: true }); return false; }
      // un agente: el botón ⟳ de su CRM, si no "Search" (recarga la lista sin recargar la página), si no "Refresh".
      // El team leader y la estación: "Refresh" (con "Search" no anda): nunca tocan "Search". Si no hay botón, no se recarga la página (16/12/2026: se veía como F5).
      const vis = (b) => b.getClientRects().length > 0 && !b.disabled && b.getAttribute('aria-disabled') !== 'true'; // offsetParent es null si la barra es fija: con eso no lo encontraba
      const btns = [...document.querySelectorAll('button,a,[role=button],input[type=button],input[type=submit]')]
        .filter((b) => vis(b) && !(ui && ui.h.contains(b)) && !b.closest('tr,[role=row],form,.ant-modal,[role=dialog]')); // los de Vitalis no cuentan, ni los de una fila, un formulario o una ventana (esos cambian algo)
      const txt = (b) => cellText(b) || b.value || b.getAttribute('aria-label') || b.getAttribute('title') || '';
      const isSearch = (b) => /^\W*(search|buscar)\W*$/i.test(txt(b));
      const RE_W = /\b(refresh|refrescar|reload)\b/i, RE_C = /refresh|reload/i, cls = (b) => (typeof b.className === 'string' ? b.className : '');
      const isRe = (b) => /^\W*(refresh|actualizar|refrescar|recargar|reload)\W*$/i.test(txt(b)) || !!b.querySelector('.anticon-reload,.anticon-sync,[data-icon=reload],[data-icon=sync],[aria-label=reload],[aria-label=sync]');
      const isRe2 = (b) => !isSearch(b) && txt(b).length < 30 && (RE_W.test(txt(b)) || RE_C.test(cls(b)) || !!b.querySelector('[class*=refresh],[class*=reload]')); // último recurso: "Refresh list", class="btn-refresh"
      const rb = [...document.querySelectorAll('.refresh-btn')].map((e) => e.closest('button,a,[role=button]') || e).find((b) => vis(b) && !(ui && ui.h.contains(b))); // el botón de tu CRM
      const btn = multiWatch() || stView
        ? (btns.find(isRe) || (rb && !isSearch(rb) ? rb : null) || btns.find(isRe2))
        : (rb || btns.find(isSearch) || btns.find(isRe) || btns.find(isRe2));
      refAt = Date.now();
      if (btn) { tapAt = Date.now(); btn.click(); reply({ clicked: txt(btn).trim() || 'refresh-btn' }); afterTap(); }
      else { reply({ none: true }); setTimeout(() => refresh(true), 500); } // sin botón no recargo yo: decide sw.js (el team leader nunca; el agente, como mucho una vez cada 10 min)
      return false;
    }
    return false;
  });
  let lastReport = '';
  function report(clients, force) {
    if (!watched) return;
    const login = loginPage();
    const sig = JSON.stringify([clients ? clients.map((c) => c.key) : null, login]);
    if (!force && sig === lastReport) return;
    lastReport = sig;
    sendSure({ type: 'crm-clients', clients: clients || [], ok: !!clients, login, title: document.title }).then((r) => { if (!r && lastReport === sig) { lastReport = ''; again(); } });
  }

  // clientes en "new": van al registro de Vitalis (para la conversión del día), estés vigilando o no
  let lastLeads = '';
  function reportLeads(list) {
    if (!list || !list.length || trial) return;
    const rows = list.filter((c) => c.id || c.name).map((c) => ({ id: c.id, name: '', country: c.country, reg: c.reg }));
    const sig = rows.map((c) => c.id || c.name).join('|');
    if (sig === lastLeads) return;
    lastLeads = sig;
    sendSure({ type: 'crm-leads', clients: rows.slice(0, 300) }).then((r) => { if (!r && lastLeads === sig) { lastLeads = ''; again(); } }); // no llegó: se manda de nuevo
  }

  // todos los clientes que se ven en esta pestaña → registro de clientes de Vitalis (status, registro, agente, campaña)
  const sentSig = new Map((() => { try { return JSON.parse(sessionStorage.getItem('vitalis-seen') || '[]'); } catch (e) { return []; } })());
  const sentAt = new Map(); // cuándo lo mandé: aunque no cambie, cada 20 min va de nuevo, así Vitalis sabe que se sigue viendo (last_seen)
  const HEART = 20 * 6e4;
  const flying = new Map(); // mandados, esperando que la extensión confirme
  function reportSeen(all) {
    if (!all || !all.length || trialOff()) return;
    const rows = [], now = Date.now();
    for (const c of all) {
      if (!c.id) continue;
      const k = norm(c.brand) + '|' + norm(c.id), sig = [c.status, c.reg, c.agent, c.camp, c.aff, c.name, c.country, c.call, c.note, c.ftd, c.desk].join('|');
      if ((sentSig.get(k) === sig && now - (sentAt.get(k) || 0) < HEART) || flying.get(k) === sig) continue;
      flying.set(k, sig);
      // fresh: un New o Talking que esta pestaña nunca había mandado (un new que recién entra; pasar de página en otros status no apura nada): la extensión lo entrega al instante, lo demás lo junta (18/12/2026)
      rows.push({ k, sig, row: { id: c.id, brand: c.brand, name: '', country: c.country, status: c.status, reg: c.reg, agent: c.agent, camp: c.camp, aff: c.aff, call: c.call, note: c.note, ftd: c.ftd, desk: c.desk, ...(sentSig.has(k) || !/^(new|talking)$/i.test(String(c.status || '').trim()) ? {} : { fresh: 1 }) } });
    }
    for (let i = 0; i < rows.length; i += 300) {
      const part = rows.slice(i, i + 300);
      sendSure({ type: 'crm-seen', rows: part.map((x) => x.row) }).then((r) => {
        for (const x of part) { if (flying.get(x.k) === x.sig) flying.delete(x.k); if (r) { sentSig.set(x.k, x.sig); sentAt.set(x.k, Date.now()); } } // recién ahí cuenta como mandado
        if (r) { try { sessionStorage.setItem('vitalis-seen', JSON.stringify([...sentSig].slice(-5000))); } catch (e) {} } else again();
      });
    }
  }

  // cada toque en Omega, Gizat, Voiso o VoiceSpin (lo que va después del guión es el interno de cada agente: no se lee) = una llamada al cliente de esa ficha.
  // Se guarda solo cliente, línea y hora. La misma línea al mismo cliente en menos de 30 s cuenta una (lo resuelve la base).
  // VoiceSpin se sumó el 17/12/2026 (el dueño: "Agregaron un nuevo VOIP. 'VoiceSpin' debemos contarlo en todo el software"). El botón puede decir
  // "VoiceSpin", "Voice Spin", "Voice-Spin" o "VoiceSpin_LATAM" (nadie vio todavía cómo lo escribe el CRM): lnKey lo deja siempre en
  // 'voicespin', que es como viaja y se guarda. Las tres de antes siguen igual (palabra entera).
  const LN_ALT = 'omega\\b|gizat\\b|voiso\\b|voice[\\s_-]*spin(?![a-z])', LN_ANY = new RegExp(LN_ALT, 'i'), lnKey = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  const LINE_RE = new RegExp('^[^a-z0-9]*(' + LN_ALT + ')', 'i'); // el ícono del teléfono adelante no importa
  const GRID_CELL = '[role=gridcell],[role=row],[role=columnheader],td,th,.ag-cell'; // una celda de una tabla (el historial de llamadas de la ficha)
  // subir y "contener" también cruzando el borde de un componente con shadow DOM (la ficha del CRM real)
  const upC = (e) => e.parentElement || (e.parentNode && e.parentNode.host) || null;
  const inC = (a, b) => { for (let e = b, k = 0; e && k < 60; e = upC(e), k++) if (e === a) return true; return false; };
  function idNear(el) { // el ID de la ficha donde está el botón (el de la ficha a la vista, si hay varias)
    const { ids } = scanCur(); for (const c of ids) c.v = onTop(c.el);
    for (let e = el, k = 0; e && k < 14; e = upC(e), k++) {
      const h = ids.filter((c) => c.v && inC(e, c.el)); if (h.length) return h.sort((a, b) => b.v - a.v)[0].id;
    }
    return '';
  }
  document.addEventListener('click', (ev) => {
    if (!live()) return;
    if (isMine(ev.target)) return;
    let t0 = (ev.composedPath && ev.composedPath()[0]) || ev.target; if (t0 && t0.nodeType !== 1) t0 = t0.parentElement; // dentro de la ficha (shadow DOM), el botón de verdad
    if (!t0 || !t0.closest || (ui && ui.h.contains(t0))) return;
    let b = t0.closest('button,a,[role=button]'), m = b && (b.textContent || '').replace(/\s+/g, ' ').match(LINE_RE);
    if (!m && t0.closest(GRID_CELL)) return; // tocar una fila del historial de llamadas ("Omega" en una celda) no es llamar
    if (!m) { // el botón puede no ser un <button>: el elemento tocado o alguno de los que lo contienen, si el texto es corto y empieza con la línea
      for (let e = t0, k = 0; e && k < 4 && !m; e = e.parentElement, k++) { const tx = (e.textContent || '').replace(/\s+/g, ' ').trim(); if (tx.length <= 40 && (m = tx.match(LINE_RE))) b = e; }
    }
    if (!m) return;
    const pc = panelClient().pick, id = idNear(b) || (pc && pc.id) || idInUrl(); if (!id || trialOff()) return;
    sendSure({ type: 'crm-seen', rows: [{ id, brand, ln: lnKey(m[1]), at: new Date().toISOString() }] });
    loTap(id); // el borde pasa a la línea que sigue
    curFrom = 'panel'; sendCurrent(id, pc && pc.id === id ? pc.name : '', true); // a quien llamás es tu cliente actual
  }, true);

  // el orden en que la empresa pide llamar a cada lead (el dueño, 14/12/2026: "1era vez Omega, 2da Omega, 3era Voiso, 4ta Gizat";
  // "que primero se pinte el que va... el borde finito, que sea extremadamente discreto"): solo el botón de la línea que toca, con un borde
  // finito por dentro (outline: no mueve nada). Va con los toques de este agente a ese lead (15/12/2026: "Tiene que aparecer primero omega. Al
  // presionar omega debe marcarse omega otra vez. Al presionarse por segunda vez omega debe marcarse Voiso. Al presionarse Voiso debe marcarse
  // Gizat. Al presionarse Gizat deben quedar todas despintadas"). Antes contaba también el historial de Communications (de cualquier agente y
  // de cualquier día): un lead con llamadas viejas arrancaba sin nada marcado. Los toques se guardan en storage.local (lineTaps, 30 días),
  // así sirven en todas las pestañas y después de recargar. No cambia nada del CRM; se apaga desde el ícono (lineOrder).
  const LO_DEF = ['omega', 'omega', 'voiso', 'gizat'], LO_STYLE = '1px solid rgba(124, 92, 245, 0.75)', LO_DAYS = 30, LO_MAX = 3000;
  let loTaps = {}; // id → [ms de cada toque]
  let loOn = true; const loPainted = new Map(); // botón → su outline de antes
  const loCalls = (id) => (loTaps[id] || []).length;
  function loTap(id) {
    id = String(id || '').replace(/\D/g, ''); if (!id) return;
    const now = Date.now(), L = (loTaps[id] || []).filter((t) => now - t < LO_DAYS * 864e5);
    if (L.length && now - L[L.length - 1] < 1500) return; // un doble clic es un toque
    L.push(now); loTaps[id] = L.slice(-12);
    setTimeout(() => { if (live()) loPaint(); }, 50);
    chrome.storage.local.get('lineTaps').then((r) => { // se junta con lo de las otras pestañas
      const all = (r && r.lineTaps) || {}, mine = [...new Set([...(all[id] || []), ...loTaps[id]])].sort((a, b) => a - b).slice(-12);
      all[id] = mine; loTaps[id] = mine;
      const ks = Object.keys(all); for (const k of ks) { all[k] = all[k].filter((t) => now - t < LO_DAYS * 864e5); if (!all[k].length) delete all[k]; }
      const k2 = Object.keys(all); if (k2.length > LO_MAX) k2.sort((a, b) => all[a][all[a].length - 1] - all[b][all[b].length - 1]).slice(0, k2.length - LO_MAX).forEach((k) => delete all[k]);
      return chrome.storage.local.set({ lineTaps: all });
    }).catch(() => {});
  }
  function loPaint() {
    const want = new Set();
    if (loOn && !stView && !(trial && (!trial.joined || trial.role === 'tl')) && live()) { // en la prueba también, para el agente (15/12/2026)
      const order = desk && Array.isArray(desk.order) && desk.order.length ? desk.order : LO_DEF; // el que eligió el admin en Vitalis (teams.call_order)
      const { ids, lines } = scanCur(); // una sola pasada: el ID de cada botón, con los mismos ids (sin idNear, que vuelve a recorrer todo)
      if (lines.length) {
        for (const c of ids) c.v = onTop(c.el);
        const vis = ids.filter((c) => c.v), uid = idInUrl();
        for (const { el } of lines) {
          const m = (el.textContent || '').replace(/\s+/g, ' ').match(LINE_RE); if (!m) continue;
          let id = '';
          for (let e = el, k = 0; e && k < 14 && !id; e = upC(e), k++) { const h = vis.filter((c) => inC(e, c.el)); if (h.length) id = h.sort((a, b) => b.v - a.v)[0].id; }
          id = String(id || uid || '').replace(/\D/g, ''); if (!id) continue;
          const n = loCalls(id);
          if (order[n] === lnKey(m[1])) want.add(el);
        }
      }
    }
    for (const [e, p] of [...loPainted]) if (!want.has(e)) { // le devuelvo lo que tenía
      e.style.removeProperty('outline'); e.style.removeProperty('outline-offset');
      if (p[0]) e.style.setProperty('outline', p[0], p[1]); if (p[2]) e.style.setProperty('outline-offset', p[2], p[3]);
      loPainted.delete(e);
    }
    for (const el of want) {
      if (loPainted.has(el) && el.style.getPropertyValue('outline')) continue;
      if (!loPainted.has(el)) loPainted.set(el, [el.style.getPropertyValue('outline'), el.style.getPropertyPriority('outline'), el.style.getPropertyValue('outline-offset'), el.style.getPropertyPriority('outline-offset')]); // lo que tenía, para devolvérselo
      el.style.setProperty('outline', LO_STYLE, 'important'); el.style.setProperty('outline-offset', '-1px', 'important');
    }
  }
  chrome.storage.local.get(['lineOrder', 'lineTaps']).then((s) => { loOn = s.lineOrder !== false; loTaps = s.lineTaps || {}; loPaint(); }).catch(() => {});
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area !== 'local' || !live()) return; if (ch.lineOrder) loOn = ch.lineOrder.newValue !== false; if (ch.lineTaps) loTaps = ch.lineTaps.newValue || {}; if (ch.lineOrder || ch.lineTaps) loPaint(); }); } catch (e) {}

  // el historial de llamadas de la ficha (el dueño, 30/11/2026: "que todo salga del CRM"): cada fila dice agente · fecha y hora · línea ·
  // "Actual Call Duration: 00:00:25 Hang Up". Es la duración real de la llamada: con eso Vitalis sabe cuánto se habló sin depender del Talking.
  // Solo las mías (la fila tiene que decir mi nombre), solo lectura. Va por la misma cola que los toques, con dur (segundos) y res.
  const DUR_RE = /actual call duration\s*:?\s*(\d{1,3}):(\d{2}):(\d{2})\s*([^|]{0,40})/i;
  const LN_RE = new RegExp('\\b(' + LN_ALT + ')', 'i');
  const txtOf = (e) => { const a = []; for (const n of textNodes(e)) { const v = (n.nodeValue || '').replace(/\s+/g, ' ').trim(); if (v) a.push(v); if (a.length > 60) break; } return a.join(' '); };
  // cliente|línea|hora|dur ya mandados en esta pestaña; queda guardado al recargar el CRM, así el historial visible no se manda entero de nuevo
  // (18/12/2026: con cada recarga iban otra vez las llamadas de los últimos 7 días que se ven en la ficha)
  const logSent = new Set((() => { try { return JSON.parse(sessionStorage.getItem('vitalis-calls') || '[]'); } catch (e) { return []; } })());
  const logSave = () => { try { sessionStorage.setItem('vitalis-calls', JSON.stringify([...logSent].slice(-3000))); } catch (e) {} };
  let logAt = 0;
  function callLog() {
    // en la prueba solo se leen las llamadas de la ficha para la línea que toca y Almendra: no se manda nada (el dueño, 15/12/2026: "que no cuente
    // el tiempo hablado"); las llamadas de la prueba son los toques en Omega/Gizat/Voiso/VoiceSpin
    if (trialOff() || stView || (watched && tlOnly()) || !desk || (!trial && !desk.me) || !document.body || Date.now() - logAt < 2500) return;
    logAt = Date.now();
    const meM = trial ? null : desk.members.find((m) => m.id === desk.me), myNames = meM ? [meM.crm, meM.name].filter(Boolean).map(nn) : []; if (!myNames.length && !trial) return;
    const out = []; let cid = null; const cmNew = new Set();
    for (const n of textNodes(document.body)) {
      const t = (n.nodeValue || '').replace(/\s+/g, ' ').trim(); if (t.length < 20 || !/actual call duration/i.test(t)) continue;
      const p0 = n.parentElement; if (!p0 || isMine(p0)) continue;
      let row = null, txt = '';
      for (let e = p0, k = 0; e && k < 8; e = upC(e), k++) { // la fila: lo más chico que tenga también la fecha y la línea
        const tx = txtOf(e); if (tx.length > 500) break; // los textos de las celdas, separados (textContent los pega: "10:16Voiso")
        if (LN_RE.test(tx) && parseDT(tx) && parseDT(tx).time) { row = e; txt = tx; break; }
      }
      if (!row) continue;
      const m = txt.match(DUR_RE), ln = txt.match(LN_RE), dt = parseDT(txt); if (!m || !ln || !dt) continue;
      if (cid === null) { const p = panelClient().pick; cid = p ? p.id : ''; }
      const id = idNear(row) || cid; if (!id) continue;
      const at = new Date(dt.date + 'T' + dt.time + ':00'), dur = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]), res = (m[4] || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40);
      if (cmAdd(id, dt.date + ' ' + dt.time, lnKey(ln[1]), dur, res)) cmNew.add(String(id).replace(/\D/g, '')); // para Almendra: todas, de cualquier agente (sin el nombre)
      if (trial) continue;
      const tn = nn(txt); if (!myNames.some((x) => tn.includes(x))) continue; // la llamada de otro agente (el cliente rotó) no es mía
      if (!isFinite(at) || Date.now() - at > 7 * 864e5) continue;
      const k = id + '|' + lnKey(ln[1]) + '|' + at.getTime() + '|' + dur; if (logSent.has(k)) continue;
      logSent.add(k); out.push({ id, brand, ln: lnKey(ln[1]), at: at.toISOString(), dur, res });
      if (out.length >= 100) break;
    }
    for (const id of cmNew) { cmSave(id); if (curSent && String(curSent).replace(/\D/g, '') === id) sendCurrent(curSent, curName, true); }
    if (out.length) sendSure({ type: 'crm-seen', rows: out }).then((r) => { if (!r) { for (const x of out) logSent.delete(x.id + '|' + x.ln + '|' + new Date(x.at).getTime() + '|' + x.dur); } else logSave(); });
  }

  // en la pestaña que se actualiza: un New o Talking que desaparece de la lista ya cambió de status en el CRM (dejó de ser new).
  // Cuenta si sigue sin estar 12 s (más de una vuelta de actualización), en la misma lista, y no lo empujaron a la página siguiente los que entraron.
  let gPrev = null; const gCand = new Map(), gSent = new Set();
  function goneCheck(all) {
    if (!watched || !all || !all.length) { if (!watched) { gPrev = null; gCand.clear(); } return; }
    const loc = location.pathname + location.hash + '|' + (clHead || []).join(','), now = Date.now();
    const keyOf = (c) => norm(c.brand) + '|' + norm(c.id);
    const L = all.filter((c) => c.id), ids = L.map(keyOf), cur = new Set(ids);
    if (gPrev && gPrev.loc === loc) {
      const added = ids.filter((k) => !gPrev.set.has(k)).length;
      gPrev.ids.forEach((k, i) => {
        if (cur.has(k) || !gPrev.talk.has(k) || gCand.has(k)) return;
        if (added && ids.length >= gPrev.ids.length && i >= gPrev.ids.length - added) return; // estaba al final: lo empujaron los nuevos
        gCand.set(k, { since: now, row: gPrev.talk.get(k) });
      });
    } else gCand.clear();
    const out = [];
    for (const [k, c] of gCand) {
      if (cur.has(k)) { gCand.delete(k); gSent.delete(k); continue; }
      if (now - c.since >= 12000) { gCand.delete(k); if (!gSent.has(k)) { gSent.add(k); sentSig.delete(k); out.push({ id: c.row.id, brand: c.row.brand, gone: 1 }); } }
    }
    for (const k of ids) gSent.delete(k);
    gPrev = { loc, ids, set: cur, talk: new Map(L.filter((c) => /^(talking|new)\b/i.test(c.status)).map((c) => [keyOf(c), c])) };
    if (out.length) send({ type: 'crm-seen', rows: out });
  }

  /* ================= de quién es cada venta (columna "Sales Rep" o similar) ================= */
  const nn = (x) => norm(x).replace(/[^a-z0-9]+/g, ' ').trim();
  function repUid(txt) { // igual que en Vitalis: primero los que están en la mesa, después los desvinculados
    const t = nn(txt), all = (desk && desk.members) || [];
    if (!t || !all.length) return null;
    const pick = (L) => {
      const m = L.find((x) => x.crm && nn(x.crm) === t) || L.find((x) => nn(x.name) === t); if (m) return m.id;
      const F = L.filter((x) => !x.crm), one = (l) => (l.length === 1 ? l[0].id : null); // al que ya tiene su nombre del CRM no se lo adivina
      const r = one(F.filter((x) => { const n = nn(x.name); return t.startsWith(n) || n.startsWith(t); })); if (r) return r;
      const [f, l] = t.split(' ');
      return one(F.filter((x) => { const [a, b] = nn(x.name).split(' '); return a === f && (!l || !b || b[0] === l[0]); }));
    };
    return pick(all.filter((x) => x.act !== false)) || pick(all.filter((x) => x.act === false));
  }
  // un nombre de verdad en la columna de vendedor (alguien que ya no está en la mesa → Vitalis lo suma como desvinculado)
  const NOREP = /^(-+|n\/?a|none|null|undefined|sin asignar|no asignado|unassigned|system|sistema|admin)$/i;
  const repName = (n) => { n = String(n || '').replace(/\s+/g, ' ').trim(); return n && !NOREP.test(n) && /[a-zà-ÿ].*[a-zà-ÿ]/i.test(n) ? n : ''; };
  const firstName = (uid) => { const m = desk && desk.members.find((x) => x.id === uid); return m ? m.name.split(/\s+/)[0] : ''; };
  // las que ya mandé solas en esta pestaña (para no repetir si Vitalis no las tomó)
  const tried = new Set((() => { try { return JSON.parse(sessionStorage.getItem('vitalis-auto') || '[]'); } catch (e) { return []; } })());
  const markTried = (list) => { for (const x of list) tried.add(norm(x.brand) + '|' + norm(x.id)); try { sessionStorage.setItem('vitalis-auto', JSON.stringify([...tried].slice(-2000))); } catch (e) {} };

  /* ================= botón ================= */
  const SEAL = '<svg class="mk" viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="12" fill="#7c5cf5"/><path d="M14 19 23.4 34.6" stroke="#fff" stroke-opacity=".6" stroke-width="8" stroke-linecap="round"/><path d="M23.4 34.6 34.2 13.4" stroke="#fff" stroke-width="8" stroke-linecap="round"/></svg>';
  let trSales = null, trFtdSig = '', trFtdAt = 0; // el team leader de prueba: las transacciones que sube
  let ui = null, busy = false, msg = null, msgT = null, sales = null, clients = null, seen = null, whoSel = '', stMsg = null, stMsgT = null;
  const isLeader = () => !!(desk && (desk.role === 'leader' || desk.role === 'admin'));
  const tlOnly = () => !!(desk && desk.role === 'leader'); // el team leader no gestiona clientes (el admin sí)
  function build() {
    const h = document.createElement('div');
    h.id = 'ftd-crm-button';
    h.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646;';
    const root = h.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      .box{font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;background:#1a2332;color:#f4f4f4;border:1px solid #2a3547;border-radius:10px;padding:14px 16px;box-shadow:0 2px 6px rgba(0,0,0,.25),0 16px 40px rgba(0,0,0,.45);min-width:272px;max-width:372px}
      .h{display:flex;align-items:center;gap:8px}
      .mk{width:20px;height:20px;flex:none}
      .tag{font-weight:700;font-size:15px;letter-spacing:-.035em}
      .vv{color:#8799b5;font-size:11px;font-weight:500;margin-left:-2px}
      .t{flex:1;color:#8799b5;font-size:12px;text-align:right}
      .x{all:unset;cursor:pointer;color:#8799b5;width:24px;height:24px;display:grid;place-items:center;border-radius:8px;font-size:15px}.x:hover{background:#242f40;color:#f4f4f4}
      .sec{margin-top:10px}[hidden]{display:none!important}
      .sec+.sec{border-top:1.5px solid #242f40;padding-top:10px}
      .go{all:unset;box-sizing:border-box;display:block;width:100%;text-align:center;cursor:pointer;background:#7c5cf5;color:#fff;font-weight:700;border-radius:6px;padding:9px 14px}
      .go:hover{background:#6a4be0}
      .go[disabled]{background:#242f40;color:#8799b5;cursor:default;font-weight:600}
      .go.alt{background:#242f40;color:#f4f4f4}
      .go.alt:hover{background:#2f3b50}
      .go:focus-visible,select:focus-visible,.x:focus-visible,.lnk:focus-visible{outline:2px solid #a78bfa;outline-offset:2px}
      .row{display:flex;gap:6px;align-items:center}
      .row .go{flex:1}
      select{font:inherit;font-size:12.5px;background:#242f40;color:#f4f4f4;border:0;border-radius:6px;padding:8px 12px;width:100%;box-sizing:border-box}
      .ids{margin-top:7px;color:#8799b5;font-size:12px;word-break:break-word}
      .ids b{color:#f4f4f4;font-weight:600}
      .ids:empty{display:none}
      .st{color:#8799b5;font-size:12px;margin-bottom:7px}
      .on{color:#a78bfa;font-weight:700}
      .msg{margin-top:8px;font-size:12.5px;font-weight:500}
      .msg:empty{display:none}
      .ok{color:#34d399}.warn{color:#f7a25b}.err{color:#ff6b6b}
      .lnk{all:unset;cursor:pointer;color:#a78bfa;text-decoration:underline;margin-left:6px}
      .min .sec{display:none}
      .chev{display:none;color:#a9b6cc;font-size:17px;font-weight:700;line-height:1}
      .box.min{min-width:0;padding:8px 8px 8px 9px;border-radius:10px 0 0 10px;border-right:0;cursor:pointer}.box.min:hover{background:#242f40}
      .min .tag,.min .vv,.min .t,.min .x{display:none}.min .chev{display:block}.min .h{gap:5px}
      .box.min:focus-visible{outline:2px solid #a78bfa;outline-offset:2px}
      @keyframes vin{from{transform:translateX(32px);opacity:0}}.box.anim{animation:vin .18s ease-out}
      @media(prefers-reduced-motion:reduce){.box.anim{animation:none}}
    </style><div class="box"><div class="h"><span class="chev" aria-hidden="true">‹</span>${SEAL}<span class="tag">vitalis</span><span class="vv">${escH(VNAME)}</span><span class="t" id="t"></span><button class="x" id="min" title="Guardar al costado" aria-label="Guardar al costado">›</button></div>
      <div class="sec" id="sSales"><div class="row" id="whoRow" hidden style="margin-bottom:7px"><span class="st" style="margin:0">De</span><select id="who" style="flex:1" title="A quién se le cargan las ventas"></select></div><button class="go" id="go"></button><div class="ids" id="ids"></div><div class="msg" id="msg"></div></div>
      <div class="sec" id="sWatch"><div class="st" id="wst"></div><button class="go" id="wbtn"></button><div class="ids" id="wids"></div></div>
      <div class="sec" id="sStation" hidden><div class="st" id="stst"></div><select id="stv" aria-label="Qué vista de la estación es esta pestaña"></select><div class="ids" id="stids"></div></div></div>`;
    root.getElementById('go').addEventListener('click', () => (ui.diag ? diagnostic() : sendSales(false)));
    root.getElementById('wbtn').addEventListener('click', () => watchBtn());
    root.getElementById('wst').addEventListener('click', workClick); root.getElementById('stst').addEventListener('click', workClick);
    root.getElementById('stv').addEventListener('change', async (e) => { // estación: qué vista es esta pestaña
      const v = e.target.value, r = await send({ type: 'station-set', view: v });
      stMsg = !r || r.err ? ['err', (r && r.err) || 'La extensión se actualizó: recargá la página.'] : ['ok', (v ? 'Listo: la fijé y se actualiza sola, solo en horario. Si la cerrás, vuelve.' : 'Ya no es parte de la estación.')
        + (r.freed ? ` Las ${r.freed} pestañas de antes ya no hacen falta: podés cerrarlas.` : '')];
      clearTimeout(stMsgT); stMsgT = setTimeout(() => { stMsg = null; render(); }, 8000); render();
    });
    root.getElementById('who').addEventListener('change', (e) => { whoSel = e.target.value; render(); });
    // Guardado: queda una pestañita con el logo pegada al borde derecho y se despliega hacia la izquierda (el dueño, 18/12/2026: "en pantallas
    // chicas tapa información importante. Que se pueda desplegar de derecha a izquierda"). Queda como se dejó, en todas las pestañas (crmMin).
    const box = root.querySelector('.box');
    const setMin = (v, save) => {
      if (box.classList.contains('min') === v) return;
      box.classList.toggle('min', v); box.classList.toggle('anim', !v); h.style.right = v ? '0' : '16px';
      if (v) { box.title = 'Abrir vitalis'; box.tabIndex = 0; box.setAttribute('role', 'button'); box.setAttribute('aria-label', 'Abrir vitalis'); }
      else { box.removeAttribute('title'); box.removeAttribute('tabindex'); box.removeAttribute('role'); box.removeAttribute('aria-label'); }
      if (save) { try { chrome.storage.local.set({ crmMin: v }); } catch (e) {} }
    };
    root.getElementById('min').addEventListener('click', (e) => { e.stopPropagation(); setMin(true, true); });
    box.addEventListener('click', () => { if (box.classList.contains('min')) setMin(false, true); });
    box.addEventListener('keydown', (e) => { if (box.classList.contains('min') && e.target === box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setMin(false, true); } });
    try {
      chrome.storage.local.get('crmMin').then((x) => { if (x.crmMin) setMin(true, false); }).catch(() => {});
      chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.crmMin) setMin(!!ch.crmMin.newValue, false); });
    } catch (e) {}
    root.getElementById('wids').addEventListener('click', (e) => { if (e.target.closest('[data-diag]')) diagClients(); });
    root.getElementById('stids').addEventListener('click', (e) => { if (e.target.closest('[data-pgdiag]')) navigator.clipboard.writeText(pagerDiag()).then(() => setMsg('Copiado (sin datos de leads). Mandáselo a quien mantiene Vitalis.', 'ok', 10000), () => setMsg('No pude copiar.', 'err')); });
    root.getElementById('msg').addEventListener('click', (e) => { if (e.target.closest('[data-open]')) send({ type: 'open-panel' }); });
    for (const e of document.querySelectorAll('#ftd-crm-button')) e.remove(); // el panel de una copia vieja
    document.documentElement.appendChild(h);
    return { h, root, $: (id) => root.getElementById(id), diag: false };
  }
  function setMsg(html, cls, ms) { msg = { html, cls }; clearTimeout(msgT); if (ms) msgT = setTimeout(() => { msg = null; render(); }, ms); render(); }
  function render() {
    if (!ui) return;
    const $ = ui.$, head = [];
    // ventas
    const looksFtd = !trial && !sales && /bank|transaction/i.test(location.hash + location.pathname) && /transaction id/i.test(document.body ? document.body.innerText : '');
    ui.diag = looksFtd;
    if (trial) head.push(trial.joined ? trial.desk : 'Entrá con tu código (ícono de Vitalis)');
    if (trSales) head.push(`${plural(trSales.length, 'FTD aprobado', 'FTDs aprobados')}: se guardan`);
    $('sSales').hidden = !sales && !looksFtd;
    if (looksFtd) { head.push('no encuentro la tabla de FTDs'); $('go').disabled = false; $('go').textContent = 'Copiar diagnóstico'; $('ids').textContent = ''; }
    else if (sales) {
      const lead = isLeader(), hasCol = sales.some((s) => s.agent), mineOnly = !lead && hasCol && desk; // un agente que ve ventas de otros: solo las suyas
      const pool = mineOnly ? sales.filter((s) => repUid(s.agent) === desk.me) : sales;
      const n0 = pool.filter((s) => !isKnown(s)), espera = n0.filter(isQueued), nuevas = n0.filter((s) => !isQueued(s)), ya = pool.length - n0.length;
      const sinV = lead && hasCol ? nuevas.filter((s) => !repUid(s.agent) && !repName(s.agent)) : [];
      head.push(`${plural(pool.length, mineOnly ? 'tuya' : 'aprobada', mineOnly ? 'tuyas' : 'aprobadas')}${known ? ` · ${ya} ya en Vitalis` : ''}`);
      const go = $('go');
      if (busy) { go.disabled = true; go.textContent = 'Enviando…'; }
      else if (lead && hasCol) { // team leader con "Sales Rep": se pasan solas a cada vendedor
        go.disabled = !sinV.length;
        go.textContent = sinV.length ? `Asignar ${plural(sinV.length, 'venta sin vendedor', 'ventas sin vendedor')}` : espera.length ? `${espera.length} esperando que abras Vitalis` : nuevas.length ? 'Pasando a Vitalis…' : 'Ya están todas en Vitalis';
      }
      else if (!nuevas.length) { go.disabled = true; go.textContent = espera.length ? `${espera.length} esperando que abras Vitalis` : pool.length ? 'Ya están todas en Vitalis' : 'Sin ventas aprobadas'; }
      else { go.disabled = false; go.textContent = `Pasar ${plural(nuevas.length, 'venta nueva', 'ventas nuevas')} a Vitalis`; }
      const show = lead && hasCol ? sinV : nuevas;
      $('ids').innerHTML = lead && hasCol
        ? `<span class="on">Se pasan solas a cada vendedor (columna ${escH(agentHead || 'Sales Rep')}).</span>` + (sinV.length ? `<br><span class="warn">Sin vendedor: ${plural(sinV.length, 'venta')}</span>` : '') + (lead && hasCol ? '<br>Los que ya no están en la mesa entran como desvinculados.' : '')
        : show.length ? 'Nuevas: ' + show.slice(0, 12).map((s) => `<b>${escH(s.id)}</b>`).join(', ') + (show.length > 12 ? '…' : '') : '';
      // team leader sin columna de vendedor: elige de quién son (por defecto, de quien usa Vitalis)
      $('whoRow').hidden = !lead || hasCol;
      if (lead && !hasCol) {
        const opts = [[desk.me, 'Yo'], ...desk.members.filter((m) => m.id !== desk.me && m.act !== false).map((m) => [m.id, m.name])];
        if (!opts.some((o) => o[0] === whoSel)) whoSel = opts[0][0];
        const sel = $('who'), sig = opts.map((o) => o[0]).join();
        if (sel.dataset.sig !== sig) { sel.innerHTML = opts.map(([v, l]) => `<option value="${escH(v)}">${escH(l)}</option>`).join(''); sel.dataset.sig = sig; }
        sel.value = whoSel;
      }
    }
    $('msg').className = 'msg ' + (msg ? msg.cls : '');
    $('msg').innerHTML = msg ? msg.html : (sales && !known && !trial ? '<span class="warn">Abrí Vitalis una vez para saber cuáles ya están.</span>' : '');
    // vigilancia: una sola pestaña se actualiza; las demás suman clientes
    // estación: el team leader (o el admin) elige qué vista es esta pestaña; esa ya no hace falta elegirla para actualizarse
    const stOk = (!trial || trTL()) && isLeader() && !!(sales || seen || stView || rosPage || trSales); // en la prueba, el team leader: News y Transactions
    $('sStation').hidden = !stOk;
    if (stOk) {
      const other = new Set(Object.entries(station.views || {}).filter(([, c]) => c.tabId !== myTab).map(([k]) => k));
      const opts = [['', 'No es parte de la estación'], ...SV.filter(([k]) => !(trial && k === 'leads')).map(([k, n, e]) => [k, `${n}${e ? `, cada ${e < 60 ? e + ' s' : e / 60 + ' min'}` : ': se recorre sola'}${other.has(k) ? ' (ya hay una: la reemplaza)' : ''}`])];
      const sel = $('stv'), sig = opts.map((o) => o.join(':')).join('|');
      if (sel.dataset.sig !== sig) { sel.innerHTML = opts.map(([v, l]) => `<option value="${v}">${escH(l)}</option>`).join(''); sel.dataset.sig = sig; }
      sel.value = stView;
      const sv = SV.find((x) => x[0] === stView), nv = Object.keys(station.views || {}).length;
      $('stst').innerHTML = stView ? `<span class="on">Estación: la pestaña de ${escH(sv ? sv[1].replace(/ \(.*/, '') : stView)}</span>${stInHours() ? '' : stOffDay() ? ' · hoy no es día hábil, quieta. ¿Te tocó trabajar?' + WORK_BTN : (byCalls() ? ` · quieta (anda de ${jorTxt()})` : ' · fuera de horario, quieta')}` : `Estación${nv ? ` · ${plural(nv, 'vista', 'vistas')}` : ''}: ¿qué vista es esta pestaña?`;
      const LP = { paginado: 'No encuentro el paginado de la lista.', columnas: 'Le faltan columnas: tiene que tener ID, la fecha de registro, Sales Rep y Sales Status.', orden: 'No está ordenada por fecha de registro: tocá esa columna hasta que quede la más nueva arriba.',
        tope: 'Son demasiadas páginas: filtrala por tu mesa y poné 100 por página.', filtro: 'No está filtrada por tu mesa.', 'sin-lectura': 'No pude leerla entera tres veces seguidas: fijate que cargue bien y que el paginado ande.' };
      const lp = stView === 'leads' && !stMsg ? LP[stProb] : '';
      $('stids').className = 'ids' + (stMsg ? ' ' + stMsg[0] : lp ? ' err' : '');
      $('stids').innerHTML = stMsg ? escH(stMsg[1]) : lp ? lp + (stProb === 'paginado' || stProb === 'columnas' ? ' <button class="lnk" data-pgdiag>Copiar diagnóstico</button>' : '')
        : stView === 'leads' ? 'Fijada. Que quede la lista de leads de tu mesa con todos los status, ordenada por fecha de registro (la más nueva arriba) y 100 por página. Se recorre sola para contar los leads exacto.'
          + (sweepingNow() ? ' <b>Leyendo…</b>' : swLast && swLast.n ? ` Última lectura: ${plural(swLast.n, 'lead')} en ${plural(swLast.pages || 1, 'página')}.` : '')
        : stView === 'news' ? 'Fijada. Que quede filtrada en New y Talking, con la columna Sales Status y 100 por página.' : stView ? 'Fijada: se actualiza sola y, si la cerrás, vuelve.' : '';
    }
    $('sWatch').hidden = !(sales || seen) || !!stView;
    if ((sales || seen) && !stView) {
      const n = clients ? clients.length : 0, b = $('wbtn');
      if (clients && !sales) head.push(`${n} en new`);
      const tot = seen && seen.length ? ` · ${plural(seen.length, 'lead')} a la vista` : '';
      if (watched) {
        $('wst').innerHTML = `<span class="on">${stInHours() ? 'Esta pestaña se actualiza sola cada 10 s' : stOffDay() ? 'Hoy no es día hábil: esta pestaña no se actualiza.' : (byCalls() ? 'Quieta: se actualiza de ' + jorTxt() + ' (el fin de semana, con la primera llamada de la mesa)' : 'Fuera de horario: esta pestaña no se actualiza (vuelve a las 9)')}</span>${stOffDay() ? ' ¿Te tocó trabajar?' + WORK_BTN : ''}${multiWatch() && nWatch() > 1 ? ` · ${nWatch()} pestañas en total` : ''}${clients ? ' · ' + plural(n, 'lead') + ' en new' : ''}${watch && watch.lastRefresh ? ' · ' + new Date(watch.lastRefresh).toTimeString().slice(0, 8) : ''}`;
        b.textContent = 'Dejar de actualizar'; b.className = 'go alt';
      } else if (owner && multiWatch()) {
        $('wst').innerHTML = `Se ${nWatch() === 1 ? 'actualiza otra pestaña' : `actualizan ${nWatch()} pestañas`}. Esta suma leads al registro${tot}.`;
        b.textContent = 'Actualizar esta también'; b.className = 'go';
      } else if (owner) {
        $('wst').innerHTML = `Se actualiza otra pestaña${owner.title ? ` (${escH(String(owner.title).slice(0, 40))})` : ''}. Esta suma leads al registro${tot}.`;
        b.textContent = 'Ir a esa pestaña'; b.className = 'go alt';
      } else {
        $('wst').innerHTML = `Ninguna pestaña se actualiza sola. Esta suma leads al registro${tot}.`;
        b.textContent = 'Actualizar esta pestaña'; b.className = 'go';
      }
      $('wids').innerHTML = unread() ? '<span class="warn">Veo la tabla de leads pero no leo las filas.</span><button class="lnk" data-diag>Copiar diagnóstico</button>'
        : watched && clients && clients.length ? 'En new: ' + clients.slice(0, 10).map((c) => `<b>${escH(c.id || c.name)}</b>`).join(', ') + (clients.length > 10 ? '…' : '') : '';
    }
    $('t').textContent = head.join(' · ');
  }
  function retire() { try { obs.disconnect(); } catch (e) {} if (ui) { ui.h.remove(); ui = null; } if (dk) { dk.h.remove(); dk = null; } clearInterval(dTimer); }
  /* ================= la mini ficha de Vitalis (abajo a la izquierda) ================= */
  // El cliente actual en corto, el siguiente new y el turno: lo manda Vitalis y acá no se escribe nada en el CRM.
  // Se minimiza (queda una pastilla, en todas las pestañas). El comentario se escribe acá y se copia solo en inglés.
  const TOP = (() => { try { return window.top === window; } catch (e) { return false; } })();
  let dock = null, dk = null, dMin = false, dPayOpen = false, dPay = { id: '', t: '', all: false }, dSkip = 0, dDrafts = {}, dTimer = null, dTicks = 0, dDraftT = null, trObj = null;
  const dEn = new Map(), DK_OLD = 3 * 6e4;
  const mmss = (ms) => { const x = Math.max(0, Math.floor(ms / 1000)); return z(Math.floor(x / 60)) + ':' + z(x % 60); };
  const brLab = (t) => (t.k ? `descanso ${t.k}'` : 'baño');
  const DK_CSS = `.dk{font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;color:#f4f4f4}
    .box{background:#1a2332;border:1px solid #2a3547;border-radius:10px;box-shadow:0 2px 6px rgba(0,0,0,.25),0 16px 40px rgba(0,0,0,.45);width:320px;max-height:min(62vh,600px);display:flex;flex-direction:column;overflow:hidden}
    .h{display:flex;align-items:center;gap:8px;padding:10px 10px 8px 14px}.mk{width:20px;height:20px;flex:none}
    .tag{font-weight:700;font-size:15px;letter-spacing:-.035em}.t{flex:1;color:#8799b5;font-size:12px;text-align:right}
    .x{all:unset;cursor:pointer;color:#8799b5;width:28px;height:28px;display:grid;place-items:center;border-radius:8px;font-size:18px;font-weight:700}.x:hover{background:#242f40;color:#f4f4f4}
    .bd{overflow:auto;padding:0 14px 12px;min-height:0}.ft{flex:none;border-top:1.5px solid #242f40;padding:2px 14px 12px}.ft:has(#nx:empty):has(#tu:empty){display:none}#nx:empty,#tu:empty{display:none}#nx+#tu:not(:empty){margin-top:2px}[hidden]{display:none!important}
    .sec{border-top:1.5px solid #242f40;padding-top:4px;margin-top:12px}.sec:empty{display:none}
    .stop{font-weight:700;border-radius:6px;padding:7px 10px;margin-bottom:8px;font-size:13.5px}
    .stop.err{background:#3a1620;color:#ff6b6b}.stop.ok{background:#0f2e25;color:#34d399}
    .cid{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.cid b{font-size:18px;letter-spacing:-.02em}.nm{font-weight:600}
    .meta{color:#8799b5;font-size:12px;margin:1px 0 6px}
    .kv{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid #242f40;font-size:12.5px}
    .kv span{color:#8799b5;flex:none}.kv b{font-weight:600;text-align:right}.kv i{color:#8799b5;font-weight:400;font-style:normal}
    .falta{margin-top:8px;background:#2b2214;border:1px solid #a16207;color:#f7c54b;border-radius:6px;padding:6px 10px;font-size:12.5px;font-weight:600}
    .lb{display:block;color:#8799b5;font-size:11.5px;font-weight:700;margin:12px 0 5px;text-transform:lowercase}.lb i{font-style:normal;font-weight:500}
    .coms p{margin:0 0 6px;font-size:12.5px;background:#242f40;border-radius:6px;padding:6px 9px;word-break:break-word}.coms i{color:#8799b5;font-style:normal;font-size:11.5px}
    details{margin-top:12px;background:#242f40;border-radius:8px;padding:0 10px}
    summary{cursor:pointer;font-weight:700;padding:9px 0;list-style:none;display:flex;gap:7px;align-items:center}summary::-webkit-details-marker{display:none}
    summary::before{content:'';width:0;height:0;border-left:5px solid #8799b5;border-top:4px solid transparent;border-bottom:4px solid transparent;transition:transform .15s}
    details[open] summary::before{transform:rotate(90deg)}details[open]{padding-bottom:10px}#payp{color:#8799b5;font-weight:500}
    .seg{display:flex;gap:6px}.seg button{all:unset;box-sizing:border-box;flex:1;text-align:center;cursor:pointer;background:#242f40;border-radius:6px;padding:7px 6px;font-weight:600;font-size:13px}
    .seg button:hover{border-color:#8799b5}.seg button.on{border-color:#a78bfa;background:#2a2550;color:#a78bfa}.seg button.no{color:#526177}
    .op{background:#242f40;border-radius:8px;padding:8px 11px;margin-bottom:6px;font-size:12.5px}.opn{color:#a9b6cc;font-size:12px;margin-top:2px}
    .bad{color:#ff6b6b;font-size:12px;margin:6px 0 0}
    textarea,input[type=text]{box-sizing:border-box;width:100%;font:inherit;font-size:13px;border:1.5px solid #2f3b50;border-radius:8px;padding:8px 10px;resize:vertical;color:#f4f4f4;background:#101927}textarea{min-height:64px}input[type=text]{resize:none;margin-bottom:6px}input[type=text]:focus{outline:none;border-color:#a78bfa}
    textarea:focus{outline:none;border-color:#a78bfa;box-shadow:0 0 0 2px #a78bfa44}
    .row{display:flex;gap:8px;margin-top:6px;align-items:center}.row .go{flex:1}
    .go{all:unset;box-sizing:border-box;display:block;text-align:center;cursor:pointer;background:#7c5cf5;color:#fff;font-weight:700;border-radius:6px;padding:9px 14px}
    .go:hover{background:#6a4be0}.go[disabled]{opacity:.6;cursor:default}.go.alt{background:#242f40;color:#f4f4f4}.go.alt:hover{background:#2f3b50}
    .go.sm{padding:6px 10px;font-size:12.5px;flex:none}
    .lnk{all:unset;cursor:pointer;color:#a78bfa;font-weight:600;font-size:12.5px;text-decoration:underline;margin-top:8px;display:inline-block}
    .msg{font-size:12.5px;margin-top:6px;font-weight:600}.msg:empty{display:none}
    .en{margin-top:4px;background:#242f40;border-radius:6px;padding:6px 9px;color:#f4f4f4;font-weight:400;max-height:96px;overflow:auto;white-space:pre-wrap}
    .ok{color:#34d399}.warn{color:#f7c54b}.err{color:#ff6b6b}
    .note{color:#8799b5;font-size:12.5px;margin:6px 0}.note.warn{color:#f7c54b}
    .nr{display:flex;align-items:center;gap:8px}.nx-o{all:unset;cursor:pointer;color:#a78bfa;font-weight:600;font-size:12px;margin-left:4px;text-decoration:underline}.nt{flex:1;min-width:0}.nt b{font-size:15px}.why{color:#a9b6cc;font-size:12px}
    .tb3{display:flex;gap:6px;margin-top:8px}.tb{all:unset;box-sizing:border-box;flex:1;text-align:center;cursor:pointer;background:#242f40;border-radius:6px;padding:9px 4px;font-weight:700;font-size:13px}
    .tb:hover{background:#2f3b50}.tb[disabled]{opacity:.5}
    .trow{display:flex;align-items:center;gap:8px;margin-top:8px}.brk{flex:1;font-weight:600}.brk b{font-variant-numeric:tabular-nums;margin-left:4px}.brk b.hot{color:#ff6b6b}
    .pill{display:none;align-items:center;gap:8px;background:#1a2332;border:1px solid #2a3547;border-radius:6px;padding:8px 14px 8px 10px;box-shadow:0 2px 6px rgba(0,0,0,.25),0 16px 40px rgba(0,0,0,.45);cursor:pointer;font-weight:600;font-size:12.5px;color:#f4f4f4}
    .pill .mk{width:18px;height:18px}.pill .plus{color:#8799b5;font-weight:700;font-size:15px;line-height:1}.pill.stp{color:#ff6b6b}
    .min .pill{display:inline-flex}.min .box{display:none}
    .bdg{font-size:11.5px;font-weight:700;border-radius:6px;padding:1px 8px;border:1px solid}.bdg.w{background:#2b2214;color:#f7c54b;border-color:#a16207}.bdg.ok{background:#0f2e25;color:#34d399;border-color:#1f6b4f}
    .pf label{display:block;color:#a9b6cc;font-size:12px;font-weight:700;margin:8px 0 3px}.pf label i{color:#ff6b6b;font-style:normal}.pf label .o{color:#8799b5;font-weight:500}
    .pf input[type=text],.pf input[type=number],.pf select{box-sizing:border-box;width:100%;font:inherit;font-size:13px;border:1.5px solid #2f3b50;border-radius:8px;padding:7px 9px;color:#f4f4f4;background:#101927;height:36px}
    .pf input:focus,.pf select:focus{outline:none;border-color:#a78bfa;box-shadow:0 0 0 2px #a78bfa44}.pf textarea{min-height:48px}
    .pf label.ck{display:flex;align-items:center;gap:8px;color:#f4f4f4;font-size:13px;font-weight:600;cursor:pointer;margin:9px 0 2px}.pf .ck input{width:17px;height:17px;margin:0;accent-color:#a78bfa}
    .two{display:flex;gap:8px}.two>div:first-child{width:70px;flex:none}.two>div:last-child{flex:1;min-width:0}
    .pst{margin:5px 0 0;font-size:12.5px;color:#a9b6cc}.pst:empty{display:none}.pst b{color:#f4f4f4}
    .pf .row{margin-top:10px}
    input[type=time]{box-sizing:border-box;flex:1;font:inherit;font-size:14px;border:1.5px solid #2f3b50;border-radius:8px;padding:7px 9px;color:#f4f4f4;background:#101927;color-scheme:dark;height:38px}input[type=time]:focus{outline:none;border-color:#a78bfa}
    .op.ag b{color:#a78bfa}
    .tr #cmt,.tr #cmt+.row,.tr #pay,.tr .lb.cm,.tr #cmsg{display:none}
    .ex{all:unset;display:inline-block;cursor:pointer;color:#a78bfa;font-weight:700;font-size:12.5px;margin-right:6px;background:#2a2550;border-radius:999px;padding:3px 12px}.ex:hover{background:#352e66}.big .box{zoom:1.6;max-height:min(55vh,550px)}
    .tr.big .box{zoom:1.45;max-height:min(60vh,600px)} /* agrandar = todo más grande, letra incluida (el dueño, 15/12/2026: "aun en agrandar, el texto sigue siendo extremadamente chico") */
    .tr .box{width:380px;max-height:min(72vh,720px)}.tr{font-size:15px}.tr .kv{font-size:15px;padding:7px 0}.tr .lb{font-size:13px;margin:12px 0 6px}.tr .cid b{font-size:22px}.tr .nm{font-size:15px;color:#8799b5}.tr .note{font-size:14px}.tr .op{font-size:14.5px}.tr .opn{font-size:14px}.tr .go{font-size:15px;padding:10px 12px}.tr .lnk{font-size:14px}.tr #nx .kv{font-size:15px}
    :focus-visible{outline:2px solid #a78bfa;outline-offset:2px}`;
  if (TOP) {
    chrome.storage.local.get(['dockMin', 'dockBig']).then((x) => { dMin = !!x.dockMin; dBig = !!x.dockBig; dockDraw(); }).catch(() => {});
    send({ type: 'dock-get' }).then((r) => { if (r) { dock = r.d || null; dDrafts = r.drafts || {}; dockDraw(); } });
  }
  const dockShow = () => !!(TOP && dock && !dock.off && !stView && document.body && !loginPage());
  // la mini ficha de la prueba: el cliente abierto, la info de su campaña (con el número del afiliador), el siguiente new y tus números de hoy
  let dCamp = { id: '', open: false };
  function dockTrialHTML(c) {
    if (!c) return `<p class="note">Abrí un lead en el CRM (o tocá Omega/Gizat/Voiso/VoiceSpin) y acá te muestro su campaña.</p>`;
    const camps = c.camps, mine = camps ? camps.find((x) => x.mine) : null, others = camps ? camps.filter((x) => !x.mine) : [];
    const ed = dCamp.id === c.id && dCamp.open;
    let h = `<div class="cid"><b>${escH(c.id)}</b>${c.country ? `<span class="nm">${escH(c.country)}</span>` : ''}</div>`;
    return h + (trial && trial.role === 'tl' ? '' : dockAgHTML(dock.ag)) + dockCampHTML(c);
  }
  // la campaña del cliente: afiliador · campaña · país, el monto mínimo y qué ve en el anuncio (se ven y se escriben acá; lo pidió el dueño, 27/11/2026)
  function dockCampHTML(c) {
    const camps = c.camps, mine = camps ? camps.find((x) => x.mine) : null, others = camps ? camps.filter((x) => !x.mine) : [];
    const ed = dCamp.id === c.id && dCamp.open;
    let h = `<span class="lb">Campaña</span>`;
    if (!c.aff && !c.camp) h += `<p class="note">No sé de qué campaña es: cuando lo vea en una lista del CRM (con Affiliate y User Source) lo aprendo.</p>`;
    else {
      h += `<div class="kv"><span>afiliador</span><b>${c.aff ? escH(c.aff) : '<i>?</i>'}</b></div><div class="kv"><span>campaña</span><b>${c.camp ? escH(c.camp) : '<i>?</i>'}</b></div><div class="kv"><span>país</span><b>${c.country ? escH(c.country) : '<i>?</i>'}</b></div>`;
      if (camps == null) h += `<p class="note warn">No pude traer la info de la campaña: ¿hay internet?</p>`;
      else if (ed) h += `<div class="pf"><label for="cmin">Monto mínimo del anuncio</label><input id="cmin" type="text" maxlength="60" value="${escH(mine && mine.min ? mine.min : '')}" placeholder="250 USD">
        <label for="cad">¿Qué ve la persona en el anuncio?</label><textarea id="cad" rows="3" maxlength="2000" placeholder="Invertí desde 250 USD con el banco…">${escH(mine && mine.ad ? mine.ad : '')}</textarea>
        <div class="row"><button class="go" data-cs="1">Guardar</button><button class="go alt sm" data-cx="1">Cancelar</button></div><div class="msg" id="csmsg"></div></div>`;
      else if (mine && (mine.min || mine.ad)) h += `<div class="op"><b>${mine.min ? 'mínimo ' + escH(mine.min) : 'Sin monto mínimo cargado'}</b>${mine.ad ? `<div class="opn">${escH(mine.ad)}</div>` : ''}</div><button class="lnk" data-ce="1" style="margin-top:2px">editar</button>`;
      else h += `<p class="note">Todavía no sabemos el monto mínimo ni qué ve en el anuncio. ${c.camp ? '<button class="lnk" data-ce="1" style="margin:0">agregar</button>' : ''}</p>`;
      if (others.length) h += `<p class="note">Otras de ${escH(c.aff || '?')}${c.country ? ' en ' + escH(c.country) : ''}: ${others.map((x) => `<b>${escH(x.camp)}</b>${x.min ? ' (mín. ' + escH(x.min) + ')' : ''}`).join(', ')}</p>`;
    }
    return h;
  }
  // la agenda de la prueba (15/12/2026): agendar el lead abierto con un toque; avisa a la hora y queda en el ícono de la extensión
  const agWhen = (t) => { const d = new Date(t), n = new Date(), hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; const td = new Date(n.getFullYear(), n.getMonth(), n.getDate()), dd = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - td) / 864e5); return (dd === 0 ? 'hoy ' : dd === 1 ? 'mañana ' : `${d.getDate()}/${d.getMonth() + 1} `) + hh; };
  const dockAgHTML = (ag) => `<span class="lb">Agenda</span>` + (ag
    ? `<div class="op ag"><b>Agendado: ${agWhen(ag.due)}</b></div><div class="row"><button class="go alt sm" data-agx="1">Quitar</button></div>`
    : `<div class="tb3"><button class="tb" data-ag="30">30 min</button><button class="tb" data-ag="60">1 h</button><button class="tb" data-ag="120">2 h</button><button class="tb" data-ag="m">mañana 10:00</button></div>
       <div class="row"><input type="time" id="agt" aria-label="hora"><button class="go sm" data-agh="1">Agendar</button></div><div class="msg" id="agmsg"></div>`);
  function agDue(v) { // minutos desde ahora, "m" = el próximo día hábil a las 10, o la hora de hoy (si ya pasó, mañana)
    const n = new Date();
    if (v === 'm') { const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 10, 0); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d.getTime(); }
    if (/^\d+$/.test(v)) return Date.now() + (+v) * 6e4;
    const m = String(v).match(/^(\d{1,2}):(\d{2})$/); if (!m) return 0;
    const d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), +m[1], +m[2]); if (d.getTime() <= Date.now() + 6e4) { d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); } return d.getTime();
  }
  const dockStatsHTML = (s) => (!s ? '' : `<span class="lb">Tus news de hoy</span><div class="kv"><span>Te llegaron</span><b>${s.news}</b></div><div class="kv"><span>Llamados</span><b>${s.called} de ${s.news}</b></div><div class="kv"><span>Al new en</span><b>${s.med == null ? '<i>—</i>' : (Math.round(s.med) + ' min') + (s.slow ? ` <i>· ${s.slow} pasaron de 5</i>` : '')}</b></div><span class="lb">Llamadas de hoy</span><div class="kv"><span>Llamadas</span><b>${s.calls}</b></div>`);
  function dockTrialDraw(cl) {
    const $ = dk.$;
    $('dk').classList.add('tr'); $('cl').hidden = false;
    const a = dk.root.activeElement, keep = !!(a && (a.id === 'cmin' || a.id === 'cad' || a.id === 'agt'));
    if (!keep) $('clh').innerHTML = dockTrialHTML(cl) + dockStatsHTML(dock.stats);
    $('clc').innerHTML = ''; // (el depósito ya no está en la mini ficha: #payb no existe; borrarlo tiraba un error en cada dibujo de la prueba)
    if (dk.clId !== (cl ? cl.id : '')) { dk.clId = cl ? cl.id : ''; dCamp = { id: '', open: false }; }
  }
  async function dockCampSave() {
    const c = dock && dock.cl; if (!c || !dk || !dk.$('cmin')) return;
    const b = dk.root.querySelector('[data-cs]'), m = dk.$('csmsg'); b.disabled = true; b.textContent = 'Guardando…';
    const r = await send({ type: 'dock-camp-set', aff: c.aff, camp: c.camp, country: c.country || '', min: dk.$('cmin').value.trim(), ad: dk.$('cad').value.trim() });
    if (!r || !r.ok) { b.disabled = false; b.textContent = 'Guardar'; m.className = 'msg err'; m.textContent = (r && r.err) || 'No pude guardarlo.'; return; }
    dCamp = { id: c.id, open: false }; dockDraw(); // la extensión ya mandó la ficha de nuevo con lo guardado
  }
  function dockVis() { if (dockShow() !== !!dk) dockDraw(); } // la pestaña pasó a ser de la estación, o el CRM pidió login
  function dockBuild() {
    for (const e of document.querySelectorAll('#vitalis-dock')) e.remove(); // la de una copia vieja
    const h = document.createElement('div');
    h.id = 'vitalis-dock';
    h.style.cssText = 'all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483645;';
    const root = h.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${DK_CSS}</style><div class="dk" id="dk">
      <div class="pill" id="pill" role="button" tabindex="0" aria-label="Abrir la ficha de Vitalis">${SEAL}<b class="tag">vitalis</b><span id="pt"></span><span class="plus" aria-hidden="true">+</span></div>
      <div class="box" id="box"><div class="h">${SEAL}<span class="tag">vitalis</span><span class="t" id="ht"></span><button class="ex" id="dbig" type="button" title="Agrandar o achicar la ficha">agrandar</button><button class="x" id="dmin" title="Minimizar" aria-label="Minimizar">–</button></div>
        <div class="bd"><div id="info"></div>
          <div id="cl"><div id="clh"></div><div class="msg" id="cmsg"></div><div id="clc"></div></div></div>
        <div class="ft" id="ft"><div id="nx"></div><div id="tu"></div></div></div></div>`;
    const $ = (id) => root.getElementById(id);
    // las teclas que se escriben acá no le llegan al CRM (sus atajos); espacio, Tab y Enter sí, para los snippets
    root.addEventListener('keydown', (e) => { if (!/^( |Tab|Enter)$/.test(e.key)) e.stopPropagation(); });
    for (const ev of ['keyup', 'keypress']) root.addEventListener(ev, (e) => e.stopPropagation());
    $('pill').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dockMin(false); } });
    root.addEventListener('click', (e) => dockClick(e));
    document.documentElement.appendChild(h);
    return { h, root, $, clId: '' };
  }
  // agrandar la ficha (el dueño, 15/12/2026: "que se pueda extender el tamaño del panel… donde está la información de la campaña"; eligió
  // la C de tres opciones en capturas: un solo botón agrandar / achicar). En la prueba y en la oficial ("lo que esté mejor de la de prueba también en la oficial"); queda elegido en ese Chrome (dockBig).
  let dBig = false;
  function dockBigSet(v) { dBig = v; try { chrome.storage.local.set({ dockBig: v }); } catch (e) {} dockDraw(); }
  function dockMin(v) { dMin = v; try { chrome.storage.local.set({ dockMin: v }); } catch (e) {} dockDraw(); }
  function dockDraw() {
    if (!TOP || !live()) return;
    if (!dockShow()) { if (dk) { dk.h.remove(); dk = null; } clearInterval(dTimer); dTimer = null; return; }
    if (!dk || !dk.h.isConnected) dk = dockBuild();
    const $ = dk.$, now = Date.now(), old = now - (dock.at || 0) > DK_OLD, lk = !!dock.locked, cl = lk ? null : dock.cl || null, tu = dock.tu || {};
    $('dk').classList.toggle('min', dMin); $('dk').classList.toggle('big', dBig); $('dbig').textContent = dBig ? 'achicar' : 'agrandar';
    $('pill').classList.toggle('stp', !!(cl && cl.stop === 'dnc'));
    $('pt').textContent = lk ? '· tapado' : cl ? `· ${cl.id}${cl.stop === 'dnc' ? ' · No llamar' : ''}` : '';
    $('ht').textContent = lk ? 'tapado' : old ? 'Vitalis no contesta' : '';
    $('info').innerHTML = lk ? '<p class="note">Vitalis está tapado: poné tu PIN para ver al lead.</p><button class="go alt" data-a="abrir">Abrir Vitalis</button>'
      : old ? `<p class="note warn">Vitalis no contesta desde hace ${Math.round((now - dock.at) / 6e4)} min: esto puede estar viejo.</p><button class="go alt" data-a="abrir">Abrir Vitalis</button>` : '';
    if (dock.trial) { $('ht').textContent = dock.me ? `${dock.me.desk} · ${dock.me.name}` : ''; $('info').innerHTML = ''; dockTrialDraw(cl); dockNext(cl, false); $('tu').innerHTML = ''; return; }
    $('cl').hidden = !cl;
    if (!cl && dk.clId) { dk.clId = ''; $('clh').innerHTML = ''; $('clc').innerHTML = ''; $('cmsg').textContent = ''; } // tapado o sin cliente: nada del cliente queda en la página
    if (cl) { // el cliente, su status y su campaña (afiliador · campaña · país, mínimo y anuncio); sin comentario ni depósito (el dueño, 27/11/2026: "más nada")
      const a = dk.root.activeElement, keep = dCamp.open && !!(a && (a.id === 'cmin' || a.id === 'cad')); // escribiendo el anuncio no se redibuja
      if (!keep) $('clh').innerHTML = dockClHTML(cl);
      if (dk.clId !== cl.id) { dk.clId = cl.id; $('cmsg').textContent = ''; dCamp = { id: '', open: false }; }
    }
    dockNext(cl, lk);
    dockTurno(tu, lk || old);
    if (!dTimer) dTimer = setInterval(() => { if (!live()) return; dockTick(); if (++dTicks % 20 === 0) dockDraw(); }, 1000);
    dockTick();
  }
  function dockClHTML(c) {
    return `${c.stop === 'dnc' ? '<div class="stop err">No llamar: es Do Not Call</div>' : c.stop === 'paid' ? `<div class="stop ok">Ya depositó${c.paid ? ' · ' + escH(c.paid) : ''}</div>` : ''}
      <div class="cid"><b>${escH(c.id)}</b>${c.name ? `<span class="nm">${escH(c.name)}</span>` : ''}</div>
      <div class="meta">${[c.pais ? escH(c.pais) : '', c.hora ? `allá son las ${escH(c.hora)}` : ''].filter(Boolean).join(' · ') || '&nbsp;'}</div>
      ${dockCampHTML(c)}
      ${c.guides && c.guides.length ? `<span class="lb">guías${c.pais ? ' de ' + escH(c.pais) : ''}</span><div class="row" style="flex-wrap:wrap;gap:6px">${c.guides.map((g) => `<button class="go alt sm" data-a="kb" data-k="${escH(g.id)}" title="${escH(g.n || '')}">${escH(g.t)}</button>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:10px"><button class="go alt sm" data-a="agendar">agendar</button></div>`;
  }
  const dockComsHTML = (c) => `${c.coms && c.coms.length ? `<span class="lb">Comentarios de la mesa</span><div class="coms">${c.coms.map((x) => `<p><b>${escH(x.w)}</b> <i>${escH(x.t)}</i><br>${escH(x.x)}</p>`).join('')}</div>` : ''}
      <p class="note" style="margin-top:8px">¿No es el que tenés abierto en el CRM? <button class="lnk" data-diag style="margin:0">Copiar diagnóstico</button></p>`;
  // el camino del depósito, como en la ficha de Vitalis: ¿efectivo o digital? → ¿tarjeta o transferencia? → qué ofrecerle
  function dockPay(c) {
    const P = c.pay, $ = dk.$;
    if (!$('payb') || !$('payp')) return; // la mini ficha ya no tiene el depósito
    $('payp').textContent = P ? P.pais : c.pais || '';
    if (dPay.id !== c.id) dPay = { id: c.id, t: '', all: false };
    if (!P) { $('payb').innerHTML = `<p class="note">${c.pais ? `No hay métodos cargados para ${escH(c.pais)}.` : 'No sé de qué país es.'}</p>`; return; }
    const has = (k) => !!(P.k[k] && P.k[k].ok.length), t = dPay.t, dig = ['digital', 'transferencia', 'tarjeta'].includes(t), fin = ['efectivo', 'transferencia', 'tarjeta'].includes(t);
    const seg = (lab, items) => `<span class="lb">${lab}</span><div class="seg">${items.map(([k, l, on, ok]) => `<button data-pt="${k}" class="${on ? 'on' : ''}${ok ? '' : ' no'}"${ok ? '' : ' title="No hay nada que ande ahora"'}>${l}</button>`).join('')}</div>`;
    let h = seg('¿Paga en efectivo o digital?', [['efectivo', 'Efectivo', t === 'efectivo', has('efectivo')], ['digital', 'Digital', dig, has('transferencia') || has('tarjeta')]]);
    if (dig) h += seg('¿Con tarjeta o transferencia?', [['tarjeta', 'Tarjeta', t === 'tarjeta', has('tarjeta')], ['transferencia', 'Transferencia', t === 'transferencia', has('transferencia')]]);
    if (fin) {
      const o = P.k[t] || { ok: [], bad: [] }, L = dPay.all ? o.ok : o.ok.slice(0, 4);
      h += '<span class="lb">Ofrecele:</span>' + (o.ok.length ? L.map((x) => `<div class="op"><b>${escH(x.m)}</b> con ${escH(x.p)}${x.n ? `<div class="opn">${escH(x.n)}</div>` : ''}</div>`).join('')
        + (o.ok.length > L.length ? `<button class="lnk" data-pall style="margin-top:2px">Ver las ${o.ok.length} que andan</button>` : '') : '<p class="note">Ahora no anda ninguno: probá con otra forma de pago.</p>')
        + (o.bad.length ? `<p class="bad"><b>No ofrecer ahora (fallan):</b> ${o.bad.map(escH).join(', ')}</p>` : '');
    }
    $('payb').innerHTML = h;
  }
  function dockNext(cl, lk) {
    const L = lk ? [] : (dock.next || []).filter((x) => !cl || x.id !== cl.id), el = dk.$('nx');
    if (!L.length) { el.innerHTML = ''; return; }
    const i = dSkip % L.length, x = L[i];
    el.innerHTML = `<span class="lb">Siguiente${L.length > 1 ? ` <i>· ${i + 1} de ${L.length}</i><button class="nx-o" data-skip>Ver otro</button>` : ''}</span><div class="nr"><div class="nt"><b>${escH(x.id)}</b>${x.name ? ` <span class="nm">${escH(x.name)}</span>` : ''}<div class="why">${escH(x.why || '')}</div></div><button class="go sm" data-cp="${escH(x.id)}">Copiar ID</button></div>`;
  }
  function dockTurno(tu, off) {
    const el = dk.$('tu');
    if (off) { el.innerHTML = ''; return; }
    if (tu.st === 'br') el.innerHTML = `<div class="trow"><span class="brk">${brLab(tu)}<b id="tuT"></b></span><button class="go" data-t="vuelta">volví</button></div>`;
    else if (tu.st === 'in') el.innerHTML = '<div class="tb3"><button class="tb" data-t="bano">baño</button><button class="tb" data-t="d10">10 min</button><button class="tb" data-t="d30">30 min</button></div>';
    else el.innerHTML = `<p class="note">${tu.st === 'out' ? 'Ya marcaste la salida de hoy.' : 'Marcá la entrada en Vitalis para poder marcar el baño y los descansos.'}</p>`;
  }
  function dockTick() { // el reloj del baño o del descanso
    const tu = dock && dock.tu; if (!dk || !tu || tu.st !== 'br' || dock.locked) return;
    const now = Date.now(), left = tu.k ? tu.s + tu.k * 6e4 - now : 0, hot = !!tu.k && left < 0, txt = tu.k ? (hot ? '+' : '') + mmss(Math.abs(left)) : mmss(now - tu.s);
    const el = dk.$('tuT'); if (el) { el.textContent = txt; el.classList.toggle('hot', hot); }
    if (dMin) dk.$('pt').textContent = [dock.cl ? '· ' + dock.cl.id : '', `· ${brLab(tu)} ${txt}`].filter(Boolean).join(' ');
  }
  async function dockCopy(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
    try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; dk.root.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (e) { return false; }
  }
  // al inglés: el traductor de Chrome acá mismo (el toque deja bajar el idioma la primera vez); si no anda, el de la pestaña de Vitalis
  async function dockEn(txt) {
    if (dEn.has(txt)) return { en: dEn.get(txt) };
    const here = async () => {
      if (!self.Translator) return '';
      const o = { sourceLanguage: 'es', targetLanguage: 'en' };
      if ((await Translator.availability(o)) === 'unavailable') return '';
      if (!trObj) trObj = await Translator.create(o);
      return String((await trObj.translate(txt)) || '').trim();
    };
    const r0 = await Promise.race([here().catch(() => { trObj = null; return ''; }), new Promise((ok) => setTimeout(() => ok(''), 6000))]); // si baja el idioma y tarda, pruebo con Vitalis
    if (r0) { dEn.set(txt, r0); return { en: r0 }; }
    const r = await send({ type: 'dock-tr', txt });
    if (r && r.en) { dEn.set(txt, r.en); return { en: r.en }; }
    return { why: (r && r.why) || 'no' };
  }
  const cmsg = (cls, html) => { if (!dk) return; const m = dk.$('cmsg'); m.className = 'msg ' + cls; m.innerHTML = html; };
  async function dockClick(e) {
    const b = e.target.closest('button,#pill'); if (!b || !dk) return;
    const cl = dock && !dock.locked ? dock.cl : null;
    if (b.id === 'pill') return dockMin(false);
    if (b.id === 'dmin') return dockMin(true);
    if (b.id === 'dbig') return dockBigSet(!dBig);
    if (b.dataset.a) { const r = await send({ type: 'dock-act', a: b.dataset.a, id: dk.clId || '', k: b.dataset.k || '' }); if (!r || !r.ok) cmsg('err', 'Abrí Vitalis.'); return; }
    if (b.dataset.t) { // baño, 10 min, 30 min, Volví: lo marca Vitalis (si está abierto)
      for (const x of dk.root.querySelectorAll('[data-t]')) x.disabled = true;
      const r = await send({ type: 'dock-act', a: b.dataset.t });
      if (!r || !r.ok) { dockDraw(); dk.$('tu').insertAdjacentHTML('beforeend', '<p class="note warn">Abrí Vitalis para marcarlo.</p>'); }
      else setTimeout(() => { if (dk) for (const x of dk.root.querySelectorAll('[data-t]')) x.disabled = false; }, 2500);
      return;
    }
    if ((b.dataset.ag || b.hasAttribute('data-agh') || b.hasAttribute('data-agx')) && cl && dock && dock.trial) {
      const due = b.hasAttribute('data-agx') ? 0 : agDue(b.dataset.ag || (dk.$('agt') ? dk.$('agt').value : ''));
      if (!due && !b.hasAttribute('data-agx')) { const m = dk.$('agmsg'); if (m) { m.className = 'msg warn'; m.textContent = 'Elegí la hora.'; } return; }
      b.disabled = true; const r = await send({ type: 'trial-agenda', id: cl.id, country: cl.country || '', due });
      if (!r || !r.ok) { b.disabled = false; const m = dk.$('agmsg'); if (m) { m.className = 'msg err'; m.textContent = 'No pude agendar: recargá la página.'; } }
      return;
    }
    if (b.hasAttribute('data-ce') && cl) { dCamp = { id: cl.id, open: true }; dockDraw(); const i = dk.$('cmin'); if (i) i.focus(); return; }
    if (b.hasAttribute('data-cx')) { dCamp = { id: '', open: false }; dockDraw(); return; }
    if (b.hasAttribute('data-cs')) return dockCampSave();
    if (b.dataset.cp) { const ok = await dockCopy(b.dataset.cp); b.textContent = ok ? 'Copiado' : 'No pude'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copiar ID'; }, 1800); return; }
    if (b.hasAttribute('data-diag')) { reportCurrent(true); const ok = await dockCopy(diagCur()); b.textContent = ok ? 'Copiado: mandáselo a quien mantiene Vitalis' : 'No pude copiar'; return; }
    if (b.hasAttribute('data-skip')) { dSkip++; dockNext(cl, !!(dock && dock.locked)); return; }
    if (b.dataset.pt && cl) { dPay.t = b.dataset.pt; dPay.all = false; dockPay(cl); return; }
    if (b.hasAttribute('data-pall') && cl) { dPay.all = true; dockPay(cl); return; }
  }
  // ---- el cliente actual: la ficha abierta en el CRM ----
  // La ficha (panel arriba de la lista o página propia) tiene el nombre, "ID 68636" y los botones para llamar (Omega/Gizat/Voiso/VoiceSpin).
  // Gana el ID que está junto a esos botones y a la vista. Si hay varias fichas (una vieja escondida, un cajón abajo de otro), la que
  // está arriba de todo y, si no se sabe, la que apareció última. La dirección (/user/123) cuenta solo cuando cambia: si quedó vieja,
  // no le gana a la ficha abierta ni hace volver a un cliente de hace rato.
  let curSent = '', curName = '', curFrom = '', urlSeen = '', curMs = 0, missAt = 0, diagAt = 0;
  const ID_RE = /^\s*(?:client|user|lead)?\s*id\s*[:#.]?\s*#?\s*(\d{4,9})(?!\d)/i; // "ID 68636", "ID: 68636", "ID68636" (el número puede estar en otro elemento)
  const ID_LBL = /^\s*(?:client|user|lead)?\s*id\s*[:#.]?\s*$/i, ID_NUM = /^\s*#?\s*(\d{4,9})\s*$/, ID_LINE = /^(?:client |user |lead )?id\s*[:#.]?\s*#?\s*\d{4,9}$/i;
  const NO_TXT = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION|TITLE)$/;
  function idInUrl() {
    const m = (location.pathname + ' ' + location.hash).match(/\/users?\/(?:user\/)?(\d{3,})(?=[/?#\s]|$)/i)
      || (location.search + ' ' + location.hash).match(/[?&#](?:user_?id|client_?id|lead_?id)=(\d{3,})/i);
    return m ? m[1] : '';
  }
  const isMine = (e) => !!(e && ((ui && (e === ui.h || ui.h.contains(e))) || e.id === 'vitalis-cur-pill' || e.id === 'ftd-agenda-overlay' || e.id === 'vitalis-dock'));
  function onTop(el) { // 0 no se ve · 1 está pero fuera de la pantalla · 2 tapado por otra cosa · 3 a la vista
    if (!el || !el.isConnected) return 0;
    try { if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })) return 0; } catch (e) {}
    const r = el.getBoundingClientRect(); if (r.width < 1 && r.height < 1) return 0;
    const W = innerWidth, H = innerHeight;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= H || r.left >= W) return 1;
    const x = Math.min(W - 1, Math.max(0, r.left + Math.min(r.width / 2, 12))), y = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
    const rt = el.getRootNode(), e = (rt && rt !== document && rt.elementFromPoint ? rt : document).elementFromPoint(x, y); // dentro de un shadow root, el de adentro
    return !e || e === el || el.contains(e) || e.contains(el) || isMine(e) ? 3 : 2;
  }
  // La ficha del CRM real vive dentro de un componente con shadow DOM (<client-card>, en el cajón de la derecha): el texto de adentro
  // no aparece recorriendo la página común, y los cambios de adentro no los ve el observador. Se recorre también por dentro.
  const shadowOf = (el) => { if (el.shadowRoot) return el.shadowRoot; try { return chrome.dom && chrome.dom.openOrClosedShadowRoot ? chrome.dom.openOrClosedShadowRoot(el) : null; } catch (e) { return null; } };
  const watchedRoots = new WeakSet();
  function* textNodes(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 1) {
        const sr = n.shadowRoot || (n.tagName.includes('-') ? shadowOf(n) : null); // los componentes tienen guion en el nombre
        if (sr && !isMine(n)) {
          if (!watchedRoots.has(sr)) { watchedRoots.add(sr); try { obs.observe(sr, { childList: true, subtree: true, characterData: true }); } catch (e) {} } // así se entera cuando cambia la ficha
          yield* textNodes(sr);
        }
        continue;
      }
      yield n;
    }
  }
  // una sola pasada por el texto de la página: los "ID 12345", los botones para llamar y los números sueltos
  function scanCur() {
    const ids = [], lines = [], nums = [], root = document.body; if (!root) return { ids, lines, nums };
    let lbl = null;
    const pair = (a, n) => { for (let e = a, k = 0; e && k < 3; e = e.parentElement, k++) { if (/^(TABLE|TBODY|THEAD|TFOOT)$/.test(e.tagName) || /^(table|grid|rowgroup)$/.test(e.getAttribute('role') || '')) return false; if (e.contains(n)) return true; } return false; };
    for (const n of textNodes(root)) {
      const t = (n.nodeValue || '').trim(); if (!t) continue; // sin la sangría: el CRM real deja "\n            ID 70759\n          "
      if (t.length > 60) { lbl = null; continue; }
      const p0 = n.parentElement; if (!p0 || NO_TXT.test(p0.tagName) || isMine(p0)) { lbl = null; continue; }
      const nm = t.match(ID_NUM);
      if (lbl && nm && pair(lbl, n)) { ids.push({ id: nm[1], el: p0 }); lbl = null; continue; } // "ID" en una celda y el número en la de al lado (no el encabezado de una lista)
      lbl = null;
      if (nm) { if (nums.length < 400) nums.push({ id: nm[1], el: p0 }); continue; }
      if (/(^|[^a-z])id([^a-z]|$)/i.test(t)) {
        let hit = null;
        for (let el = p0, k = 0; el && k < 3 && !hit; k++, el = el.parentElement) {
          const tx = (el.textContent || '').replace(/\s+/g, ' ').trim(); if (tx.length > 48) break;
          const m = tx.match(ID_RE); if (m) hit = { id: m[1], el };
        }
        if (hit) { if (ids.length < 300) ids.push(hit); } else if (ID_LBL.test(t)) lbl = p0;
        continue;
      }
      if (LN_ANY.test(t)) {
        const bb = p0.closest('button,a,[role=button]');
        if (!bb && p0.closest(GRID_CELL)) continue; // el historial de llamadas (una tabla con "Omega" en una celda) no es un botón para llamar
        const b = bb || p0;
        if (lines.some((x) => x.el === b)) continue;
        const tx = (b.textContent || '').replace(/\s+/g, ' ').trim();
        if (tx.length <= 60 && LINE_RE.test(tx)) lines.push({ el: b, v: onTop(b) });
      }
    }
    return { ids, lines, nums };
  }
  const pseudoId = (el) => { // el "ID" lo pone el estilo (::before), no está en el texto
    try {
      for (let e = el, k = 0; e && k < 2; e = e.parentElement, k++) for (const ps of ['::before', '::after']) if (/(^|[^a-z])id([^a-z]|$)/i.test(getComputedStyle(e, ps).content || '')) return true;
      const p = el.previousElementSibling; return !!(p && ID_LBL.test(cellText(p) || (getComputedStyle(p, '::before').content || '').replace(/["']/g, '')));
    } catch (e) { return false; }
  };
  const firstSeen = new Map(); // ID → cuándo apareció su ficha en esta pestaña
  function panelClient() {
    const { ids, lines, nums } = scanCur(), B = lines.filter((b) => b.v >= 1), now = Date.now();
    for (const c of ids) c.v = onTop(c.el);
    const C = ids.filter((c) => c.v), here = new Set(C.map((c) => c.id));
    for (const k of [...firstSeen.keys()]) if (!here.has(k)) firstSeen.delete(k);
    for (const k of here) if (!firstSeen.has(k)) firstSeen.set(k, now);
    const fs = (c) => firstSeen.get(c.id) || 0;
    // la ficha de cada botón es lo más cerca que tenga un ID, y la de cada ID lo más cerca que tenga un botón: van juntos si se eligen los dos
    // (así un botón de la ficha abierta no se queda con el ID de una ficha vieja que está en otra parte de la página)
    const nearest = (el, list) => { for (let e = upC(el), k = 0; e && k < 14; e = upC(e), k++) { const h = list.filter((x) => inC(e, x.el)); if (h.length) return h; } return []; };
    const nb = new Map();
    for (const c of C) c.near = 0;
    for (const b of B) for (const c of nearest(b.el, C)) { if (!nb.has(c)) nb.set(c, nearest(c.el, B)); if (nb.get(c).includes(b)) c.near = Math.max(c.near, b.v); }
    const rank = (L) => L.sort((a, b) => (b.near * 10 + b.v) - (a.near * 10 + a.v) || fs(b) - fs(a))[0] || null;
    // lo simple primero: un renglón que dice solo "ID 70759" (el de debajo del nombre en la ficha) y está a la vista. Si es uno solo, es ese.
    const solo = C.filter((c) => c.v === 3 && ID_LINE.test((c.el.textContent || '').replace(/\s+/g, ' ').trim())), sd = [...new Set(solo.map((c) => c.id))];
    let pick = sd.length === 1 ? solo[0] : rank(C.filter((c) => c.near && Math.max(c.near, c.v) >= 2)); // la ficha o sus botones tienen que estar a la vista (no una ficha vieja fuera de la pantalla)
    if (!pick && B.some((b) => b.v >= 2)) { // hay botones para llamar pero el ID no dice "ID" al lado: un número solo arriba de los botones
      for (const b of B.filter((x) => x.v >= 2)) {
        for (let e = b.el.parentElement, k = 0; e && k < 8 && !pick; e = e.parentElement, k++) {
          const h = nums.filter((x) => e.contains(x.el) && !B.some((y) => y.el.contains(x.el)) && (x.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING));
          if (!h.length) continue;
          if (h.length > 6 || B.filter((y) => e.contains(y.el)).length > 9) break; // ya es la página entera (la lista), no la ficha
          const x = h.find((y) => pseudoId(y.el)) || h[0], v = onTop(x.el); if (v) pick = { id: x.id, el: x.el, v, near: b.v };
          break;
        }
        if (pick) break;
      }
    }
    if (!pick && !B.some((b) => b.v >= 2)) { // sin botones a la vista: el único ID de la página o, si hay varios, el que apareció último
      const vis = C.filter((c) => c.v >= 2), L = vis.length ? vis : B.length ? [] : C, ds = [...new Set(L.map((c) => c.id))];
      if (ds.length === 1) pick = L[0];
      else if (ds.length > 1) { L.sort((a, b) => fs(b) - fs(a)); const o = L.find((c) => c.id !== L[0].id); if (fs(L[0]) > fs(o)) pick = L[0]; }
    }
    return { pick: pick ? { id: pick.id, name: nameNear(pick.el), el: pick.el } : null, calls: B.some((b) => b.v >= 2) };
  }
  const NOT_NAME = /^(server|status|estado|id|phone|tel[eé]fono|email|e-mail|country|pa[ií]s|language|idioma|source|apx|time|balance|desk|campaign|affiliate|individual|corporate)\b/i;
  const nameOk = (t) => !!t && t.length >= 3 && t.length <= 60 && /\p{L}{2}/u.test(t) && !/\d{3,}|[:@/]/.test(t) && !NOT_NAME.test(t) && !LINE_RE.test(t);
  const noIcon = (t) => t.split(' ').filter((w) => !/^[a-z]+(?:_[a-z]+)+$/.test(w)).join(' ').trim(); // los íconos de Material vienen como texto ("radio_button_checked")
  function nameNear(el) { // el nombre que está arriba del ID en la ficha
    for (let e = el, k = 0; e && k < 5; k++, e = e.parentElement) { const u = e.querySelector && e.querySelector('.user-name'); if (u) { const t = noIcon(cellText(u)); if (nameOk(t)) return t; } } // la ficha del CRM real lo marca así
    for (let e = el, k = 0; e && k < 4; k++, e = e.parentElement) {
      for (let p = e.previousElementSibling, j = 0; p && j < 2; p = p.previousElementSibling, j++) {
        const t = noIcon(cellText(p)); if (nameOk(t)) return t; if (t) break;
      }
    }
    return '';
  }
  // el cliente actual sale de las pestañas donde el agente trabaja y llama, nunca de la que se actualiza sola para los news
  function reportCurrent(force) {
    if ((watched && tlOnly()) || document.visibilityState !== 'visible' || !document.body) return;
    const t0 = performance.now();
    try {
      const uid = idInUrl(), { pick, calls } = panelClient(), urlNew = !!uid && uid !== urlSeen; urlSeen = uid;
      if (!calls || pick) missAt = 0;
      if (pick) { curFrom = 'panel'; return sendCurrent(pick.id, pick.name, force); }
      if (uid && (urlNew || (force && curFrom === 'url' && curSent === uid))) { curFrom = 'url'; return sendCurrent(uid, document.title && !/crm|novara|trade|login|users/i.test(document.title) ? document.title.trim().slice(0, 120) : '', force); }
      if (calls && Date.now() - diagAt > 600000) { // hay una ficha con botones para llamar pero no encuentro su ID: a los 3 s, el aviso para copiar el diagnóstico
        if (!missAt) { missAt = Date.now(); setTimeout(() => { if (live() && missAt) reportCurrent(); }, 3200); }
        else if (Date.now() - missAt >= 3000) { missAt = 0; diagAt = Date.now(); curPill('', { diag: 1 }); }
      }
    } finally { curMs = performance.now() - t0; }
  }
  // la campaña desde la ficha del CRM (el dueño, 30/11/2026: "que tome la campaña desde el CRM"): afiliador · campaña · país como etiqueta y valor
  const FI_LBL = { aff: ['affiliate', 'affiliate id', 'afiliado', 'afiliador', 'aff id', 'aff'], camp: ['campaign', 'campaign name', 'campana', 'user source', 'utm campaign'], country: ['country', 'pais'] };
  function fichaInfo() {
    const out = {}, want = Object.entries(FI_LBL);
    try {
      const pick = panelClient().pick; if (!pick || !pick.el) return out;
      let scope = null; // la ficha: el pariente más chico del ID que tenga alguna de esas etiquetas (así no se lee la tabla de atrás)
      const hasLbl = (e) => { let i = 0; for (const n of textNodes(e)) { if (++i > 400) return false; const t = nn((n.nodeValue || '').trim()).replace(/[:\s]+$/, ''); if (t && want.some(([, a]) => a.includes(t))) return true; } return false; };
      for (let e = pick.el, k = 0; e && k < 14; e = upC(e), k++) if (hasLbl(e)) { scope = e; break; }
      if (!scope) return out;
      let prev = null;
      for (const n of textNodes(scope)) {
        const p = n.parentElement; if (!p || isMine(p) || /^(th)$/i.test(p.tagName) || p.closest('th,[role=columnheader]')) continue;
        const t = (n.nodeValue || '').replace(/\s+/g, ' ').trim(); if (!t) continue;
        if (prev && !out[prev] && t.length <= 80 && !/^[:\-–]$/.test(t)) { const k = prev; prev = null; if (!want.some(([, a]) => a.includes(nn(t)))) { out[k] = t.replace(/^[:\s]+/, ''); continue; } }
        const lb = nn(t).replace(/[:\s]+$/, ''), w = want.find(([, a]) => a.includes(lb));
        if (w && !out[w[0]]) prev = w[0];
      }
    } catch (e) {}
    return out;
  }
  /* Almendra lee la ficha (el dueño, 14/12/2026: "quiero que analices la ficha del cliente dentro del crm"; "el 'dia 4' es dia de contacto").
     Solo lee, nunca toca nada: el Internal Sales Status (NA - DAY4), el KYC Status y el depósito, y la tabla de Communications
     (fecha, hora, línea, duración y motivo de corte de cada llamada; ni quién llamó ni el texto de las notas). Communications muestra
     10 por página y no se toca el paginado: lo que se ve de cada ID queda en storage.local (`commsSeen`) y se junta. Vitalis lo cruza
     y Almendra avisa solo si hace falta (almficha.js en la app). Nada de esto va a la base. */
  const FX_LBL = { st: ['internal sales status'], kyc: ['kyc status'], dep: ['deposit'] };
  function fxVal(el) { // el valor al lado de una etiqueta: un select, un campo, un desplegable dibujado o el texto que sigue
    for (let box = el.parentElement, k = 0; box && k < 3; box = box.parentElement, k++) {
      const sel = box.querySelector('select'); if (sel && sel.selectedOptions && sel.selectedOptions[0]) return sel.selectedOptions[0].textContent;
      const inp = box.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio])'); if (inp && inp.value) return inp.value;
      const dd = box.querySelector('[role=combobox],.mat-mdc-select-value,.mat-select-value,.ng-value,.select2-selection__rendered,.p-dropdown-label');
      if (dd && dd.textContent.trim()) return dd.textContent;
      let past = false;
      for (const n of textNodes(box)) {
        const p = n.parentElement, t = (n.nodeValue || '').replace(/\s+/g, ' ').trim(); if (!t || !p || p.closest('option')) continue;
        if (!past) { if (el.contains(n)) past = true; continue; }
        if (/^[:\-–]$/.test(t)) continue;
        return t;
      }
    }
    return '';
  }
  function fichaExtra() {
    const out = {};
    try {
      const pick = panelClient().pick; if (!pick || !pick.el) return out;
      let scope = null;
      const has = (e) => { let i = 0; for (const n of textNodes(e)) { if (++i > 1500) return false; if (/internal sales status|kyc status/i.test(n.nodeValue || '')) return true; } return false; }; // también adentro de componentes con shadow DOM
      for (let e = pick.el, k = 0; e && k < 20; e = upC(e), k++) if (has(e)) { scope = e; break; }
      if (!scope) return out;
      for (const n of textNodes(scope)) {
        const p = n.parentElement; if (!p || isMine(p)) continue;
        const lb = nn((n.nodeValue || '').replace(/[:\s]+$/, '')), w = Object.entries(FX_LBL).find(([, a]) => a.includes(lb));
        if (!w || out[w[0]]) continue;
        const v = fxVal(p).replace(/\s+/g, ' ').trim().replace(/^[:\s]+/, '').slice(0, 60);
        if (v && !Object.values(FX_LBL).some((a) => a.includes(nn(v)))) out[w[0]] = v;
      }
    } catch (e) {}
    return out;
  }
  const CM_MAX = 400;
  let cmMem = new Map(); // id → Map(clave → [fecha hora, línea, segundos, motivo, 'c'|'n'])
  function cmAdd(id, at, ln, dur, res) { // una llamada de Communications de la ficha abierta (de cualquier agente: el día de contacto es del cliente)
    id = String(id || '').replace(/\D/g, ''); if (!id) return false;
    const m = cmMem.get(id) || new Map(), v = [at, ln, dur, nn(res).replace(/^hang up( reason)? ?/, '').slice(0, 20), 'c'], k = v[0] + '|' + v[1] + '|' + v[4] + '|' + v[2];
    if (m.has(k)) return false; m.set(k, v); cmMem.set(id, m); return true;
  }
  async function cmSave(id) {
    try {
      const s = (await chrome.storage.local.get('commsSeen')).commsSeen || {}, m = cmMem.get(id); if (!m) return;
      const old = new Map((s[id] && s[id].c || []).map((v) => [v[0] + '|' + v[1] + '|' + v[4] + '|' + v[2], v]));
      for (const [k, v] of m) old.set(k, v);
      s[id] = { c: [...old.values()].sort((a, b) => a[0].localeCompare(b[0])).slice(-120), at: Date.now() };
      cmMem.set(id, new Map(s[id].c.map((v) => [v[0] + '|' + v[1] + '|' + v[4] + '|' + v[2], v])));
      const ks = Object.keys(s); if (ks.length > CM_MAX) ks.sort((a, b) => s[a].at - s[b].at).slice(0, ks.length - CM_MAX).forEach((k) => delete s[k]);
      await chrome.storage.local.set({ commsSeen: s });
    } catch (e) {}
  }
  const cmLoaded = new Set();
  function cmOf(id) { // lo que se vio de este ID (en esta página y antes); la primera vez lo trae de storage y vuelve a mandar
    id = String(id || '').replace(/\D/g, ''); if (!id) return null;
    if (!cmLoaded.has(id)) {
      cmLoaded.add(id);
      chrome.storage.local.get('commsSeen').then((r) => { const v = r && r.commsSeen && r.commsSeen[id]; if (!v || !v.c) return; const m = cmMem.get(id) || new Map(); for (const x of v.c) m.set(x[0] + '|' + x[1] + '|' + x[4] + '|' + x[2], x); cmMem.set(id, m); if (curSent && String(curSent).replace(/\D/g, '') === id) sendCurrent(curSent, curName, true); }).catch(() => {});
    }
    const m = cmMem.get(id); return m && m.size ? [...m.values()].sort((a, b) => a[0].localeCompare(b[0])).slice(-80) : null;
  }
  /* afiliador · campaña · país de cada fila que se lee en cualquier pestaña (el dueño, 2/12/2026: "dentro de las pestañas dice Affiliate
     y User Source"): la ficha del CRM no siempre los muestra, y Vitalis solo guarda los news. Solo ID → afiliador, campaña y país (nada del
     cliente), en esta página y en storage.local (`rowInfo`, hasta RI_MAX, de cualquier pestaña: la ficha se abre en otra). */
  const RI_MAX = 5000;
  let riMem = new Map(), riMiss = new Map(), riStore = null, riAt = 0, riDirty = false, riT = null;
  function riLearn(T) {
    for (const t of T || []) {
      const ix = idxOf(t.labels, CL.id), ia = idxOf(t.labels, CL.aff), ic = idxOf(t.labels, CL.camp), ip = idxOf(t.labels, CL.country);
      if (ix < 0 || (ia < 0 && ic < 0)) continue;
      for (const c of t.rows) {
        const id = String(c[ix] || '').replace(/\D/g, ''); if (!id) continue;
        const v = { aff: ia >= 0 ? String(c[ia] || '').trim().slice(0, 60) : '', camp: ic >= 0 ? String(c[ic] || '').trim().slice(0, 80) : '', country: ip >= 0 ? String(c[ip] || '').trim().slice(0, 40) : '' };
        if (!v.aff && !v.camp) continue;
        const o = riMem.get(id); if (o && o.aff === v.aff && o.camp === v.camp && o.country === v.country) continue;
        riMem.set(id, v); riDirty = true;
      }
    }
    if (riDirty && !riT) riT = setTimeout(riSave, 5000);
  }
  async function riSave() {
    riT = null; if (!riDirty || !live()) return; riDirty = false;
    try {
      const s = (await chrome.storage.local.get('rowInfo')).rowInfo || {};
      for (const [id, v] of riMem) s[id] = [v.aff, v.camp, v.country, Date.now()];
      const ks = Object.keys(s); if (ks.length > RI_MAX) ks.sort((a, b) => s[a][3] - s[b][3]).slice(0, ks.length - RI_MAX).forEach((k) => delete s[k]);
      await chrome.storage.local.set({ rowInfo: s }); riStore = s; riAt = Date.now();
    } catch (e) {}
  }
  async function riGet(id) {
    id = String(id || '').replace(/\D/g, ''); if (!id) return null;
    if (riMem.has(id)) return riMem.get(id);
    try { if (!riStore || Date.now() - riAt > 10000) { riStore = (await chrome.storage.local.get('rowInfo')).rowInfo || {}; riAt = Date.now(); } } catch (e) {}
    const a = riStore && riStore[id]; return a ? { aff: a[0], camp: a[1], country: a[2] } : null;
  }
  let curInfo = '', riWait = '';
  function sendCurrent(id, name, force) {
    if ((watched && tlOnly()) || !id) return;
    const info = fichaInfo(), rid = String(id).replace(/\D/g, '');
    if (!info.aff || !info.camp) { // la ficha no dice la campaña: la de la lista (de esta pestaña o de otra)
      const m = riMem.get(rid);
      if (m) { for (const k of ['aff', 'camp', 'country']) if (!info[k] && m[k]) info[k] = m[k]; }
      else if (riWait !== rid && Date.now() - (riMiss.get(rid) || 0) > 30000) {
        riWait = rid;
        riGet(rid).then((v) => { riWait = ''; if (!v) { riMiss.set(rid, Date.now()); return; } riMem.set(rid, v); if (curSent === id) sendCurrent(id, name, true); });
      }
    }
    Object.assign(info, fichaExtra()); { const cm = cmOf(rid); if (cm) info.cm = cm; } // Almendra: status, KYC, depósito y las llamadas de Communications
    const sig = JSON.stringify(info);
    if (!force && id === curSent && (curName || !name) && sig === curInfo) return; // ya lo mandé (salvo que recién aparezca el nombre o la campaña)
    curName = name || (id === curSent ? curName : ''); curSent = id; curInfo = sig;
    send({ type: 'crm-current', id, name: '', brand, info }).then((r) => curPill(id, r)); // aviso chico para saber que Vitalis lo tomó
  }
  function diagCur() { // solo la forma de la ficha (etiquetas, clases y textos tapados): ningún dato del cliente
    const S = scanCur(), b = S.lines.find((x) => x.v >= 2) || S.ids.find((x) => onTop(x.el) >= 2)
      || (() => { const e = [...document.querySelectorAll('button,a,[role=button]')].find((x) => LINE_RE.test((x.textContent || '').replace(/\s+/g, ' ').trim())); return e ? { el: e } : null; })();
    let box = b ? b.el : document.body; if (!box) return '';
    if (b) for (let i = 0; i < 7 && box.parentElement && box.parentElement !== document.body; i++) box = box.parentElement;
    const P = panelClient(), info = { ids: S.ids.map((x) => onTop(x.el)), lines: S.lines.map((x) => x.v), pick: !!P.pick, same: !!P.pick && P.pick.id === curSent, frames: document.querySelectorAll('iframe').length, shadow: [...document.querySelectorAll('body *')].slice(0, 4000).filter((e) => shadowOf(e) && !isMine(e)).map((e) => e.tagName.toLowerCase()).slice(0, 10), watched, stView: !!stView };
    const cl = box.cloneNode(true), O = [box, ...box.querySelectorAll('*')].slice(0, 800), K = [cl, ...cl.querySelectorAll('*')].slice(0, 800);
    O.forEach((o, i) => { try { const c = getComputedStyle(o, '::before').content; if (c && !/^(none|normal|""|'')$/.test(c)) K[i].setAttribute('data-before', c.slice(0, 30)); } catch (e) {} });
    for (const s of cl.querySelectorAll('script,style,svg,img')) s.replaceWith(document.createElement(s.tagName.toLowerCase()));
    const w = document.createTreeWalker(cl, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) n.nodeValue = n.nodeValue.replace(/[\p{L}\d]+/gu, (s) => /^(id|omega|gizat|voiso|voicespin|voice|spin|latam|server)$/i.test(s) ? s : s.replace(/\p{L}/gu, 'x').replace(/\d/g, '9'));
    for (const e of [cl, ...cl.querySelectorAll('*')]) for (const a of [...e.attributes]) { if (!/^(class|role|id|data-before)$/i.test(a.name)) e.removeAttribute(a.name); else if (a.name !== 'data-before') e.setAttribute(a.name, a.value.replace(/\d/g, '9').slice(0, 120)); }
    return JSON.stringify({ v: VER, page: location.pathname.replace(/\d/g, '9'), info, html: cl.outerHTML.slice(0, 14000) });
  }
  let pillT = null;
  function curPill(id, r) {
    if (dk && r && r.sent && !(r && r.diag)) return; // la mini ficha ya lo muestra
    let h = document.getElementById('vitalis-cur-pill');
    if (!h) { h = document.createElement('div'); h.id = 'vitalis-cur-pill'; h.attachShadow({ mode: 'open' }); document.documentElement.appendChild(h); }
    const diag = r && r.diag, ok = r && r.sent;
    const txt = diag ? 'no encuentro el ID de esta ficha' : !r ? 'la extensión se actualizó: recargá la página' : ok ? `lead actual: ${id}` : `abrí Vitalis para ver a ${id}`;
    h.shadowRoot.innerHTML = `<style>div{position:fixed;left:16px;bottom:16px;z-index:2147483646;font:500 12.5px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;background:#1a2332;color:#f4f4f4;border:1px solid #2a3547;padding:8px 13px 8px 11px;${dk ? `bottom:${Math.round(dk.h.getBoundingClientRect().height) + 26}px;` : ''}border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.45);display:flex;gap:8px;align-items:center}i{width:9px;height:9px;border-radius:50%;background:${ok ? '#a78bfa' : '#f59e0b'};flex:none}b{font-weight:700;letter-spacing:-.03em}button{font:inherit;font-weight:700;color:#f4f4f4;background:#242f40;border:0;border-radius:6px;padding:4px 11px;cursor:pointer}button:hover{background:#2f3b50}</style><div><i></i><span><b>vitalis</b> · ${txt.replace(/[<>&]/g, '')}</span>${diag ? '<button type="button">Copiar diagnóstico</button>' : ''}</div>`;
    const btn = h.shadowRoot.querySelector('button');
    if (btn) btn.onclick = () => navigator.clipboard.writeText(diagCur()).then(() => { btn.textContent = 'Copiado: mandáselo a quien mantiene Vitalis'; }, () => { btn.textContent = 'No pude copiar'; });
    clearTimeout(pillT); pillT = setTimeout(() => h.remove(), diag ? 20000 : 4500);
  }
  // la ficha cambió: lo miro enseguida (aparte de la lectura de la lista, que espera a que la página se quede quieta), como mucho ~1 vez por segundo
  let curT = null, curLast = 0;
  function schedCur() {
    if ((watched && tlOnly()) || stView || curT || document.visibilityState !== 'visible') return; // la pestaña de news del agente también manda el cliente abierto (abre la ficha desde ahí); la del team leader no
    curT = setTimeout(() => { curT = null; curLast = Date.now(); if (live()) reportCurrent(); }, Math.max(120, Math.max(700, curMs * 25) - (Date.now() - curLast)));
  }
  document.addEventListener('visibilitychange', () => { if (live() && document.visibilityState === 'visible' && !stView) { reportCurrent(true); } });
  for (const ev of ['transitionend', 'animationend']) addEventListener(ev, () => { if (live()) schedCur(); }, { capture: true, passive: true }); // la ficha terminó de entrar
  const poll = () => setTimeout(() => { if (!live()) return; if ((!watched || !tlOnly()) && !stView && document.visibilityState === 'visible') reportCurrent(); poll(); }, Math.max(1500, curMs * 30)); // y cada 1,5 s, por las dudas
  poll();
  let lastMs = 0, againT = null, refAt = Date.now(), lastRead = 0; // refAt: el último ⟳ de la estación (al cargar la página cuenta como uno)
  const again = () => { clearTimeout(againT); againT = setTimeout(() => { if (live()) refresh(); }, 3000); }; // algo no llegó a la extensión: vuelvo a leer y lo mando
  function refresh(force) {
    if (!live()) return retire();
    const t0 = performance.now(); lastRead = Date.now();
    try { refresh0(force); } finally { lastMs = performance.now() - t0; }
  }
  function refresh0(force) {
    schedCur();
    for (const e of document.querySelectorAll('#ftd-crm-button')) if (!ui || e !== ui.h) e.remove(); // paneles de copias viejas
    const T = tables();
    riLearn(T); // afiliador · campaña · país de cada fila, para la mini ficha
    sales = trial ? null : scanSales(T); // en la prueba no se pasan ventas
    trSales = trTL() ? scanSales(T) : null; // el team leader de prueba sí sube las transacciones (FTD aprobados) a la base, sin pasarlas a nadie
    if (trSales) trFtdSend(trSales);
    seen = scanAll(T);
    clients = scanClients(seen);
    const looksFtd = !sales && /bank|transaction/i.test(location.hash + location.pathname) && /transaction id/i.test(document.body ? document.body.innerText : '');
    rosPage = stView === 'leads' ? rosterOf(T) : null;
    autoWatch(!!(sales || seen));
    if (stView !== 'leads') { // la pestaña de Leads solo manda la lista entera (roster): miles de filas no pasan una por una
      if (watched) report(clients, force);
      reportLeads(clients);
      reportSeen(seen);
      goneCheck(seen);
    }
    if (stView) stReport();
    if (stView === 'news') fullReport(seen);
    callLog();
    loPaint();
    dockVis();
    if (!sales && !seen && !looksFtd && !rosPage && !trSales) { if (ui) { ui.h.remove(); ui = null; } return; }
    if (!ui) ui = build();
    render();
    autoSales();
  }
  // team leader con columna de vendedor: las ventas nuevas se pasan solas a cada uno (las que no son de nadie de la mesa, no)
  let autoT = null;
  function autoSales() {
    clearTimeout(autoT);
    if (!sales || !isLeader() || !known || busy || !sales.some((s) => s.agent)) return;
    autoT = setTimeout(() => {
      const rows = (scanSales(tables()) || []).filter((s) => s.agent && !isKnown(s) && !isQueued(s) && !tried.has(norm(s.brand) + '|' + norm(s.id)) && (repUid(s.agent) || repName(s.agent)));
      if (rows.length && !busy) sendSales(rows);
    }, 1500); // espero a que la tabla termine de cargar
  }
  function result(res) {
    busy = false;
    if (!res) return setMsg('La extensión no respondió. Recargá la página.', 'err');
    if (res.err) return setMsg(escH(res.err), 'err');
    if (res.queued) return setMsg(`${plural(res.queued, 'venta')} en espera: se cargan cuando abras Vitalis.<button class="lnk" data-open>Abrir Vitalis</button>`, 'warn');
    const mes = res.mes && !isLeader() ? ` Este mes: ${res.mes.n} FTDs, ${res.mes.usd} USD.` : '';
    const sin = res.unmatched ? ` ${plural(res.unmatched, 'quedó sin vendedor', 'quedaron sin vendedor')}: asignalas en Vitalis.` : '';
    const fm = res.piso ? ` ${res.piso === 1 ? '1 es de otra mesa' : res.piso + ' son de otras mesas'} (van al piso, no cuentan para la mesa).` : '';
    if (res.added) setMsg(`${res.added === 1 ? 'Pasé 1 venta' : 'Pasé ' + res.added + ' ventas'} a Vitalis.${mes}${fm}${sin}`, sin ? 'warn' : 'ok', 12000);
    else setMsg(sin ? sin.trim() : `No había nada nuevo.${fm}${mes}`, sin ? 'warn' : 'ok', 8000);
  }
  async function sendSales(auto) {
    if (busy) return;
    const all = (scanSales(tables()) || []).filter((s) => !isKnown(s) && !isQueued(s)), hasCol = all.some((s) => s.agent) || (sales || []).some((s) => s.agent);
    let nuevas = Array.isArray(auto) ? auto : all;
    if (!Array.isArray(auto) && isLeader() && hasCol) nuevas = all.filter((s) => !repUid(s.agent)); // el botón del team leader: las que no son de nadie de la mesa (las asigna en Vitalis)
    if (!isLeader() && hasCol && desk) nuevas = nuevas.filter((s) => repUid(s.agent) === desk.me); // un agente: solo las suyas
    if (!nuevas.length) return refresh();
    busy = true; if (!Array.isArray(auto)) msg = null; render();
    if (isLeader() && !hasCol && whoSel) for (const s of nuevas) s.uid = whoSel; // sin columna de vendedor: a quien eligió
    if (isLeader() && hasCol) for (const s of nuevas) s.rep = 1; // la tabla tiene columna de vendedor: si está vacía, queda para asignar
    if (Array.isArray(auto)) markTried(nuevas);
    const r = await send({ type: 'crm-import', rows: nuevas });
    result(r || { err: 'La extensión se actualizó: recargá la página.' });
  }
  // hay filas en la página pero no saqué ningún cliente (la tabla del CRM cambió)
  const unread = () => !!(seen && !seen.length && [...document.querySelectorAll('tr')].filter((r) => r.cells.length >= 4 && dataRow(r, [...r.cells])).length >= 3);
  function diagClients() { // solo la forma de las tablas (encabezados, clases, cantidad de celdas): ningún dato de clientes
    const sh = (r) => { const cs = r.cells ? [...r.cells] : [...r.querySelectorAll('[role=gridcell],[role=cell]')];
      return { cls: String(r.className || '').slice(0, 80), role: r.getAttribute('role') || '', cells: cs.length, ctl: r.querySelectorAll(FORM).length, txt: cs.filter((c) => cellText(c)).length }; };
    const out = { v: VER, page: location.pathname, head: clHead, roleRows: document.querySelectorAll('[role=row]').length,
      headers: [...document.querySelectorAll('[role=columnheader]')].slice(0, 25).map((c) => lab(cellText(c))),
      tables: [...document.querySelectorAll('table')].slice(0, 12).map((t) => ({ cls: String(t.className || '').slice(0, 80), box: String((t.parentElement && t.parentElement.className) || '').slice(0, 80), rows: t.rows.length, first: [...t.rows].slice(0, 4).map(sh) })) };
    navigator.clipboard.writeText(JSON.stringify(out)).then(() => setMsg('Copiado (sin datos de leads). Mandáselo a quien mantiene Vitalis.', 'ok', 10000), () => setMsg('No pude copiar.', 'err'));
  }
  function diagnostic() { // si el CRM cambia y no encuentro la tabla: copia el HTML del encabezado para poder ajustarlo
    const el = [...document.querySelectorAll('th,td,div,span')].find((e) => /^transaction id$/i.test(cellText(e)));
    let box = el; for (let i = 0; i < 6 && box && box.parentElement; i++) box = box.parentElement;
    const html = (box ? box.outerHTML : document.body.outerHTML).slice(0, 15000);
    navigator.clipboard.writeText(html).then(() => setMsg('Copiado. Mandáselo a quien mantiene Vitalis para ajustar el botón.', 'ok', 10000), () => setMsg('No pude copiar.', 'err'));
  }

  // ---- la lista completa de news de la estación (1.29.0): lo que no está en ella dejó de ser new (`crm_full` en la base). Solo si la lista no está paginada ----
  let fullSig = '', fullAt = 0;
  function fullReport(list) {
    if (!list || !list.length || loginPage()) return;
    const tot = pagerTotal(); if (tot != null && list.length < tot) return; // paginada: no es la lista entera
    const ids = list.filter((c) => c.id).map((c) => ({ id: c.id, brand: c.brand }));
    const sig = ids.map((c) => c.brand + '|' + c.id).sort().join(','), now = Date.now();
    if (sig === fullSig && now - fullAt < 5 * 6e4) return; // la misma lista: cada 5 min alcanza
    fullSig = sig; fullAt = now; send({ type: 'crm-full', ids: ids.slice(0, 2000) });
  }
  // ---- estación: lo que vio esta pestaña al leer (filas, status de cada una, si hay sesión, el total que dice el CRM) ----
  let stLast = '', stLastAt = 0;
  // el team leader de prueba (el dueño, 15/12/2026: "que el teamleader pueda tener estación de new… y que pueda subir transactions, aunque aun
  // no pueda ver nada dentro de Vitalis"): la estación con News y Transactions, y los FTD aprobados van a la base (trial_ftds), sin nombres
  function trTL() { return !!(trial && trial.joined && trial.role === 'tl'); }
  function trFtdSend(rows) {
    const out = rows.slice(0, 500).map((x) => ({ id: x.id, tx: x.tx, date: x.date, time: x.time, amount: x.amount, country: x.country, aff: x.aff, camp: x.camp, reg: x.reg, brand: x.brand, agent: x.agent }));
    const sig = JSON.stringify(out.map((x) => x.id + '|' + x.tx + '|' + x.agent));
    if (!out.length || (sig === trFtdSig && Date.now() - trFtdAt < 10 * 6e4)) return; // lo mismo, como mucho cada 10 min
    trFtdSig = sig; trFtdAt = Date.now();
    send({ type: 'trial-ftds', rows: out }).then((r) => { if (!r || !r.ok) trFtdSig = ''; });
  }
  function stReport() {
    const trx = stView === 'trx', lds = stView === 'leads', list = trx ? (trial ? trSales : sales) : lds ? (rosPage && rosPage.rows) : seen, statuses = {};
    if (!trx && !lds && seen) for (const c of seen) { const k = String(c.status || '').slice(0, 60); if (k) statuses[k] = (statuses[k] || 0) + 1; }
    const m = { type: 'station-scan', login: loginPage(), table: !!list, n: list ? list.length : 0, total: pagerTotal(), statuses };
    if (lds && rosPage) m.cols = !!(rosPage.cols.reg && rosPage.cols.agent && rosPage.cols.status); // sin registro, Sales Rep o Sales Status no se puede contar
    const sig = JSON.stringify([m.login, m.table, m.n, m.total, statuses, m.cols]);
    if (sig === stLast && Date.now() - stLastAt < 8000) return;
    stLast = sig; stLastAt = Date.now();
    send(m).then((r) => { const p = (r && r.problem) || '', w = (r && r.sweep) || null; if (p !== stProb || JSON.stringify(w) !== JSON.stringify(swLast)) { stProb = p; swLast = w; if (ui) render(); } });
  }

  /* ================= leads exactos: la pestaña "Leads" de la estación recorre la lista entera ================= */
  // (el dueño, 9/12/2026: "que a partir de ahora el conteo de leads sea exacto"). Vitalis solo veía a un cliente mientras estaba en New/Talking:
  // si después lo pasaban a otro agente o a otra mesa, no se enteraba. La cuenta exacta es la del CRM: la lista de clientes de la mesa con todos
  // los status, la más nueva arriba. Esta pestaña la recorre página por página cuando la extensión se lo pide (cada 15 min lo de ayer y hoy,
  // cada 2 h el mes), un paso por vez, solo leyendo y tocando el paginado, y corta cuando llega a los registrados antes de la fecha pedida.
  // De cada fila sale: ID, país, registro, Sales Rep, campaña, afiliador, y el status solo para saber si sigue en New (no se guarda).
  let rosPage = null, swLast = null, swStepAt = 0;
  const sweepingNow = () => !!SWP && Date.now() - swStepAt < 6e4; // en medio de un recorrido (si la extensión dejó de pedir pasos, ya no)
  const MAXP = 120;
  const inUse = () => document.hasFocus() && Date.now() - lastInput < 15000; // la estás usando: no te la muevo
  function rosterOf(T) {
    let best = null;
    for (const t of T) {
      const ix = {}; for (const k in CL) ix[k] = idxOf(t.labels, CL[k]);
      if (ix.id < 0 || isFtdTable(mapFtd(t.labels))) continue;
      const g = (c, k) => (ix[k] >= 0 ? c[ix[k]] || '' : ''), rows = [];
      for (const c of t.rows) {
        const id = g(c, 'id').trim(); if (!/^[\w-]{2,30}$/.test(id) || !/\d/.test(id)) continue;
        const r = parseDT(g(c, 'created')), ag = g(c, 'agent').replace(/\s+/g, ' ').trim();
        let st = canon(g(c, 'status').trim()); if (NOT_SALES.test(st)) st = '';
        rows.push({ id, country: g(c, 'country').slice(0, 60), reg: r ? r.date + (r.time ? ' ' + r.time : '') : '', agent: NOREP.test(ag) ? '' : ag.slice(0, 80), status: st.slice(0, 60),
          camp: g(c, 'camp').slice(0, 120), aff: g(c, 'aff').slice(0, 60), desk: g(c, 'desk').slice(0, 80) });
      }
      const x = { rows, cols: { reg: ix.created >= 0, agent: ix.agent >= 0, status: ix.status >= 0 && rows.some((r) => r.status) } };
      if (!best || rows.length > best.rows.length) best = x;
    }
    return best;
  }
  // ---- el paginado de la lista: botón siguiente, primera, en qué página estamos y si es la última ----
  // Solo dentro de una caja de paginado que no contenga la lista, y nunca un botón de una fila: acá no se toca nada que no sea pasar de página.
  const PG_BOX = '.dx-pager,.mat-mdc-paginator,.mat-paginator,mat-paginator,.ant-pagination,.p-paginator,.pagination,[class*=paginat],[class*=pager]';
  const PG_ROW = 'tr,td,[role=row],[role=gridcell],.dx-row';
  const vis = (e) => !!e && e.offsetParent !== null && !isMine(e);
  const pgCls = (b) => (b.className && typeof b.className === 'string' ? b.className : '');
  const pgLab = (b) => ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + pgCls(b)).toLowerCase(); // etiqueta y clase (el texto, solo si es una flecha)
  const pgTxt = (b) => (b.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const pgOff = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true' || pgCls(b).split(/\s+/).some((c) => /^(disabled|is-disabled|dx-button-disable|dx-state-disabled)$|[a-z]-disabled$/.test(c));
  function pager() {
    const boxes = [...document.querySelectorAll(PG_BOX)].filter((x) => vis(x) && !x.closest(PG_ROW) && !x.querySelector('table,[role=row],[role=grid],.dx-data-row')).slice(0, 10);
    const btns = boxes.flatMap((x) => [...x.querySelectorAll('button,a,[role=button],li,.dx-navigate-button,.dx-page')]).filter(vis).slice(0, 200);
    const find = (re, tx) => btns.find((b) => re.test(pgLab(b)) || tx.test(pgTxt(b)));
    const next = find(/\bnext\b|siguiente|navigation-next|dx-next|-next\b/, /^(next|siguiente|[›>»])$/) || null;
    const prev = find(/\bprev(ious)?\b|anterior|navigation-previous|dx-prev|-prev\b/, /^(prev|previous|anterior|[‹<«])$/) || null;
    const one = btns.find((b) => pgTxt(b) === '1' && /dx-page\b|ant-pagination-item|page-item|page-link|p-paginator-page|\bpage\b/.test(pgLab(b))) || null; // el botón de la página 1
    const first = find(/\bfirst\b|primera|navigation-first|dx-first|-first\b/, /^(first|primera|[⇤])$/) || one;
    const txt = boxes.map((x) => (x.textContent || '').replace(/\s+/g, ' ')).join(' | ').slice(0, 400);
    let page = null, pages = null;
    let m = txt.match(/(?:page|p[aá]g(?:ina)?)\s*(\d+)\s*(?:of|de|\/)\s*(\d+)/i); if (m) { page = +m[1]; pages = +m[2]; }
    if (page == null) { m = txt.match(/(\d[\d.,]*)\s*[-–]\s*(\d[\d.,]*)\s*(?:of|de)\s*(\d[\d.,]*)/i); if (m) { const a = +m[1].replace(/[.,]/g, ''), b = +m[2].replace(/[.,]/g, ''), n = +m[3].replace(/[.,]/g, ''), sz = b - a + 1; if (sz > 0) { page = Math.ceil(b / sz); pages = Math.ceil(n / sz); } } }
    if (page == null) { const act = btns.find((b) => /\bactive\b|ant-pagination-item-active|mat-mdc-paginator-page-active|dx-selection|p-highlight/i.test(pgCls(b)) || b.getAttribute('aria-current')); if (act && /^\d+$/.test(pgTxt(act))) page = +pgTxt(act); }
    const btn = (b) => (b && !pgOff(b) ? b : null);
    return { ok: !!(next || first || prev || page != null), next: btn(next), first: btn(first), prev, page: page == null && prev && pgOff(prev) ? 1 : page, pages, last: pages != null && page != null && page >= pages, txt };
  }
  function pagerDiag() { // solo la forma del paginado (etiquetas y clases; del texto, el largo y los números tapados): ningún dato de clientes
    const sh = (e, t) => ({ tag: e.tagName.toLowerCase(), cls: pgCls(e).slice(0, 100), aria: (e.getAttribute('aria-label') || '').slice(0, 40), ...(t ? { txt: (e.textContent || '').replace(/\s+/g, ' ').replace(/\d/g, '#').trim().slice(0, 40) } : { len: (e.textContent || '').trim().length }), off: pgOff(e) });
    const boxes = [...document.querySelectorAll(PG_BOX)].filter((e) => !isMine(e) && !e.closest(PG_ROW)).slice(0, 6);
    return JSON.stringify({ v: VER, page: (location.pathname + location.hash).replace(/\d/g, '#').slice(0, 80), heads: (tables().sort((a, b) => b.rows.length - a.rows.length)[0] || { labels: [] }).labels.slice(0, 40),
      boxes: boxes.map((x) => { const grid = !!x.querySelector('table,[role=row],[role=grid],.dx-data-row'); // una caja que tiene la lista adentro: de sus botones, solo la forma
        return { ...sh(x, false), vis: vis(x), grid, btns: [...x.querySelectorAll('button,a,[role=button],li,.dx-navigate-button,.dx-page,.dx-info')].filter((e) => !e.closest(PG_ROW)).slice(0, 20).map((e) => sh(e, !grid)) }; }) });
  }
  const tap = (el) => { // un clic "entero" (apretar y soltar), por si el paginado no escucha el clic solo
    const o = { bubbles: true, cancelable: true, view: window, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    try { el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o)); } catch (e) {}
    el.click();
  };
  const pgSig = (rows) => rows.length + '|' + rows.slice(0, 3).map((r) => r.id).join(',') + '|' + rows.slice(-3).map((r) => r.id).join(',');
  const dayAdd = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate()); };
  // El recorrido va de a un paso por pedido de la extensión (cada 5 a 10 s, solo en horario): acá no hay relojes, porque a una pestaña en segundo
  // plano Chrome se los frena a uno por minuto. Cada paso: ¿ya cargó la página que pedí? → la leo → toco "siguiente" (o termino).
  let SWP = null;
  function sweepStep(m) {
    if (stView !== 'leads') return { err: 'no' };
    if (m.start) { if (!/^\d{4}-\d{2}-\d{2}$/.test(m.cutoff || '')) return { err: 'no' };
      SWP = { cutoff: m.cutoff, full: !!m.full, stop: dayAdd(m.cutoff, -1), out: new Map(), all: new Set(), pages: 0, size: 0, seq: 0, bad: 0, prevReg: '', minDay: '', total: null, wait: null, end: '' }; } // stop: un día de margen, el del borde no se da por ido
    const S = SWP; if (!S) return { lost: true };
    const done = (err, diag) => {
      SWP = null;
      try { const P = pager(); if (S.pages > 1 && P.first && P.page !== 1 && !inUse()) { refAt = Date.now(); P.first.click(); } } catch (e) {} // queda en la primera página
      if (!err && !S.out.size) err = 'nada';
      const from = S.end === 'corte' ? S.cutoff : (S.minDay && S.minDay > S.cutoff ? S.minDay : S.cutoff); // si la lista terminó antes de la fecha pedida, cubre desde su registro más viejo
      send({ type: 'crm-roster', ok: !err, err: err || '', diag: err ? diag || '' : '', rows: err ? [] : [...S.out.values()], pages: S.pages, total: S.total, from, full: S.full, brand, end: S.end, at: Date.now() });
      stLast = ''; setTimeout(() => refresh(true), 1500); // el panel y la estación se enteran de cómo terminó
      return { done: true, err: err || '' };
    };
    try {
      swStepAt = Date.now();
      if (inUse()) return done('en-uso');
      const R = rosterOf(tables()); let P = pager();
      if (!R || !R.rows.length) { if (S.wait && Date.now() - S.wait.since < 5e4) return { busy: true }; return done(loginPage() ? 'login' : S.pages ? 'sin-lectura' : 'sin-tabla'); }
      if (S.wait) { // ¿ya está la página que pedí? (cambió, y vino entera salvo que sea la última)
        const sig = pgSig(R.rows), moved = sig !== S.wait.old, whole = R.rows.length >= S.size || P.last || !S.size;
        if (!moved || !whole) {
          const age = Date.now() - S.wait.since;
          if (age > 5e4) return done('sin-lectura');
          if (!moved && age > 2e4 && !S.wait.tapped && S.wait.page != null && P.page === S.wait.page) { const b = S.wait.dir === 'next' ? P.next : P.first; if (b) { S.wait.tapped = true; refAt = Date.now(); tap(b); } } // el clic solo no alcanzó (y sé que sigo en la misma página)
          return { busy: true, page: S.pages };
        }
        if (S.wait.dir === 'next' && S.wait.page != null && P.page != null && P.page !== S.wait.page + 1) return done('salto'); // se movió solo o de a dos: esta lectura no sirve
        S.wait = null;
      } else if (!S.pages) { // el arranque: columnas y primera página
        if (!R.cols.reg || !R.cols.agent || !R.cols.status) return done('columnas', pagerDiag());
        if ((P.page != null && P.page > 1) || (P.page == null && P.prev && !pgOff(P.prev))) {
          if (!P.first) return done('paginado', pagerDiag());
          S.wait = { old: pgSig(R.rows), page: P.page, dir: 'first', since: Date.now() }; refAt = Date.now(); P.first.click();
          return { busy: true, page: 0 };
        }
      }
      // leer esta página
      if (!S.pages) { S.total = pagerTotal(); S.size = R.rows.length; }
      S.pages++;
      let older = 0, dated = 0;
      for (const r of R.rows) {
        S.all.add(r.id);
        if (!r.reg) continue; dated++;
        if (S.prevReg && r.reg > S.prevReg) S.bad++; S.seq++; S.prevReg = r.reg; // ¿la más nueva arriba?
        const d = r.reg.slice(0, 10);
        if (d < S.stop) { older++; continue; }
        S.out.set(r.id, r); if (!S.minDay || d < S.minDay) S.minDay = d;
      }
      if (!dated) return done('columnas', pagerDiag());
      const sorted = S.seq < 5 || S.bad <= Math.max(1, S.seq * 0.03), tot = pagerTotal();
      if (older === dated && sorted) { S.end = 'corte'; return done(''); } // toda la página es de antes de la fecha: hasta acá
      if (P.last || (tot != null && S.all.size >= tot)) { S.end = 'fin'; return done(''); } // la última página, confirmada (por "página N de N" o porque ya leí el total que dice el CRM)
      if (!P.next) return done('paginado', pagerDiag()); // sin "siguiente" y sin poder confirmar que es el final: no se da por leída
      if (!sorted && (P.pages == null || P.pages > 40)) return done('orden'); // sin ordenar por registro no hay dónde cortar (si son pocas páginas, se lee toda igual)
      if (S.pages >= MAXP) return done('tope');
      S.wait = { old: pgSig(R.rows), page: P.page, dir: 'next', since: Date.now() }; refAt = Date.now(); P.next.click();
      return { busy: true, page: S.pages };
    } catch (e) { return done('error', String((e && e.message) || e).slice(0, 300)); }
  }
  function pagerTotal() { // el total que dice el CRM debajo de la lista ("Page 1 of 7 (634 items)", "1-100 of 634", "Total: 634")
    const els = [...document.querySelectorAll('.dx-info,.dx-pages,.ant-pagination-total-text,.ant-pagination,[class*=pager],[class*=pagination],[class*=total]')].slice(0, 30);
    for (const e of els) {
      if (isMine(e)) continue;
      const t = (e.textContent || '').replace(/\s+/g, ' ').slice(0, 200);
      const m = t.match(/\((\d[\d.,]*)\s*(?:items|registros|elementos|filas|results|resultados|entries)\)/i)
        || (!/p[aá]g/i.test(t) && t.match(/\b(?:of|de)\s+(\d[\d.,]*)\b/i)) || t.match(/total\s*:?\s*(\d[\d.,]*)/i);
      if (m) { const n = parseInt(m[1].replace(/[.,]/g, ''), 10); if (n >= 0 && n < 1e7) return n; }
    }
    return null;
  }

  // la página cambió: leo de nuevo cuando se queda quieta 0,6 s, y como mucho a los 2 s aunque no pare de moverse (un reloj, una animación).
  // Si leer la lista tarda (tablas muy grandes), espero más entre lecturas para no trabar el CRM.
  let t = null, firstMut = 0;
  const mine = (n) => { const h = n && n.nodeType === 1 ? n : n && n.parentElement; return !!(h && ((ui && (h === ui.h || ui.h.contains(h))) || h.id === 'vitalis-cur-pill' || h.id === 'ftd-agenda-overlay' || h.id === 'vitalis-dock')); };
  const obs = new MutationObserver((muts) => {
    if (muts.every((m) => mine(m.target) || (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].length > 0 && [...m.addedNodes, ...m.removedNodes].every(mine)))) return; // lo que cambió es de Vitalis
    const now = Date.now(), quiet = Math.min(3000, Math.max(600, lastMs * 4)), cap = Math.max(2000, quiet * 2);
    if (stView && now - refAt > 12000 && now - lastRead < 30000) return; // la estación lee después de su ⟳ (y cada 30 s por las dudas), no con cada cambio de la página
    schedCur();
    if (!firstMut) firstMut = now;
    clearTimeout(t);
    t = setTimeout(() => { firstMut = 0; refresh(); }, Math.max(0, Math.min(quiet, firstMut + cap - now)));
  });
  const start = () => { obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true }); refresh(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  addEventListener('hashchange', () => setTimeout(refresh, 300));
  addEventListener('popstate', () => schedCur());
})();
