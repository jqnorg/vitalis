
/* ============================================================
   Acciones: ventas, sin detalle, agenda, turno, CSV, avisos
   ============================================================ */
const uniq=fn=>[...new Set(ftds.map(fn).filter(Boolean).map(String))].sort((a,b)=>a.localeCompare(b));
const dlist=(id,vals)=>`<datalist id="${id}">${vals.map(v=>`<option value="${esc(v)}">`).join('')}</datalist>`;
const tipoBadge=f=>isLate(f)?`<span class="badge late">late ${lateDays(f)} d</span>`:'<span class="badge new">new</span>';
const noRO=()=>{if(readOnly){toast('Solo lectura.','err');return false}return true};
// el team leader carga ventas de toda la mesa: lista de vendedores
const sellerOpts=sel=>members.filter(m=>m.active||m.id===sel).sort((a,b)=>(b.id===me)-(a.id===me)||a.name.localeCompare(b.name))
  .map(m=>`<option value="${esc(m.id)}"${m.id===sel?' selected':''}>${m.id===me?'Yo ('+esc(m.name)+')':esc(m.name)}</option>`).join('');

/* ---------- venta: nueva / editar ---------- */
function ftdForm(f){
  if(!f)return; // las ventas nuevas entran solo desde el CRM con la extensión: acá solo se editan
  if(!ready||!noRO())return;
  const isNew=!f,te=todayS();
  const r=f?{...f}:{date:te,time:nowHM(),brand:last.brand||DEF_BRAND,country:last.country||'',aff:last.aff||'',camp:last.camp||'',reg:te};
  const reg=String(r.reg||r.date),regD=reg.slice(0,10),regT=reg.slice(11,16);
  const v=k=>esc(r[k]??'');
  const seller=isLeader()?(f?f.uid:(local.get('lastSeller','')&&members.some(m=>m.id===local.get('lastSeller','')&&m.active)?local.get('lastSeller',''):me)):null;
  const body=`<div class="fgrid">
    ${seller?`<label class="fld full"><span>Vendedor</span><select name="uid">${sellerOpts(seller)}</select></label>`:''}
    <label class="fld"><span>Marca</span><input name="brand" list="dlB" value="${v('brand')}"></label>
    <label class="fld"><span>ID <i>*</i></span><input name="id" value="${v('id')}" autofocus></label>
    <label class="fld"><span>Country</span><input name="country" list="dlC" value="${v('country')}"></label>
    <label class="fld"><span>Amount USD <i>*</i></span><input name="amount" inputmode="decimal" value="${f?esc(String(f.amount).replace('.',',')):''}"></label>
    <label class="fld"><span>Affiliate</span><input name="aff" list="dlA" value="${v('aff')}"></label>
    <label class="fld"><span>Campaign</span><input name="camp" list="dlK" value="${v('camp')}"></label>
    <div class="fld"><span>Fecha FTD</span><div class="frow" style="flex-wrap:nowrap"><input type="date" name="date" max="${te}" value="${v('date')}" style="flex:1" aria-label="Fecha FTD"><input type="time" name="time" value="${v('time')}" aria-label="Hora FTD"></div></div>
    <div class="fld"><span>Registro</span><div class="frow" style="flex-wrap:nowrap"><input type="date" name="regD" max="${te}" value="${esc(regD)}" style="flex:1" aria-label="Fecha de registro"><input type="time" name="regT" value="${esc(regT)}" aria-label="Hora de registro"></div></div>
    <div class="full frow" style="align-items:center"><span class="chips">${[['Mismo día',0],['Ayer',1],['2 días antes',2],['7 días antes',7]].map(([l,n])=>`<button type="button" class="chip" data-reg="${n}">${l}</button>`).join('')}</span><span style="flex:1"></span><span id="fTipo"></span></div>
    <label class="fld full"><span>Transacción</span><input name="tx" value="${v('tx')}"></label>
  </div><div class="wbox" id="fDup" hidden></div><div class="ebox" id="fErr"></div>
  ${dlist('dlB',[...new Set([DEF_BRAND,'Trade24Seven',...uniq(x=>x.brand)])])}${dlist('dlC',uniq(x=>x.country))}${dlist('dlA',uniq(x=>x.aff))}${dlist('dlK',uniq(x=>x.camp))}`;
  let dupOk='';
  const read=api=>{
    const g=n=>api.q(`[name=${n}]`).value.trim();
    const rec={brand:g('brand'),id:g('id'),name:'',country:g('country'),aff:g('aff'),camp:g('camp'),date:g('date'),time:g('time'),tx:g('tx')||undefined};
    const amt=parseAmount(g('amount'));
    if(!rec.id)return {err:'Falta el ID.',k:'id'};
    if(isNaN(amt))return {err:'Monto inválido.',k:'amount'};
    if(!/^\d{4}-\d{2}-\d{2}$/.test(rec.date))return {err:'Fecha inválida.',k:'date'};
    if(rec.date>todayS())return {err:'La fecha del FTD no puede ser futura.',k:'date'};
    const rd=g('regD')||rec.date;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(rd))return {err:'Registro inválido.',k:'regD'};
    if(rd>rec.date)return {err:'El registro no puede ser posterior al FTD.',k:'regD'};
    rec.reg=rd+(g('regT')?' '+g('regT'):'');rec.amount=amt;
    if(!rec.camp)rec.camp='';
    const u=api.q('[name=uid]');if(u)rec.uid=u.value;
    return {rec};
  };
  const tipo=api=>{const d=api.q('[name=date]').value,rd=api.q('[name=regD]').value||d;api.q('#fTipo').innerHTML=d?tipoBadge({date:d,reg:rd}):'';
    $$('[data-reg]',api.box).forEach(c=>c.classList.toggle('on',!!d&&rd===addDays(d,-c.dataset.reg)))};
  const save=async(api,again)=>{
    $$('input.bad',api.box).forEach(x=>x.classList.remove('bad'));api.q('#fErr').textContent='';
    const R=read(api);
    if(R.err){api.q('#fErr').textContent=R.err;const el=api.q(`[name=${R.k}]`);el.classList.add('bad');el.focus();return false}
    const rec=R.rec,key=norm(rec.id)+'|'+norm(rec.brand);
    const dup=team.find(x=>x._id!==(f&&f._id)&&norm(x.id)===norm(rec.id)&&norm(x.brand||'')===norm(rec.brand||''));
    if(dup&&dupOk!==key){dupOk=key;const w=api.q('#fDup');w.hidden=false;w.innerHTML=`⚠ Ya existe un FTD de ${esc(rec.brand)} con ID <b>${esc(rec.id)}</b> (${dm(dup.date)} · ${esc(dup.name)}${dup.uid!==me?' · lo cargó '+esc(memberName(dup.uid)):''}). Guardá de nuevo para cargarlo igual.`;return false}
    if(isNew){if(!await commitNew(rec))return false}
    else{if(rec.uid&&rec.uid!==f.uid)rec.n=nextNFor(rec.uid);if(!await B.updFtd(f,rec))return false;toast(`Venta #${rec.n||f.n} actualizada: <b>${esc(rec.id)}</b> ${esc(rec.name)}${rec.uid&&rec.uid!==me?' de '+esc(memberName(rec.uid)):''}`)}
    if(again){ // seguir cargando: limpia lo propio de la venta, mantiene marca/país/afiliador/campaña
      for(const n of ['id','amount','tx'])api.q(`[name=${n}]`).value='';
      api.q('[name=time]').value=nowHM();api.q('[name=regD]').value=api.q('[name=date]').value;api.q('[name=regT]').value='';
      api.q('#fDup').hidden=true;dupOk='';tipo(api);api.q('[name=id]').focus();return false;
    }
  };
  const acts=isNew?[{l:'Cancelar'},{l:'Guardar y otra',fn:api=>save(api,true)},{l:'Guardar',cls:'pri',fn:api=>save(api)}]
    :[{l:'Borrar',cls:'danger l',fn:async()=>{await borrarFtd(f)}},{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:api=>save(api)}];
  modal({title:isNew?'Nueva venta':`Editar venta #${f.n}${f.uid!==me?' de '+esc(memberName(f.uid)):''}`,body,actions:acts,wide:1,
    onOpen(api){
      tipo(api);
      api.box.addEventListener('input',e=>{if(['date','regD'].includes(e.target.name))tipo(api);if(e.target.name==='id'||e.target.name==='brand'){api.q('#fDup').hidden=true;dupOk=''}});
      api.box.addEventListener('click',e=>{const c=e.target.closest('[data-reg]');if(!c)return;const d=api.q('[name=date]').value||todayS();api.q('[name=regD]').value=addDays(d,-c.dataset.reg);if(c.dataset.reg==='0')api.q('[name=regT]').value='';tipo(api)});
      if(!isNew)setTimeout(()=>api.q('[name=amount]').focus(),0);
    }});
}
async function commitNew(rec){
  const other=rec.uid&&rec.uid!==me;
  if(rec.uid)local.set('lastSeller',rec.uid);
  rec.n=other?nextNFor(rec.uid):nextN();
  last={brand:rec.brand,country:rec.country,aff:rec.aff,camp:rec.camp};local.set('last',last);
  const ym=rec.date.slice(0,7),before=calc(ym);
  if(!await B.addFtd(rec))return false;
  if(other){toast(`Venta cargada a <b>${esc(memberName(rec.uid))}</b>: ${esc(rec.id)} ${esc(rec.name)}, ${money(rec.amount)} USD`);return true}
  const s=calc(ym);
  toast(`✔ FTD #${rec.n} · <b>${esc(rec.id)}</b> · ${esc(rec.name)} · ${money(rec.amount)} USD${isLate(rec)?' · '+sp('warn','late '+lateDays(rec)+' d'):''}<br><span class="dim">${esc(mLong(ym))}: ${plural(s.n,'FTD')} · ${money(s.usd)} USD${s.next?' · '+progressTxt(s):''}</span>`);
  if(s.tier>before.tier){toast(`🎉 ¡${s.n} FTDs! Bono de ${s.bono} USD desbloqueado.`,'win',{ms:9000});beep(2)}
  return true;
}
async function borrarFtd(f){
  if(!noRO())return false;
  if(!await confirmar('Borrar venta',`¿Borrar FTD #${f.n} · ${dm(f.date)}/${f.date.slice(0,4)} · <b>${esc(f.id)}</b> · ${esc(f.name)} · ${money(f.amount)} USD?`,'borrar',true))return false;
  if(!await B.delFtd(f))return false;
  toast(`✔ FTD #${f.n} borrado.`);return true;
}

/* ---------- team leader: cargar ventas de la mesa ---------- */
// list: ventas con .uid (vendedor) o sin uid y con .agent (nombre en el CRM que no se pudo emparejar)
/* ---------- desvinculados: gente del CRM que ya no está en la mesa ---------- */
const NOREP=/^(-+|n\/?a|none|null|undefined|sin asignar|no asignado|unassigned|system|sistema|admin)$/i;
const repName=n=>{n=String(n||'').replace(/\s+/g,' ').trim();return n&&!NOREP.test(n)&&/[a-zà-ÿ].*[a-zà-ÿ]/i.test(n)?n:''};
function formersModal(ids){ // un desvinculado que en realidad es alguien de la mesa: se unen sus ventas
  const F=members.filter(m=>m.former&&(!ids||ids.includes(m.id))).sort((a,b)=>a.name.localeCompare(b.name));
  if(!F.length)return toast('No hay desvinculados para revisar.');
  const opts=members.filter(m=>m.active).sort((a,b)=>a.name.localeCompare(b.name)).map(m=>`<option value="${esc(m.id)}">Es ${esc(m.name)}</option>`).join('');
  modal({title:'Desvinculados',wide:1,body:`<p class="mp">Si alguno en realidad es alguien de la mesa (con otro nombre en el CRM), elegilo: sus ventas pasan a esa persona y queda guardado para la próxima.</p>
    <div class="fm-list">${F.map(m=>`<label class="fm-row"><span class="who-cell">${avatar(m.name)}<span><b>${esc(m.name)}</b><small>${plural(team.filter(f=>f.uid===m.id).length,'venta')}${m.crm_name&&m.crm_name!==m.name?' · en el CRM: '+esc(m.crm_name):''}</small></span></span>
      <select data-fm="${esc(m.id)}"><option value="">Desvinculado</option>${opts}</select></label>`).join('')}</div>`,
    actions:[{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>{
      const pick=[...api.box.querySelectorAll('[data-fm]')].filter(s=>s.value).map(s=>[s.dataset.fm,s.value]);
      if(!pick.length)return;
      let n=0;for(const [src,dst] of pick){const r=await B.rpc('merge_former',{src,dst});if(r&&r.ok)n+=r.moved}
      await reloadMembers();team=(await fetchAll('sales','*','date')).map(S2F);mine();refresh();
      toast(`Listo: ${plural(n,'venta pasó','ventas pasaron')} a quien corresponde.`);
    }}]});
}
async function addForSellers(list,src){
  const sin=list.filter(x=>!x.uid);
  const ok=list.filter(x=>x.uid);
  let added=0;
  if(ok.length){
    const next={};const rows=ok.sort(byDate).map(f=>{next[f.uid]=next[f.uid]||nextNFor(f.uid);const o={...f,n:next[f.uid]++};delete o.agent;return o});
    const T=toast('Guardando…','ok',{sticky:1});
    const r=await B.addMany(rows,(i,t)=>T.set(`Guardando… ${i}/${t}`));T.close();
    if(!r)return {err:'no se pudo guardar en la base'};
    added=rows.length;
    const per={};for(const x of rows)per[x.uid]=(per[x.uid]||0)+1;
    toast(`${plural(added,'venta nueva','ventas nuevas')} ${esc(src||'')}: ${Object.entries(per).map(([u,n])=>`${esc(memberName(u).split(/\s+/)[0])} ${n}`).join(', ')}`);
  }
  if(sin.length){
    const names=[...new Set(sin.map(x=>x.agent||''))];
    toast(`${plural(sin.length,'venta')} sin vendedor${names.some(Boolean)?': '+names.filter(Boolean).map(n=>`<b>${esc(n)}</b>`).join(', '):''}.`,'warn',{sticky:1,key:'asignar',actions:[{l:'Asignar',fn:()=>assignModal(sin,src)}]});
  }
  return {added,unmatched:sin.length};
}
function assignModal(rows,src){ // "¿quién es «J. Ortega»?" → se guarda como nombre en el CRM y se cargan
  const names=[...new Set(rows.map(x=>x.agent||''))];
  const body=`<p class="mp">Elegí quién es cada uno. Queda guardado para la próxima.</p>`+names.map((n,i)=>`<label class="fld" style="margin-top:10px"><span>${n?`En el CRM: <b>${esc(n)}</b> (${rows.filter(x=>(x.agent||'')===n).length})`:`Sin nombre de agente (${rows.filter(x=>!x.agent).length})`}</span>
    <select data-an="${i}"><option value="">No es de la mesa: no cargar</option>${sellerOpts('')}</select></label>`).join('');
  modal({title:'Asignar ventas',body,actions:[{l:'Cancelar'},{l:'Cargar',cls:'pri',fn:async api=>{
    const pick=names.map((n,i)=>api.q(`[data-an="${i}"]`).value);
    for(let i=0;i<names.length;i++)if(pick[i]&&names[i]){const r=await B.rpc('set_crm_name',{uid:pick[i],nm:names[i]});if(r){const m=members.find(x=>x.id===pick[i]);if(m)m.crm_name=names[i]}}
    const list=rows.map(x=>({...x,uid:pick[names.indexOf(x.agent||'')]||null})).filter(x=>x.uid);
    if(list.length)await addForSellers(list,src);
  }}]});
}

/* ---------- FTDs sin detalle: ya no se cargan (las ventas entran solo desde el CRM con la extensión); los viejos se pueden quitar ---------- */
function quitarAjuste(ym){
  if(!noRO())return;const n=ajustes[ym]||0;if(!n)return;
  modal({title:'Quitar los FTDs sin detalle',body:`<p class="mp">${esc(mLong(ym))} tiene ${plural(n,'FTD')} sin detalle. Si ${n===1?'lo':'los'} quitás, no se ${n===1?'puede':'pueden'} volver a cargar: las ventas entran solo desde el CRM con la extensión.</p>`,
    actions:[{l:'Cancelar'},{l:'Quitar',cls:'pri',fn:async()=>{if(!await B.setAjuste(ym,0))return false;toast(`${esc(mLong(ym))}: sin FTDs sin detalle.`,'ok',{key:'aj'});refresh()}}]});
}
/* ---------- agenda ---------- */
const dueStr=d=>`${ymd(d)}T${z(d.getHours())}:${z(d.getMinutes())}`;
const byDue=(a,b)=>a.due<b.due?-1:a.due>b.due?1:0;
// Agendar en dos toques: elegís cuándo (botones grandes) y Agendar. Otro día u hora y la palabra clave quedan plegados.
const AG_END='17:30',AG_DIA=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const hTxt=h=>h.replace(/^0(\d)/,'$1');
function workAhead(n){let d=todayS();for(let i=0,k=0;i<n&&k<40;k++){d=addDays(d,1);const w=noTrabajo(d);if(!w||w==='falta')i++}return d} // n días que se trabajan desde hoy
function agDay(d){return d===addDays(todayS(),1)?'Mañana':AG_DIA[parseYMD(d).getDay()]}
function agDefault(){return `${workAhead(1)}T${cfg.hora}`}
function agSlots(country){ // los horarios de un toque (los de hoy, solo si todavía estás en horario); con el país, la hora que más deposita (Radar)
  const te=todayS(),L=[],inM=n=>{const d=new Date(Date.now()+n*6e4);d.setSeconds(0,0);const r=d.getMinutes()%5;if(r)d.setMinutes(d.getMinutes()+5-r);return dueStr(d)};
  for(const [l,n] of [['En 1 hora',60],['En 2 horas',120]]){const v=inM(n);if(v.slice(0,10)===te&&v.slice(11)<=AG_END)L.push({k:'m'+n,l,v})}
  if(nowHM()<'14:00')L.push({k:'h16',l:'Hoy 16:00',v:`${te}T16:00`});
  const d1=workAhead(1),d3=workAhead(3),h=cfg.hora;
  L.push({k:'d1',l:`${agDay(d1)} ${hTxt(h)}`,v:`${d1}T${h}`});
  if(h<'15:00')L.push({k:'d1t',l:`${agDay(d1)} 15:00`,v:`${d1}T15:00`});
  const hb=hourBest(country);
  if(hb&&hb.h>=9&&hb.h<=17){const hv=String(hb.h).padStart(2,'0')+':00';if(!L.some(x=>x.v===`${d1}T${hv}`))L.splice(L.findIndex(x=>x.k==='d1')+1,0,{k:'d1b',l:`${agDay(d1)} ${hb.h}:00`,v:`${d1}T${hv}`,s:`hora fuerte de ${hb.p}`,b:1});else L.find(x=>x.v===`${d1}T${hv}`).s=`hora fuerte de ${hb.p}`}
  L.push({k:'d3',l:`${agDay(d3)} ${hTxt(h)}`,v:`${d3}T${h}`,s:'en 3 días'});
  return L;
}
const agSlotsHTML=country=>agSlots(country).map(x=>`<button type="button" class="ag-s${x.b?' best':''}" data-qk="${x.k}" data-qt="${x.v}">${esc(x.l)}${x.s?`<small>${esc(x.s)}</small>`:''}</button>`).join('');
function agFields(p,o={}){ // o.fixed: el ID ya se sabe (viene de un cliente): no se escribe
  const due=p&&p.due||agDefault(),d=due.slice(0,10),t=due.slice(11,16),kw=p&&p.kw||'',edit=!!(p&&p._id),pais=p&&p.id?(crmStatusOf(p.id)||{}).country||'':'';
  return (o.fixed?`<input type="hidden" name="pid" value="${esc(p.id)}">`
    :`<label class="fld ag-id"><span>ID del lead</span><input name="pid" inputmode="numeric" value="${esc(p?p.id:'')}" placeholder="68636"></label>`)+
    `<div class="ag-q"><span class="ag-l">¿Cuándo lo llamás?</span><div class="ag-slots" data-pais="${esc(pais)}">${agSlotsHTML(pais)}</div><p class="ag-when"></p></div>
    <details class="ag-more"${edit?' open':''}><summary>Otro día u hora</summary><div class="frow">
      <label class="fld" style="flex:0 1 160px"><span>Día</span><input type="date" name="pdate" value="${d}" min="${todayS()}"></label>
      <label class="fld" style="flex:0 1 120px"><span>Hora</span><input type="time" name="ptime" value="${t}"></label></div></details>
    <details class="ag-kw"><summary>Palabra clave <span class="dim">(opcional)</span><b class="ag-kwv">${kw?' · '+esc(kw):''}</b></summary>
      <input name="kw" value="${esc(kw)}" placeholder="la que acordaste con el lead" aria-label="Palabra clave"></details>
    ${o.submit?'<button type="submit" class="btn pri ag-go">Agendar</button>':''}`;
}
function bindAgFields(root){
  const date=root.querySelector('[name=pdate]'),time=root.querySelector('[name=ptime]'),kw=root.querySelector('[name=kw]');
  const mark=()=>{
    const v=`${date.value}T${time.value}`,ks=root.dataset.qk&&root.dataset.qv===v?root.dataset.qk:'';
    $$('[data-qt]',root).forEach(c=>c.classList.toggle('on',ks?c.dataset.qk===ks:c.dataset.qt===v));
    const w=root.querySelector('.ag-when'),dd=/^\d{4}-\d{2}-\d{2}$/.test(date.value)&&time.value?parseDue(v):null;
    if(w)w.innerHTML=dd?`Lo llamás <b>${esc(whenTxt(dd))}</b> <span class="dim">(${esc(rel(dd))})</span>`:'';
  };
  root.addEventListener('click',e=>{const c=e.target.closest('[data-qt]');if(!c)return;const v=c.dataset.qt;date.value=v.slice(0,10);time.value=v.slice(11,16);root.dataset.qk=c.dataset.qk;root.dataset.qv=v;mark()});
  date.addEventListener('input',mark);time.addEventListener('input',mark);
  if(kw)kw.addEventListener('input',()=>{const b=root.querySelector('.ag-kwv');if(b)b.textContent=kw.value.trim()?' · '+kw.value.trim():''});
  const paisOfRoot=()=>{const s=root.querySelector('.ag-slots');return s?s.dataset.pais||'':''};
  let last=agSlotsHTML(paisOfRoot());
  const slots=()=>{const s=root.querySelector('.ag-slots'),h=agSlotsHTML(paisOfRoot());if(s&&h!==last){last=s.innerHTML=h;mark()}}; // "En 1 hora" cambia con la hora
  mark();
  return {mark,slots};
}
function readAg(root){
  const g=n=>root.querySelector(`[name=${n}]`).value.trim();
  const id=g('pid'),kw=g('kw'),d=g('pdate'),t=g('ptime')||cfg.hora;
  if(!id)return {err:'Falta el ID.',k:'pid'};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return {err:'Fecha inválida.',k:'pdate'}; // la palabra clave es opcional (es un dato del cliente)
  const due=`${d}T${t}`;
  return {id,kw,due};
}
let agF=null;
function bindAgForm(form){
  form.innerHTML=agFields(null,{submit:true});
  const F=agF=bindAgFields(form);
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!noRO())return;
    $$('input.bad',form).forEach(x=>x.classList.remove('bad'));
    const R=readAg(form);
    if(R.err){toast(R.err,'err');const el=form.querySelector(`[name=${R.k}]`);el.classList.add('bad');el.focus();return}
    if(parseDue(R.due)<new Date(Date.now()-6e4)){toast('Esa fecha y hora ya pasó.','err');form.querySelector('[name=ptime]').classList.add('bad');return}
    const n=pend.reduce((a,p)=>Math.max(a,p.n||0),0)+1;
    if(!await B.addPend({n,id:R.id,kw:R.kw,due:R.due,notified:false,done:false,created:new Date().toISOString()}))return;
    syncAgKw(R.id,R.kw);
    const dd=parseDue(R.due);
    toast(`✔ Agendado #${n} · <b>${esc(R.id)}</b>${R.kw?' · '+esc(R.kw):''} · ${esc(whenTxt(dd))} <span class="dim">(${esc(rel(dd))})</span>`);
    form.querySelector('[name=pid]').value='';form.querySelector('[name=kw]').value='';form.querySelector('.ag-kwv').textContent='';form.querySelector('.ag-kw').open=false;
    const df=agDefault();form.querySelector('[name=pdate]').value=df.slice(0,10);form.querySelector('[name=ptime]').value=df.slice(11);delete form.dataset.qk;F.slots();
    form.querySelector('[name=pid]').focus();primeAudio();check();
  });
}
function pendItem(p,now,compact){
  const d=parseDue(p.due),venc=!p.done&&d<=now,f=!p.done&&soldOf(p.id),cs=!p.done&&crmStatusOf(p.id),dn=cs&&cs.grp==='dnc';
  const st=p.done?'hecho'+(p.doneAt?' '+dayLabel(new Date(p.doneAt)):''):venc?'vencido · '+rel(d):rel(d);
  const tags=(f?`<span class="badge paid" title="${esc(money(f.amount))} USD">Ya depositó ${esc(f.date===todayS()?'hoy':dm(f.date))}${f.uid!==me?' con '+esc(first(f.uid)):''}</span>`:'')+(dn?'<span class="badge bad">Do Not Call</span>':cs&&!f&&paidCrm(cs)?stBadge(cs):''); // en la agenda solo importa si ya depositó (el dueño, 30/11/2026: "dejó de ser new" ahí no dice nada)
  const acts=p.done?`<button type="button" class="ib" data-act="pDeshacer" title="Volver a pendiente">Deshacer</button><button type="button" class="ib del" data-act="pDel" title="Borrar">Borrar</button>`
    :`<button type="button" class="btn sm pri" data-act="pHecho">${f||dn?'Cerrar':'Hecho'}</button><button type="button" class="ib" data-act="pMas" data-m="60" title="Posponer 1 hora">+1 h</button>`+
     (compact?'':`<button type="button" class="ib" data-act="pManana" title="Pasar a mañana">Mañana</button><button type="button" class="ib" data-act="pEdit" title="Editar">Editar</button><button type="button" class="ib del" data-act="pDel" title="Borrar">Borrar</button>`);
  return `<div class="ai${venc?' venc':''}${p.done?' done':''}" data-pid="${esc(p._id)}"><span class="wh ${venc?'warn':!p.done&&p.due.slice(0,10)===todayS()?'info':'dim'}">${esc(whenTxt(d))}</span><span class="id">${esc(p.id)}</span><span class="kw" title="${esc(p.kw)}">${esc(p.kw)}<small>${esc(st)}</small>${tags?' '+tags:''}</span><span class="ac wr">${acts}</span></div>`;
}
const pendOf=el=>{const r=el.closest('[data-pid]');return r&&pend.find(p=>p._id===r.dataset.pid)};
const clearAlert=p=>{const t=$(`#toasts [data-key="p${p._id}"]`);if(t)t.remove()};
async function pendHecho(p){
  if(!p||!noRO())return;
  if(await B.updPend(p,{done:true,doneAt:new Date().toISOString()})){clearAlert(p);toast(`✔ #${p.n} · <b>${esc(p.id)}</b> · ${esc(p.kw)} → hecho`,'ok',{actions:[{l:'Deshacer',fn:()=>B.updPend(p,{done:false,doneAt:null})}]})}
}
async function posponer(p,minutes,toDate){
  if(!p||!noRO())return;
  let d;
  if(toDate){d=parseDue(p.due);const n=parseYMD(toDate);d.setFullYear(n.getFullYear(),n.getMonth(),n.getDate())}
  else{d=new Date(Date.now()+minutes*6e4);d.setSeconds(0,0)}
  if(await B.updPend(p,{due:dueStr(d),notified:false})){clearAlert(p);toast(`↷ #${p.n} · <b>${esc(p.id)}</b> → ${esc(whenTxt(d))}`)}
}
function pendEdit(p){
  if(!p||!noRO())return;
  modal({title:`Editar contacto #${p.n}`,body:`<div class="agform">${agFields(p)}</div>${(h=>h?`<p class="p-sub ag-hint">${esc(h)}</p>`:'')(cobroHint((crmStatusOf(p.id)||{}).country))}<div class="ebox" id="pErr"></div>`,wide:1,
    actions:[{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>{
      const R=readAg(api.box);if(R.err){api.q('#pErr').textContent=R.err;return false}
      const ch={id:R.id,kw:R.kw};if(R.due!==p.due){ch.due=R.due;ch.notified=false}
      if(!await B.updPend(p,ch))return false;syncAgKw(R.id,R.kw);clearAlert(p);toast(`✔ #${p.n} actualizado`);
    }}],onOpen:api=>bindAgFields(api.box)});
}
async function pendDel(p){
  if(!p||!noRO())return;
  if(!await confirmar('Borrar contacto',`¿Borrar #${p.n} · <b>${esc(p.id)}</b> · ${esc(p.kw)}?`,'borrar',true))return;
  if(await B.delPend(p)){clearAlert(p);toast(`✔ #${p.n} borrado.`)}
}

/* ---------- turno ---------- */
const alerted={};
function markTime(hv,min){
  let ms=Date.now();
  if(hv){const [H,M]=hv.split(':').map(Number);const d=new Date();d.setHours(H,M,0,0);ms=d.getTime();if(ms>Date.now()+6e4)return {err:'Esa hora todavía no llegó.'}}
  if(min&&ms<min-6e4)return {err:`Esa hora es anterior a tu última marca (${hhmm(min)}).`};
  return {ms};
}
async function marcar(kind,hv=''){
  if(!ready||!noRO())return;primeAudio();
  const t=openTurno();let r,nt,msg;
  if(kind==='entrada'){
    if(t)return toast(`Ya marcaste entrada a las ${hhmm(t.in)}.`,'warn');
    const h=turnos[todayS()];
    if(h&&h.out){
      if(!await confirmar('Reabrir turno',`Ya cerraste el turno de hoy (${hhmm(h.in)}–${hhmm(h.out)}). ¿Reabrirlo?`,'reabrir'))return;
      if(await B.saveTurno({...h,out:null}))toast(`▶ Turno reabierto (entrada ${hhmm(h.in)}).`);turnoBar(true);return;
    }
    r=markTime(hv);if(r.err)return toast(r.err,'err');
    nt={date:todayS(),in:r.ms,out:null,breaks:[]};msg=`▶ Entrada <b>${hhmm(r.ms)}</b> · salida ${hhmm(salidaDe(nt))}`;
  }else if(kind==='d10'||kind==='d30'||kind==='bano'){
    const k=kind==='d10'?10:kind==='d30'?30:0;
    if(!t)return toast('Sin entrada marcada.','warn');
    const b=breakAbierto(t);if(b)return toast(`Ya estás en el ${brTxt(b)} (desde ${hhmm(b.s)}).`,'warn');
    r=markTime(hv,lastMark(t));if(r.err)return toast(r.err,'err');
    nt={...t,breaks:[...t.breaks,{k,s:r.ms,e:null}]};
    if(k&&hv&&r.ms+k*6e4<=Date.now())alerted[t.date+':'+r.ms]=Date.now(); // marca hacia atrás: sin alarma inmediata
    const ya=t.breaks.filter(x=>(x.k||0)===k).length;
    msg=k?`☕ Descanso de ${k}' desde <b>${hhmm(r.ms)}</b> · hasta ${hhmm(r.ms+k*6e4)}${ya?` · ${sp('warn',(ya+1)+'º de '+k+"' hoy")}`:''}`:`Baño desde <b>${hhmm(r.ms)}</b>${ya?` · ${ya+1}º de hoy`:''}. Cuando vuelvas, tocá <b>Volví</b>.`;
  }else if(kind==='vuelta'){
    const b=breakAbierto(t);if(!b)return toast(t?'No estás en un descanso.':'No hay un turno abierto.','warn');
    r=markTime(hv,b.s);if(r.err)return toast(r.err,'err');
    nt={...t,breaks:t.breaks.map(x=>x===b?{...x,e:r.ms}:x)};
    const d=r.ms-b.s,ex=isBano(b)?0:d-b.k*6e4;msg=`↩ Volviste <b>${hhmm(r.ms)}</b> · ${brTxt(b)}: ${mins(d)} min${ex>=6e4?' '+sp('warn','(+'+mins(ex)+' min)'):''}`;
    const a=$('#toasts [data-key="brk"]');if(a)a.remove();
  }else if(kind==='salida'){
    if(!t){const h=turnos[todayS()];return toast(h&&h.out?`Ya marcaste salida a las ${hhmm(h.out)}.`:'Sin entrada marcada.','warn')}
    r=markTime(hv,lastMark(t));if(r.err)return toast(r.err,'err');
    nt={...t,out:r.ms,breaks:t.breaks.map(x=>x.e?x:{...x,e:r.ms})};
    const m=metr(nt);
    msg=`■ Salida <b>${hhmm(r.ms)}</b> · ${dur(m.total)}${Math.abs(m.extra)<6e4?'':m.extra>0?' · '+sp('warn','+'+dur(m.extra)+' extra'):' · '+dur(-m.extra)+' menos'} · ${plural(m.ftd,'FTD')}${m.fph!=null?' · '+nf(m.fph,2)+'/h':''}`;
    const a=$('#toasts [data-key="brk"]');if(a)a.remove();
  }
  if(!await B.saveTurno(nt))return;
  const hi=$('#itHora');if(hi)hi.value='';
  turnoBar(true);toast(msg);
  if(kind==='salida')cierreModal(); // el cierre del día: tu resumen
}
async function deshacer(){
  if(!noRO())return;
  const t=openTurno()||turnos[todayS()];
  if(!t)return toast('Nada para deshacer.','warn');
  let nt={...t,breaks:t.breaks.map(b=>({...b}))},txt;
  const lb=nt.breaks[nt.breaks.length-1];
  if(nt.out){txt=`salida ${hhmm(nt.out)}`;for(const x of nt.breaks)if(x.e===nt.out)x.e=null;nt.out=null}
  else if(lb&&lb.e){txt=`vuelta del ${brTxt(lb)} (${hhmm(lb.e)})`;lb.e=null}
  else if(lb){txt=`${brTxt(lb)} (${hhmm(lb.s)})`;nt.breaks.pop()}
  else{
    if(!await confirmar('Borrar jornada',`¿Borrar la entrada de las ${hhmm(t.in)} (el turno entero)?`,'borrar',true))return;
    if(await B.delTurno(t.date))toast('✔ Turno borrado.');turnoBar(true);return;
  }
  if(await B.saveTurno(nt))toast(`↶ Deshecho: ${esc(txt)}`);
  turnoBar(true);
}
function editTurno(date){
  if(!noRO())return;
  const isNew=!date,t=date?turnos[date]:null,d0=date||todayS();
  const hm=ms=>ms?hhmm(ms):'';
  const brow=b=>`<div class="brow"><select aria-label="Tipo de descanso"><option value="10"${b&&b.k===10?' selected':''}>10'</option><option value="30"${b&&b.k===30?' selected':''}>30'</option><option value="0"${b&&!b.k?' selected':''}>Baño</option></select><input type="time" class="bs" value="${b?hm(b.s):''}" aria-label="Inicio"><input type="time" class="be" value="${b?hm(b.e):''}" aria-label="Fin"><button type="button" class="ib del" data-rm aria-label="Quitar">Quitar</button></div>`;
  const body=`<div class="fgrid">
    ${isNew?`<label class="fld full"><span>Fecha</span><input type="date" name="tdate" max="${todayS()}" value="${d0}"></label>`:''}
    <label class="fld"><span>Entrada</span><input type="time" name="tin" value="${t?hm(t.in):''}"></label>
    <label class="fld"><span>Salida</span><input type="time" name="tout" value="${t?hm(t.out):''}"></label></div>
    <div class="fld" style="margin-top:14px"><span>Descansos: tipo, inicio y fin</span></div>
    <div id="tbRows" style="margin-top:6px">${(t?t.breaks:[]).map(brow).join('')}</div>
    <button type="button" class="btn sm" id="tbAdd">Agregar descanso</button><div class="ebox" id="tErr"></div>`;
  const save=async api=>{
    const err=m=>{api.q('#tErr').textContent=m;return false};
    const date=isNew?api.q('[name=tdate]').value:date0;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>todayS())return err('Fecha inválida.');
    if(isNew&&turnos[date])return err(`Ya hay una jornada el ${dm(date)}; editala desde la tabla.`);
    const vin=api.q('[name=tin]').value,vout=api.q('[name=tout]').value;
    if(!vin)return err('Falta la entrada.');
    const inMs=msAt(date,vin);if(inMs>Date.now()+6e4)return err('La entrada todavía no llegó.');
    let outMs=null;
    if(vout){outMs=msAt(date,vout);if(outMs<=inMs)outMs+=864e5;if(outMs>Date.now()+6e4)return err('La salida todavía no llegó.')}
    else if(date!==todayS()&&!(t&&!t.out&&openTurno()===t))return err('Falta la salida.');
    const fix=ms=>ms<inMs?ms+864e5:ms;
    const breaks=[];let open=0;
    for(const row of $$('.brow',api.box)){
      const k=+row.querySelector('select').value,s=row.querySelector('.bs').value,e=row.querySelector('.be').value;
      if(!s&&!e)continue;if(!s)return err('A un descanso le falta el inicio.');
      const sMs=fix(msAt(date,s));let eMs=e?fix(msAt(date,e)):null;
      if(eMs!=null&&eMs<sMs)return err(`El descanso de las ${s} termina antes de empezar.`);
      if(outMs&&sMs>outMs)return err(`El descanso de las ${s} es posterior a la salida.`);
      if(eMs==null){if(outMs)eMs=outMs;else open++}
      if(outMs&&eMs>outMs)return err(`El descanso de las ${s} termina después de la salida.`);
      breaks.push({k,s:sMs,e:eMs});
    }
    if(open>1)return err('Solo puede haber un descanso abierto.');
    breaks.sort((a,b)=>a.s-b.s);
    if(!await B.saveTurno({date,in:inMs,out:outMs,breaks}))return false;
    turnoBar(true);toast(`✔ Jornada del ${dm(date)} guardada.`);
  };
  const date0=date;
  const acts=[{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:save}];
  if(t)acts.unshift({l:'Borrar jornada',cls:'danger l',fn:async()=>{if(!await confirmar('Borrar jornada',`¿Borrar la jornada del ${dm(date)}?`,'borrar',true))return false;if(await B.delTurno(date)){toast(`✔ Jornada del ${dm(date)} borrada.`);turnoBar(true)}}});
  modal({title:isNew?'Cargar jornada':`Jornada · ${DIAL[parseYMD(date).getDay()]} ${dm(date)}`,body,actions:acts,
    onOpen(api){
      api.q('#tbAdd').onclick=()=>{api.q('#tbRows').insertAdjacentHTML('beforeend',brow(null));const r=$$('.brow',api.box).pop();r.querySelector('.bs').focus()};
      api.box.addEventListener('click',e=>{const x=e.target.closest('[data-rm]');if(x)x.closest('.brow').remove()});
    }});
}

/* ---------- duplicados (por marca: el mismo número de transacción puede existir en las dos) ---------- */
const dupKeys=()=>({tx:new Set(team.filter(f=>f.tx).map(f=>norm(f.brand||'')+'|'+f.tx)),id:new Set(team.map(f=>norm(f.id)+'|'+norm(f.brand||'')))}); // toda la mesa
const isDup=(x,K)=>!!((x.tx&&K.tx.has(norm(x.brand||'')+'|'+x.tx))||K.id.has(norm(x.id)+'|'+norm(x.brand||'')));

/* ---------- ventas que llegan desde el CRM (botón de la extensión) ---------- */
function cleanExtRow(r){
  if(!r||typeof r!=='object')return null;
  const s=(v,n=120)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n);
  const ag=s(r.agent,80),u=s(r.uid,40);
  const date=s(r.date,10),reg=s(r.reg,16),amount=+r.amount;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>todayS()||!s(r.id)||!isFinite(amount))return null;
  const o={date,time:/^\d{2}:\d{2}$/.test(s(r.time,5))?s(r.time,5):'',id:s(r.id,40),name:s(r.name),country:s(r.country,60),aff:s(r.aff,60),camp:s(r.camp),amount:Math.round(amount*100)/100,brand:s(r.brand,40)||DEF_BRAND};
  const tx=s(r.tx,60);if(tx)o.tx=tx;
  o.reg=/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(reg)&&reg.slice(0,10)<=date?reg:date;
  if(ag)o.agent=ag;if(u)o.uid=u;if(r.rep)o.rep=1;const dk=s(r.desk,80);if(dk)o.desk=dk;
  return o;
}
async function importFromExt(rows){
  if(!ready)return {err:'el panel todavía está cargando'};
  if(readOnly)return {err:'el panel está en solo lectura'};
  if(!Array.isArray(rows))return {err:'datos inválidos'};
  const K=dupKeys(),seen=new Set(),nuevas=[];let dup=0,bad=0;
  for(const r of rows.slice(0,500)){
    const o=cleanExtRow(r);if(!o){bad++;continue}
    const k=norm(o.id)+'|'+norm(o.brand);
    if(isDup(o,K)||seen.has(k)){dup++;continue}
    seen.add(k);nuevas.push(o);
  }
  const mesOut=()=>{const s=calc(ymNow());return {n:s.n,usd:s.usd,next:s.next}};
  if(!nuevas.length)return {added:0,dup,bad,mes:mesOut()};
  if(isLeader()&&nuevas.some(x=>(x.uid&&x.uid!==me)||x.agent||x.rep)){ // team leader: cada venta a su vendedor
    const act=u=>u&&members.some(m=>m.id===u&&m.active)?u:null; // solo la gente activa de la mesa: un desvinculado o alguien que se fue a otra mesa (Melany) va al piso
    for(const x of nuevas){x.uid=x.uid&&act(x.uid)?x.uid:x.agent?act(agentUid(x.agent)):x.rep?null:me;delete x.rep}
    // un Sales Rep con nombre que no es de la mesa es de otra mesa (el dueño, 30/11/2026): su venta va al piso, no a la mesa (antes se creaba como desvinculado y contaba)
    const piso=nuevas.filter(x=>!x.uid&&repName(x.agent)),mias=nuevas.filter(x=>x.uid||!repName(x.agent));
    let floorN=0;
    if(piso.length){
      const rows=piso.map(x=>({date:x.date,time:x.time,id:x.id,country:x.country,aff:x.aff,camp:x.camp,amount:x.amount,tx:x.tx,reg:x.reg,brand:x.brand,rep:repName(x.agent),desk:x.desk||''}));
      const fr=await B.rpc('floor_add',{rows});floorN=fr&&fr.added||0;
      if(floorN){const fx=await floorFetch();if(fx)floorApply(fx);hotNotify();refresh()}
    }
    const r=mias.length?await addForSellers(mias,'desde el CRM'):{added:0,unmatched:0};
    if(r.err)return r;
    return {added:r.added,dup,bad,unmatched:r.unmatched,piso:piso.length,ids:mias.filter(x=>x.uid).map(f=>f.id),mes:mesOut()};
  }
  let ajenas=0;
  if(nuevas.some(x=>x.agent)){const mias=nuevas.filter(x=>!x.agent||agentUid(x.agent)===me);ajenas=nuevas.length-mias.length;nuevas.length=0;nuevas.push(...mias)} // un agente: solo las suyas
  if(!nuevas.length)return {added:0,dup,bad,ajenas,mes:mesOut()};
  for(const x of nuevas){delete x.agent;delete x.uid}
  const months=[...new Set(nuevas.map(x=>x.date.slice(0,7)))],before=Object.fromEntries(months.map(m=>[m,calc(m).tier]));
  let n=nextN()-1;const list=nuevas.sort(byDate).map(f=>({...f,n:++n}));
  if(!await B.addMany(list))return {err:'no se pudo guardar en la base'};
  const l=list[list.length-1];last={brand:l.brand,country:l.country,aff:l.aff,camp:l.camp};local.set('last',last);
  toast(`⇪ ${list.length===1?'1 venta nueva':list.length+' ventas nuevas'} desde el CRM: ${list.map(f=>`<b>${esc(f.id)}</b>`).join(', ')}${dup?` · ${dup} ya estaba${dup>1?'n':''}`:''}`);
  for(const m of months){const s=calc(m);if(s.tier>before[m]){toast(`🎉 ¡${s.n} FTDs! Bono de ${s.bono} USD desbloqueado.`,'win',{ms:9000});beep(2)}}
  return {added:list.length,dup,bad,ajenas,ids:list.map(f=>f.id),mes:mesOut()};
}

/* ---------- CSV ---------- */
async function exportar(){
  const name=`ftds_${todayS()}.csv`,data=csvText();auditNote('exportó ventas',{filas:ftds.length});
  if(dl){
    try{await dl.save({filename:name,data});toast(`✔ ${name} · ${plural(ftds.length,'FTD')}`);return}
    catch(e){const code=e&&e.code;if(code==='declined')return toast('Descarga cancelada.','warn');if(code==='rate_limited')return toast('Ya hay una descarga esperando que la confirmes.','warn')}
  }
  if(!window.claude){
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
    a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    toast(`✔ Descargado ${name}`);return;
  }
  let copied=false;try{await navigator.clipboard.writeText(csvText(false));copied=true}catch(e){}
  modal({title:'CSV',body:`<p class="mp ${copied?'ok':'warn'}">${copied?'No se pudo descargar; quedó copiado al portapapeles.':'No se pudo descargar.'}</p><textarea class="csv" readonly>${esc(csvText(false))}</textarea>`,actions:[{l:'Cerrar',cls:'pri'}],wide:1});
}
function importar(){
  if(!ready||!noRO())return;
  const fi=$('#file');fi.value='';
  fi.onchange=async()=>{
    const file=fi.files[0];if(!file)return;
    let rows;try{rows=parseCSV(await file.text())}catch(e){return toast('No pude leer el archivo: '+esc(e.message),'err')}
    if(rows.length<2)return toast('El archivo está vacío.','err');
    const R=csvToRows(rows);
    if(!R)return toast(`No reconozco las columnas de ${esc(file.name)}.`,'err');
    if(!R.ok.length)return toast(`Sin FTDs válidos en ${esc(file.name)}.`,'err');
    let brand='';
    if(R.ok.some(x=>!x.brand)){
      brand=await new Promise(res=>{let v=null;
        modal({title:`Marca · ${esc(file.name)}`,body:`<label class="fld"><span>${plural(R.ok.length,'venta')} sin marca</span><input id="imB" list="dlB2" value="${esc(last.brand||DEF_BRAND)}"></label>${dlist('dlB2',[...new Set([DEF_BRAND,'Trade24Seven',...uniq(x=>x.brand)])])}`,
          actions:[{l:'Cancelar'},{l:'Seguir',cls:'pri',fn:api=>{v=api.q('#imB').value.trim()||DEF_BRAND}}],onClose:()=>res(v)});
      });
      if(brand==null)return;
    }
    for(const x of R.ok)if(!x.brand)x.brand=brand;
    const K=dupKeys();
    const nuevas=R.ok.filter(x=>!isDup(x,K));
    const rep=R.ok.length-nuevas.length;
    if(!nuevas.length)return toast(`${esc(file.name)}: las ${R.ok.length} ventas ya estaban cargadas.`,'warn');
    const lat=nuevas.filter(isLate).length;
    if(isLeader()){ // el team leader elige de quién son (o según la columna de agente del archivo)
      const hasAg=nuevas.some(x=>x.agent);
      const who=await new Promise(res=>{let v=null;
        modal({title:`¿De quién son? · ${esc(file.name)}`,body:`<p class="mp"><b>${plural(nuevas.length,'venta nueva','ventas nuevas')}</b>${lat?` (${lat} late)`:''}${rep?`, ${rep} ya estaba${rep>1?'n':''}`:''}${R.bad?`, ${sp('warn',plural(R.bad,'fila')+' con errores')}`:''}</p>
          <label class="fld"><span>Vendedor</span><select id="imW">${hasAg?'<option value="col">Según la columna de agente del archivo</option>':''}${sellerOpts(me)}</select></label>`,
          actions:[{l:'Cancelar'},{l:'Agregar',cls:'pri',fn:api=>{v=api.q('#imW').value}}],onClose:()=>res(v)});
      });
      if(who==null)return;
      for(const x of nuevas)x.uid=who==='col'?(agentUid(x.agent)||null):who;
      return addForSellers(nuevas,`de ${file.name}`);
    }
    if(!await confirmar(`Importar ${esc(file.name)}`,`<b>${plural(nuevas.length,'venta nueva','ventas nuevas')}</b>${lat?` (${lat} late)`:''}${rep?` · ${rep} ya estaba${rep>1?'n':''}`:''}${R.bad?` · ${sp('warn',plural(R.bad,'fila')+' con errores')}`:''}`,'Agregar'))return;
    let n=nextN()-1;
    const list=nuevas.sort(byDate).map(f=>{const o={...f,n:++n};delete o.agent;delete o.uid;return o});
    const T=toast('Guardando…','ok',{sticky:1});
    const ok=await B.addMany(list,(i,t)=>T.set(`Guardando… ${i}/${t}`));
    T.close();if(ok)toast(`${list.length===1?'Agregada 1 venta':'Agregadas '+list.length+' ventas'}.`);
  };
  fi.click();
}


/* ---------- puente con la extensión de Chrome (avisos de agenda) ---------- */
let extSig='',extOk=0,extN=0,extBeat=0,extVer='',extWarned=0;
const extOn=()=>extOk&&Date.now()-extOk<3*6e4;
const vcmp=(a,b)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<3;i++){const d=(x[i]||0)-(y[i]||0);if(d)return d}return 0};
const extOld=()=>extOn()&&/^\d/.test(EXT_VER)&&vcmp(extVer||'0',EXT_VER)<0; // la extensión instalada es más vieja que la que se baja
function postTop(msg){try{window.postMessage(msg,location.origin);return true}catch(e){return false}} // la extensión escucha en esta misma ventana
function syncExt(){
  if(!ready)return;
  const items=pend.filter(p=>!p.done&&!soldOf(p.id)).map(p=>({k:p._id,n:p.n,id:p.id,kw:p.kw,due:parseDue(p.due).getTime()})).sort((a,b)=>a.due-b.due);
  // ventas que ya están en la mesa: el botón del CRM ofrece solo las nuevas
  const known={ids:team.map(f=>norm(f.brand||'')+'|'+norm(f.id)),txs:team.filter(f=>f.tx).map(f=>norm(f.brand||'')+'|'+f.tx)};
  const snips=activeSnips().map(s=>({s:s.shortcut,t:s.title||'',b:s.body}));
  const leadIds=leads.map(l=>norm(l.id)); // clientes new que ya están en la mesa
  const sig=JSON.stringify(items)+'#'+known.ids.length+'#'+known.ids.join(',').length+'#'+known.txs.length+'#'+JSON.stringify(snips)+'#'+leadIds.length+'#'+profile.role+'#'+callOrder().join()+'#'+(teamInfo?teamInfo.hours_from+'-'+teamInfo.hours_to:'')+'#'+(w=>w?Math.floor(w.first/6e4)+'-'+Math.floor(w.last/6e4):'')(callWin())+'#'+members.map(m=>m.id+(m.crm_name||'')+m.active).join(),beat=extOk&&Date.now()-extBeat>6e4;
  if(sig===extSig&&!beat)return;
  extSig=sig;extBeat=Date.now();
  const desk={role:profile.role,me,members:members.filter(m=>m.active||m.former).map(m=>({id:m.id,name:m.name,crm:m.crm_name||'',act:!!m.active})),order:callOrder(),...(teamInfo&&teamInfo.hours_to?{hours:{from:+teamInfo.hours_from,to:+teamInfo.hours_to}}:{}),calls:callWin()}; // calls: primera y última llamada de hoy de la mesa (la extensión se prende y se apaga con eso) // para el botón del CRM del team leader; order: el orden de las líneas (los bordes en la ficha)
  postTop({type:'ftd-agenda',v:1,items,known,snips,leadIds,desk,user:profile&&profile.name,sent:Date.now()});
}
window.addEventListener('message',e=>{
  const d=e.data;
  if(d&&d.type==='ftd-agenda-test-ack'&&d.v===1){
    if(d.ok)toast('La extensión mostró el aviso con tarjeta y sonido.','ok',{ms:6000});
    else toast('La extensión no pudo avisar'+(d.err?': '+esc(d.err):'.'),'err');
    return;
  }
  if(e.source!==window||e.origin!==location.origin)return; // solo la extensión, desde esta misma pestaña
  if(d&&d.type==='ftd-agenda-import'&&d.v===1){ // ventas mandadas desde el botón del CRM
    const src=e.source;
    importFromExt(d.rows).catch(err=>({err:String(err&&err.message||err)})).then(res=>{try{src.postMessage({type:'ftd-agenda-import-ack',v:1,reqId:d.reqId,...res},'*')}catch(x){}});
    return;
  }
  if(d&&d.type==='ftd-agenda-leads'&&d.v===1&&Array.isArray(d.rows)){ // clientes "new" que vio la extensión en el CRM
    const src=e.source;
    addLeadsFromExt(d.rows).then(res=>{try{src.postMessage({type:'ftd-agenda-leads-ack',v:1,reqId:d.reqId,...res},'*')}catch(x){}});
    return;
  }
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&(d.cmd==='reply'||d.cmd==='quiet')){socialCmd(d);return} // desde la tarjeta social de la extensión
  if(d&&d.type==='ftd-agenda-seen'&&d.v===1&&Array.isArray(d.rows)){ // todos los clientes que vio la extensión en el CRM
    const src=e.source;
    crmSeenFromExt(d.rows).then(res=>{try{src.postMessage({type:'ftd-agenda-seen-ack',v:1,reqId:d.reqId,...res},'*')}catch(x){}});
    return;
  }
  if(d&&d.type==='ftd-agenda-station'&&d.v===1&&Array.isArray(d.views)){stationFromExt(d.views);return}
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&d.cmd==='nuevo'){const k=String(d.k||'').slice(0,60);newMark(k);fichaNew(k);return} // entró un new: la ficha se abre cuando entres
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&d.cmd==='actual'){const k=String(d.k||'').slice(0,60),r=String(d.r||'').slice(0,120),i=d.i&&typeof d.i==='object'?{aff:String(d.i.aff||'').slice(0,80),camp:String(d.i.camp||'').slice(0,80),country:String(d.i.country||'').slice(0,80)}:null;if(i){for(const x of ['st','kyc','dep'])if(d.i[x])i[x]=String(d.i[x]).slice(0,60);if(Array.isArray(d.i.cm)&&d.i.cm.length)i.cm=d.i.cm.slice(-80)}if(!k)return;touch();if(ready)setCurrent(k,r,'crm',i);else{curCl={id:k,name:r,src:'crm',at:Date.now(),info:i};local.set('curCl',curCl)}return} // el cliente abierto en el CRM (si Vitalis todavía está arrancando, queda para cuando entre)
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&(d.cmd==='turno'||d.cmd==='ir'||d.cmd==='campset'||d.cmd==='agendar'||d.cmd==='kb')){dockCmd(d);return} // desde la mini ficha del CRM
  if(d&&d.type==='ftd-agenda-tr'&&d.v===1){const src=e.source;dockTr(d.txt).catch(()=>({why:'no'})).then(r=>{try{src.postMessage({type:'ftd-agenda-tr-ack',v:1,reqId:d.reqId,...r},'*')}catch(x){}});return} // traducir el comentario de la mini ficha
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&d.cmd==='banking'){if(ready)go('banking');return} // desde la tarjeta de una falla de pago
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&d.cmd==='chat'){if(ready)go('chat',{chat:String(d.k||'').split(':')[0]});return} // un aviso trae chat:aId
  if(d&&d.type==='ftd-agenda-tick'&&d.v===1){sessionFresh();extIdle(d.idle);if(!quieto())newPoll();dockSync(true);if(Date.now()-extBeat>6e4){extSig='';syncExt()}if(!quieto()&&needCatch())catchUp();return} // la extensión despierta a la pestaña: le confirmo que sigo (así sé que está) y me pongo al día solo si hace falta
  if(d&&d.type==='ftd-agenda-cmd'&&d.v===1&&d.cmd==='done'){ // "✔ hecho" tocado en el aviso de Chrome
    const p=pend.find(x=>x._id===d.k);
    if(p&&!p.done&&!readOnly)B.updPend(p,{done:true,doneAt:new Date().toISOString()}).then(ok=>{if(ok){clearAlert(p);toast(`✔ #${p.n} · <b>${esc(p.id)}</b> · ${esc(p.kw)} → hecho (desde el aviso)`)}});
    return;
  }
  if(!d||d.type!=='ftd-agenda-ack'||d.v!==1)return;
  const was=extOn();extOk=Date.now();extN=+d.scheduled||0;extVer=String(d.ver||'').slice(0,12);
  if(extOld()&&!extWarned){extWarned=1;toast(`Tu extensión de Chrome es vieja${extVer?' ('+esc(extVer)+')':''}: bajá la ${esc(EXT_VER)} en Ajustes, cargala de nuevo y recargá el CRM.`,'warn')}
  if(!was){status();dockSoon();if(cur==='config'||cur==='agenda')V[cur].render({})}
});

async function addLeadsFromExt(rows){
  if(!ready||readOnly)return {err:'Vitalis todavía está cargando'};
  const s=v=>String(v??'').replace(/\s+/g,' ').trim(),te=todayS(),have=new Set(leads.map(l=>norm(l.id))),seen=new Set(),list=[];
  for(const r of rows.slice(0,300)){
    const id=s(r.id).slice(0,60),name=s(r.name).slice(0,120);if(!id&&!name)continue;
    const key=id||('n:'+norm(name)),k=norm(key);
    if(have.has(k)||seen.has(k)){seen.add(k);continue}
    seen.add(k);list.push({id:key,name,country:s(r.country).slice(0,60),date:/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date<=te?r.date:te});
  }
  const keys=[...seen];
  if(!list.length)return {added:0,keys};
  const n=await B.addLeads(list,'crm');if(n===false)return {err:'no se pudo guardar'};
  if(n)toast(`${n===1?'Nuevo lead':n+' leads nuevos'} en el registro: ${list.slice(0,4).map(l=>`<b>${esc(l.id.startsWith('n:')?l.name:l.id)}</b>`).join(', ')}${list.length>4?'…':''}`,'imp',{key:'leads'});
  return {added:n,keys};
}
// al agendar, si pusiste una palabra clave distinta a la del cliente, se guarda como palabra clave del cliente (vacía no la borra)
async function syncAgKw(id,kw){kw=(kw||'').trim();if(kw&&kw!==clientKw(id)){try{await setClientKw(id,clientBrand(id),kw)}catch(e){}}}
function agendarModal(id,kw){
  if(!noRO())return;
  const p={id,kw:kw!=null?kw:clientKw(id),due:agDefault()}; // arranca con la palabra clave del cliente
  const h=cobroHint((crmStatusOf(id)||{}).country);
  modal({title:`Agendar a ${esc(id)}`,body:`<div class="agform">${agFields(p,{fixed:true})}</div>${h?`<p class="p-sub ag-hint">${esc(h)}</p>`:''}<div class="ebox" id="pErr"></div>`,
    actions:[{l:'Cancelar'},{l:'Agendar',cls:'pri',fn:async api=>{
      const R=readAg(api.box);if(R.err){api.q('#pErr').textContent=R.err;return false}
      if(parseDue(R.due)<new Date(Date.now()-6e4)){api.q('#pErr').textContent='Esa fecha y hora ya pasó.';return false}
      const n=pend.reduce((a,x)=>Math.max(a,x.n||0),0)+1;
      if(!await B.addPend({n,id:R.id,kw:R.kw,due:R.due,notified:false,done:false}))return false;
      syncAgKw(R.id,R.kw);
      toast(`Agendado <b>${esc(R.id)}</b> para ${esc(whenTxt(parseDue(R.due)))}.`);check();
    }}],onOpen:api=>bindAgFields(api.box)});
}
function clienteModal(){
  if(!noRO())return;
  modal({title:'Registrar lead new',body:`<div class="fgrid"><label class="fld"><span>ID <i>*</i></span><input id="ncI" autofocus></label><label class="fld"><span>Día</span><input type="date" id="ncD" max="${todayS()}" value="${todayS()}"></label>
    <label class="fld"><span>País</span><input id="ncP"></label></div><div class="ebox" id="ncE"></div>`,
    actions:[{l:'Cancelar'},{l:'Registrar',cls:'pri',fn:async api=>{
      const id=api.q('#ncI').value.trim(),d=api.q('#ncD').value||todayS();if(!id){api.q('#ncE').textContent='Falta el ID.';return false}
      const ya=leads.find(l=>norm(l.id)===norm(id));if(ya){api.q('#ncE').textContent=`Ya está registrado (${ya.uid===me?'lo anotaste vos':'lo anotó '+memberName(ya.uid)} el ${dm(ya.date)}).`;return false}
      const n=await B.addLeads([{id,name:'',country:api.q('#ncP').value.trim(),date:d}],'manual');
      if(n===false)return false;if(!n){api.q('#ncE').textContent='Ya estaba registrado en la mesa.';return false}
      toast(`Lead <b>${esc(id)}</b> registrado.`);
    }}]});
}

/* ---------- avisos ---------- */
function fire(p){
  const d=parseDue(p.due),late=Date.now()-d>5*6e4;
  toast(`⏰ Contactar a <b>${esc(p.id)}</b>: ${esc(p.kw)}<br><span style="font-weight:500">${esc(whenTxt(d))}${late?', atrasado':''}</span>`,'alert',
    {sticky:1,key:'p'+p._id,actions:[{l:'Hecho',fn:()=>pendHecho(p)},{l:'+15 min',fn:()=>posponer(p,15)},{l:'+1 h',fn:()=>posponer(p,60)}]});
  flash();
  if(extOn())return; // la extensión de Chrome ya avisa con sonido en la pestaña que estés
  beep(3);
  sysNotify(`📞 Contactar ${p.id}`,`${p.kw} · ${whenTxt(d)}${late?' (atrasado)':''}`,'ftdc-'+p._id);
}
// una agenda vencida sin "Ya lo llamé" vuelve a avisar cada 15 min (AG_RE) durante hora y media (AG_RE_MAX), con la ficha a un toque (pedido del dueño)
const AG_RE=15*6e4,AG_RE_MAX=90*6e4,agRe={};
function refire(p,late){
  toast(`⏰ Sigue sin cerrar: <b>${esc(p.id)}</b>${p.kw?`: ${esc(p.kw)}`:''}<br><span style="font-weight:500">Agenda de las ${esc(p.due.slice(11,16))}, hace ${mins(late)} min. ¿Lo llamaste?</span>`,'alert',
    {sticky:1,key:'p'+p._id,actions:[{l:'Ya lo llamé',fn:()=>pendHecho(p)},{l:'+15 min',fn:()=>posponer(p,15)},{l:'+1 h',fn:()=>posponer(p,60)}]});
  flash();if(extOn())return;beep(2);
  sysNotify(`📞 Sigue sin cerrar: ${p.id}`,`${p.kw||''} · agenda de las ${p.due.slice(11,16)}, hace ${mins(late)} min`,'ftdc-'+p._id);
}
function check(){
  if(!ready)return;
  const now=new Date();
  for(const p of pend){
    if(p.done)continue;
    const d=parseDue(p.due);if(d>now)continue;
    if(!p.notified){if(!soldOf(p.id))fire(p);if(!readOnly)B.updPend(p,{notified:true});else p.notified=true;continue}
    const late=now-d;if(late<AG_RE||late>AG_RE_MAX||soldOf(p.id))continue;
    const k=p._id,last=agRe[k]||+d;if(now-last>=AG_RE){agRe[k]=+now;refire(p,late)}
  }
  status();syncExt();
}
function tick(){
  if(!ready)return;
  const now=new Date();$('#sClock').textContent=`${z(now.getHours())}:${z(now.getMinutes())}`;
  turnoBar();if(cur==='home')V.home.turno();
  const t=openTurno(),b=breakAbierto(t);if(!b||isBano(b))return; // el baño no tiene alarma
  const end=b.s+b.k*6e4,ms=Date.now();if(ms<end)return;
  const key=t.date+':'+b.s;
  if(alerted[key]&&ms-alerted[key]<5*6e4)return;
  const first=!alerted[key];alerted[key]=ms;
  toast(first?`⏰ Terminó el descanso de ${b.k}' (${hhmm(b.s)})`:`⏰ Descanso de ${b.k}': +${mins(ms-end)} min`,'alert',{sticky:1,key:'brk',actions:[{l:'Volví',fn:()=>marcar('vuelta')}]});
  beep(3);flash();sysNotify(`☕ Terminó el descanso de ${b.k}'`,hhmm(b.s),'ftdc-break');
}

/* ---------- ayuda ---------- */
function ayuda(){
  const fon=nf((FONASA_TASA[cfg.fonasa]||.045)*100,1).replace(',0','');
  modal({title:'Cómo funciona Vitalis',wide:1,actions:[{l:'Listo',cls:'pri'}],body:`<div class="help">
  <h4>Entrar</h4><dl>
    <dt>Nombre y PIN</dt><dd>Elegís tu nombre. La primera vez el PIN es 0000 y creás el tuyo. Si te lo olvidás, el administrador lo vuelve a 0000.</dd>
    <dt>Bloqueo</dt><dd>5 errores seguidos bloquean 15 minutos; si se repite, cada bloqueo dura el doble.</dd></dl>
  <h4>Dónde está cada cosa</h4><dl>
    <dt>El buscador</dt><dd>Arriba de todo. Escribí lo que buscás (<b>nequi</b>, <b>sueldo</b>, un nombre, una campaña) y te lleva. También entiende frases: <b>ventas de Sofía</b>, <b>llamadas de mi mesa</b>. Si no lo encuentra, <b>preguntale a Almendra</b>: te lleva al lugar o te contesta.</dd>
    <dt>El menú</dt><dd>La casita al lado del logo vuelve a home. Abajo: <b>yo</b> (todo lo tuyo), <b>Almendra</b> y <b>equipo</b> (la mesa en números).</dd>
    <dt>Equipo</dt><dd>Tres solapas: <b>la mesa</b> (quién vende y cómo viene), <b>qué filtrar</b> (las campañas, el piso y a qué hora) y, para el team leader, <b>gestión</b> (target, descuentos, llamadas y estación). Lo demás se abre desde una fila de abajo.</dd>
    <dt>Yo</dt><dd>Todo lo tuyo en un lugar: <b>resumen</b> (tu ficha, por día, semana o mes), <b>ventas</b>, <b>turnos</b>, <b>la semana</b> y <b>sueldo</b>. El team leader y el administrador eligen arriba de quién mirar.</dd></dl>
  <h4>Inicio</h4><dl>
    <dt>Lo tuyo</dt><dd>Tus FTDs del mes, cuánto falta para el próximo bono y para tu target (si el team leader te puso uno), el líquido, tu turno y tu agenda de hoy.</dd>
    <dt>La mesa</dt><dd>Cuántos FTDs lleva la mesa, cuánto falta para el target, cuántos por día hábil y a qué ritmo vamos. La marca en la barra es dónde hay que cerrar hoy para ir al día.</dd>
    <dt>Ventas de hoy</dt><dd>Todas las de la mesa, en vivo: hora, quién, lead, campaña y monto. <b>Ver en Ventas</b> las abre con los filtros.</dd>
    <dt>Team leader</dt><dd>En "agentes" elige a quién mirar; en "vos" ve la mesa del mes: el target en la pista y quién está en turno. El team leader no cuenta como agente.</dd></dl>
  <h4>Ventas</h4><dl>
    <dt>New y late</dt><dd>New: se registró y depositó el mismo día. Late: el registro es de un día anterior al FTD.</dd>
    <dt>Fechas</dt><dd>En <b>Período</b>: hoy, ayer, la semana, el mes o un mes entero. O días exactos en Desde y Hasta. Con un rango de hasta dos meses, el gráfico va por día.</dd>
    <dt>Filtros</dt><dd>Campaña y afiliador exactos. País sin importar tildes. Tocar un ranking filtra; otro toque lo saca.</dd>
    <dt>Duplicados</dt><dd>Mismo ID y misma marca en la mesa: avisa antes de guardar.</dd>
    <dt>Almendra</dt><dd>En el menú, con brillo. Le preguntás <b>qué campañas filtro del 1 al 12</b> y te muestra cada campaña como un círculo: más arriba, más news depositan; más a la derecha, más news; más grande, más lates. Verde: filtrala ya. Amarillo: deposita otro día (trae lates). Gris: dejala para después. Tocá una para ver por qué, un consejo y el mínimo del anuncio.</dd>
    <dt>Almendra te contesta</dt><dd>En la misma ventana preguntale <b>¿cómo voy contra noviembre?</b> o <b>¿qué país vende más este mes?</b> y te contesta con los números de la mesa. No pongas nombres de leads.</dd>
    <dt>Almendra en el día</dt><dd>Arriba de home, tu resumen: cómo viene la mesa y qué campaña atacar primero, con avisos si una campaña cae. Al cierre escribe el resumen del día en Toda la mesa.</dd>
    <dt>Preguntale a Almendra</dt><dd>Arriba de todo escribís lo que querés ver, por ejemplo <b>mis lates de noviembre</b> o <b>news de Chile esta semana</b>, y Almendra pone los filtros. Abajo dice qué entendió.</dd></dl>
  <h4>News y leads</h4><dl>
    <dt>Solo news y FTDs</dt><dd>Vitalis mira dos cosas del CRM: los <b>news</b> (New y Talking) y los <b>depósitos</b>. Nada de otros status: cuando un lead pasa a otro status en el CRM, Vitalis ya no lo cuenta como new. Un new es new una sola vez.</dd>
    <dt>De quién es cada new</dt><dd>Del Sales Rep que se ve en el CRM. Si lo rotan dentro de la mesa, cambia solo. La conversión es del primero que lo llamó.</dd>
    <dt>Velocidad al new</dt><dd>Del registro a la primera llamada (el primer toque en Omega, Gizat, Voiso o VoiceSpin, o el paso a Talking). Se ve en el Manager, en Equipo y en el cierre del día.</dd></dl>
  <h4>La mesa</h4><dl>
    <dt>El período</dt><dd>En <b>equipo</b> (tecla 7) elegís <b>día</b>, <b>semana</b> o <b>mes</b> y vas para atrás con ‹ › (ayer: día y ‹). Vale para la mesa y para qué filtrar. Cada número se compara con su "antes": el día con los 10 días de trabajo anteriores, la semana con la anterior y el mes con el anterior.</dd>
    <dt>La mesa</dt><dd>Los FTDs contra el target, lo que hay que mirar, los FTDs por día y <b>quién vende</b>. El team leader ve de cada agente su CR (%), cuánto tarda en llegar al new, su RMO y dónde cierra el mes; tocar a uno abre su ficha. Abajo: venta por venta, leads new por día, el embudo, el pronóstico del mes y la curva del agente nuevo.</dd>
    <dt>Qué filtrar</dt><dd>Arriba, las campañas que conviene filtrar <b>ahora</b> y a qué hora deposita cada país. Después, todas las campañas (o por afiliador o país): news, cuántos depositaron, los FTDs de la mesa y los del piso, el mínimo del anuncio y <b>copiar</b> para pegar en el filtro del CRM. Tocá una para ver el anuncio y sus news.</dd>
    <dt>El piso</dt><dd>En <b>equipo → qué filtrar</b>, más abajo: qué vende el resto del piso, a qué hora y en qué se diferencia de la mesa. El piso son los depósitos de vendedores que no están en tu mesa: no cuentan para la mesa.</dd>
    <dt>Lo demás</dt><dd>Al pie de qué filtrar, en filas que se abren: lo más vendido para copiar, días de cobro, afiliadores que maduran tarde y lead quality.</dd></dl>
  <h4>RMO (tu ritmo del día)</h4><dl>
    <dt>Qué es</dt><dd>RMO es la medida del ritmo del día: cuántas llamadas, cuánto tiempo muerto y en qué franja vas. Se ve en el Inicio, en el Manager y en Equipo; "Ver qué pasó" lo abre con el detalle.</dd>
    <dt>Qué se mide</dt><dd>Solo lo que depende de vos: cuando no estás hablando, que marques una llamada tras otra. Hablar no suma ni resta (no depende de vos que atiendan).</dd>
    <dt>La entrada</dt><dd>Se marca sola con tu primera llamada del día, a esa hora. Marcala a mano solo si hoy no vas a llamar. La salida y los descansos sí se marcan.</dd>
    <dt>Hablado</dt><dd>La duración real de cada llamada, la que registra el CRM en el historial de llamadas de la ficha (la extensión la lee cuando tenés la ficha abierta). Vale para news y para leads viejos, haya Talking o no. Si el CRM todavía no la tiene, cuenta como conversación si el lead pasó a Talking antes del siguiente intento; y si le volvés a marcar en la misma charla (una llamada larga), también, hasta que el lead deja el Talking.</dd>
    <dt>Tiempo muerto</dt><dd>Lo del turno que no es hablar, ni descanso marcado, ni marcar (lo que cubre cada línea marcada se calibra con la mesa).</dd>
    <dt>Lo que se pide por día</dt><dd>Una de dos, sin compensar: <b>250 llamadas</b> (lo fija el team leader) o <b>2 h 30 habladas</b>. Con cualquiera de las dos el día está cumplido.</dd>
    <dt>Descontado</dt><dd>Una reunión, una capacitación o el sistema caído: el team leader lo descuenta y ese rato no es tiempo muerto; el mínimo del día baja en proporción. Una apertura (reunión) termina para vos con tu siguiente llamada.</dd>
    <dt>Descansos</dt><dd>Los 30, los 10 y el baño terminan solos con tu siguiente llamada (como tocar <b>Volví</b>), a la hora de esa llamada. Si lo reabrís con Deshacer, queda abierto.</dd>
    <dt>¿Estabas en los 10?</dt><dd>Si pasás 10 min sin usar la compu en turno, Vitalis te pregunta: <b>sí, en los 10</b> o <b>en el baño</b> lo anota como descanso; <b>en una reunión</b> lo descuenta (tu team leader lo ve); <b>no</b> lo deja como está. Si fueron más de 15 min, te pregunta si estabas <b>en la media</b> (o en una reunión).</dd>
    <dt>Franja</dt><dd>Según el tiempo muerto proyectado al día, en tercios de la mesa (las últimas 4 semanas): <b>t1</b> el tercio con menos tiempo muerto · <b>t2</b> el del medio · <b>t3</b> el de más. Hoy: ${esc(qTxt())}.</dd></dl>
  <h4>Tus news</h4><dl>
    <dt>Cuando entra un new</dt><dd>Te avisa con el ID (y, con la extensión, con una tarjeta y sonido). En el CRM, la mini ficha te muestra su campaña, qué ofrecerle para depositar (según Banking) y los comentarios de la mesa.</dd>
    <dt>En New</dt><dd>La pastilla roja de la barra cuenta los tuyos que están en New: llamalos ya. Se va cuando los llamás.</dd>
    <dt>🔥</dt><dd>Aparece arriba cuando una campaña se está vendiendo hoy (2 FTDs o más entre la mesa y el piso). Tocalo: te dice qué campaña conviene filtrar en el CRM y por qué, con el mínimo y qué ve la persona en el anuncio, para traer lates.</dd>
    <dt>La hora de cada país</dt><dd>Vitalis sabe a qué hora deposita cada país (está en equipo → qué filtrar): al Agendar, aparece un botón con la hora que más deposita el país del lead.</dd></dl>
  <h4>Leads</h4><dl>
    <dt>Registro</dt><dd>Con la extensión, los news que ves en el CRM se guardan con su registro, campaña y agente (los otros status no). Una sola pestaña se actualiza sola: la que elegís con <b>Actualizar esta pestaña</b>; esa avisa cuando entra un new.</dd>
    <dt>CR (%) (conversión)</dt><dd>De los registrados en el período, cuántos depositaron el mismo día (new) y cuántos después (late). Late es cuando el FTD cae otro día calendario que el registro.</dd></dl>
  <h4>Docs (legalizar la cuenta)</h4><dl>
    <dt>POI y POR</dt><dd>POI prueba quién es el lead (cédula, pasaporte). POR prueba dónde vive (un recibo de luz, agua o gas, el extracto del banco), de los últimos 3 meses y a su nombre.</dd>
    <dt>Paso a paso</dt><dd>En <b>docs</b> (tecla 8): elegís el país, si revisás identidad o domicilio y el documento que tiene. Te dice si sirve y qué mirar antes de mandarlo. Si no tiene comprobante de domicilio, te dice cómo conseguirlo, del más fácil al más difícil, y empresa por empresa los pasos para bajarlo (por la página, la app o WhatsApp). Lo dudoso, preguntale a tu team leader.</dd>
    <dt>Nacionalidad restringida</dt><dd>Abajo en <b>docs</b>: tocás (o buscás) la nacionalidad del lead y te dice si no se opera, si opera solo con declaración de impuestos o si no tiene restricción. Si tiene dos nacionalidades, mirá las dos.</dd>
    <dt>Editar</dt><dd>El admin y el team leader tocan <b>editar</b> arriba del paso a paso: ✎ cambia, ✕ borra, ▲▼ ordena, y suman países, documentos, empresas y formas de bajarlo. Se guarda solo y lo ven todas las mesas. <b>Volver a lo original</b> deshace lo cambiado en un país.</dd>
    <dt>La regla</dt><dd>Lo que sirve en cada país sale de la lista de la empresa (México, Colombia, Chile, Brasil, Perú, Costa Rica y Guatemala). 1) ¿Ese documento está en la lista del país? Si no, pedile otro. 2) ¿Está entero, vigente y nítido? Si no, pedile una foto mejor. 3) ¿Los datos son los del registro? Si no, no lo mandes: avisale a tu team leader. El domicilio: a su nombre (si está solo a nombre de otra persona, no sirve), con la dirección completa y la fecha, de los últimos 3 meses.</dd></dl>
  <h4>Cuestionario</h4><dl>
    <dt>El de la plataforma</dt><dd>En <b>utilidades → cuestionario</b> (tecla Q): las 8 páginas del cuestionario que le sale al lead al abrir la cuenta. Arriba, en inglés, lo que ve él; abajo, qué quiere decir; y todas las respuestas que puede elegir. Lo que marques ahí no se guarda: es para practicar y para seguirlo mientras lo completa. Las respuestas son del lead: explicale qué le preguntan.</dd></dl>
  <h4>Banking</h4><dl>
    <dt>¿Cómo paga el lead?</dt><dd>A la izquierda elegí el país y cómo paga: en efectivo, uno de los bancos cargados u "otro banco". A la derecha te dice qué ofrecerle, numerado de mejor a peor. Tocá una opción para ver su nota; una carpeta se abre y adentro están sus opciones. Lo que falla va aparte, plegado.</dd>
    <dt>Procesadores</dt><dd>Cada procesador es una caja con sus métodos adentro (nombre, tipo, país); un sub-procesador es una cajita adentro de la caja. El administrador y el team leader cargan, editan y arrastran ⋮⋮ para cambiar el orden. Si algo falla, te llega un aviso urgente; cuando vuelve, un aviso normal.</dd>
    <dt>Bancos</dt><dd>Solo los bancos que cargaste, cada uno con su logo, sus pasos y, con "ordenar", qué conviene ofrecerle a un lead de ese banco, de mejor a peor. Tocá el logo para cambiarlo; "editar" cambia el nombre, el país y los pasos, y "borrar" lo saca.</dd></dl>
  <h4>Aguinaldo</h4><dl><dt>Cuánto</dt><dd>La suma de lo nominal del semestre dividido 12: en junio (diciembre a mayo) y en diciembre (junio a noviembre). Entra el fijo menos las faltas, los premios en pesos y, si las comisiones van en el recibo, también las comisiones. Es una estimación; "Trabajás desde" descuenta los meses que todavía no estabas.</dd></dl>
  <h4>Knowledgebase</h4><dl>
    <dt>Guías</dt><dd>Cómo se hace cada cosa, por tema, con capturas paso a paso, qué decir y qué no, videos y una pregunta para ver si quedó claro. Buscá arriba. Al final de cada guía, "Lo leí" y si te sirvió.</dd>
    <dt>Tus primeros días</dt><dd>Las guías numeradas para el que entra: aparecen arriba hasta que las leíste todas.</dd>
    <dt>Escribir</dt><dd>El administrador y el team leader; el administrador puede dar permiso a alguien más en Ajustes → Mesa. Un artículo puede ser para todas las mesas.</dd></dl>
  <h4>Snippets</h4><dl>
    <dt>Usarlos</dt><dd>Escribí /atajo en cualquier campo de cualquier página de Chrome (con la extensión) y se reemplaza por el texto. Si otro atajo empieza igual, se completa al tocar espacio o Tab.</dd>
    <dt>Clic derecho</dt><dd>Si en alguna página el /atajo no anda: clic derecho en el campo → <b>Snippets de Vitalis</b> → el que quieras.</dd>
    <dt>Variables</dt><dd>{fecha}, {hora}, {yo} (tu nombre) y {cursor} (dónde queda el cursor).</dd>
    <dt>Compartidos</dt><dd>Los ve toda la mesa. Si tenés uno tuyo con el mismo atajo, se usa el tuyo.</dd></dl>
  <h4>Chat</h4><dl>
    <dt>Chats</dt><dd>Uno de toda la mesa, grupos (Nuevo → varias personas y un nombre) y privados (Nuevo → una persona, o Mensaje en su perfil).</dd>
    <dt>Grupos</dt><dd>Cualquiera de adentro suma gente y le cambia el nombre. Quien lo creó puede sacar a alguien. Si se van todos, se borra.</dd>
    <dt>Imágenes</dt><dd>Pegalas con Ctrl+V, arrastralas o tocá el ícono al lado del mensaje. Van achicadas para que carguen rápido. Tocá una para verla grande, copiarla o bajarla.</dd>
    <dt>Responder y reaccionar</dt><dd>Pasá por un mensaje: ↩ para responderlo, ☺ para reaccionar. Tocá la cita para ir al mensaje original.</dd>
    <dt>@</dt><dd>Escribí @ y elegí a quién nombrar (flechas y Enter). El team leader tiene @todos.</dd>
    <dt>Compartir datos</dt><dd>Cada tarjeta con datos tiene el botón <svg class="ic" aria-hidden="true"><use href="#i-share"/></svg> arriba a la derecha: va al chat que elijas una foto de la tarjeta tal como la ves, con la hora, y un comentario si querés.</dd>
    <dt>Avisos del team leader</dt><dd>El team leader y los administradores pueden mandar lo que comparten como aviso: a todos los de ese chat les queda hasta que lo cierren, aunque lo tengan silenciado.</dd>
    <dt>/vitalis <small class="dim">(admin y team leader)</small></dt><dd>Escribí <b>/vitalis</b> y tu mensaje en el chat para que lo mande Vitalis. Sin elegir chat va a toda la mesa.</dd>
    <dt>Avisos</dt><dd>Llegan al instante, acá y (con la extensión) en la pestaña que estés. Silenciar un chat (desde su encabezado) solo calla ese chat. Si te nombran o te responden, el aviso llega igual; si es el team leader con @todos o @vos, llega aunque tengas todo silenciado.</dd>
    <dt>Colores</dt><dd>Rojo: urgente (agenda, descansos). Cuero: importante (tareas, leads new, el team leader). Celeste: chat y social. Verde: logros.</dd></dl>
  <h4>Lo más vendido, para copiar</h4><dl>
    <dt>Dónde</dt><dd>En <b>equipo → qué filtrar</b>, la fila "lo más vendido, para copiar" (tecla F).</dd>
    <dt>Qué muestra</dt><dd>Con las ventas de toda la mesa en el período que elijas: campañas, afiliadores, países y combinaciones que más venden, si suben o bajan contra el período anterior y cuándo fue la última.</dd>
    <dt>Lates</dt><dd>Qué campañas y afiliadores convierten lates (leads que se registraron otro día y depositaron después), y de cuántos FTDs de cada una.</dd>
    <dt>Usarlo</dt><dd>Tocá un valor para copiarlo y pegarlo en el filtro del CRM. El team leader lo puede mandar como tarea.</dd></dl>
  <h4>Tareas</h4><dl>
    <dt>Para hacer</dt><dd>Las que te manda el team leader (campañas, afiliadores, fechas y status). Tocá un valor para copiarlo y pegarlo en el filtro del CRM. Cuando la termines, <b>Marcar hecha</b>.</dd>
    <dt>Team leader</dt><dd><b>Tarea</b> manda una a toda la mesa o a quienes elijas. En <b>Mandadas</b> ves quién ya la hizo.</dd></dl>
  ${aiVisible()?`<h4>Amigo invisible</h4><dl>
    <dt>Cómo es</dt><dd>En diciembre, el team leader lo arma con el monto tope y el día de entrega, y aparece en el menú. Cada uno toca <b>me anoto</b> y arma su <b>lista de deseos</b> (un deseo por renglón y, si quiere, el link de la tienda). Cuando están todos, el team leader sortea.</dd>
    <dt>A quién le regalás</dt><dd>Está escondido para que nadie lo vea de reojo: con el botón <b>tocá para ver</b> aparecen su nombre y su lista de deseos. Nadie ve las parejas, ni el team leader. Hacen falta al menos 4 anotados.</dd>
    <dt>Mensajes</dt><dd>Le podés preguntar cosas a quien te tocó sin que sepa que sos vos, y responderle a quien te regala sin saber quién es.</dd>
    <dt>Volver a sortear</dt><dd>Si alguien se quiere sumar después del sorteo, el team leader vuelve a sortear: a todos les cambia a quién le regalan y se borran los mensajes.</dd></dl>`:''}
  <h4>Social</h4><dl>
    <dt>Pedidos</dt><dd>Pedir un mate (cada 20 min) o salir a los 10 o a la media, a toda la mesa o a alguien. Le llega como aviso; el primero que contesta se lo lleva.</dd>
    <dt>Perfiles</dt><dd>Tocá a alguien (en Social, en el chat o en Equipo) para ver sus números y darle un toque 👉 (uno cada 2 min por persona).</dd>
    <dt>Tu ficha</dt><dd>En yo → <b>mi ficha</b> (o en tu perfil): todos tus números por día, semana o mes contra la mesa, dónde podés vender más y tu calendario. De un compañero ves solo sus ventas (en su perfil, <b>Ver sus ventas</b>).</dd>
    <dt>Tu foto</dt><dd>En Ajustes → Mi cuenta (o tocando tu foto en tu perfil). Se recorta cuadrada y la ve toda la mesa.</dd>
    <dt>Silenciar</dt><dd>En Social: por 1 hora, hasta mañana o siempre. Solo calla los pedidos sociales (mate, salidas, toques), no el chat ni los leads new. Los demás ven 🔕 al lado de tu nombre.</dd></dl>
  <h4>Team leader</h4><dl>
    <dt>Ventas de la mesa</dt><dd>En Nueva venta elegís el vendedor. En el CRM, si la tabla tiene la columna Sales Rep, las ventas nuevas se pasan solas a cada vendedor; las de alguien que ya no está en la mesa entran a su nombre como <b>desvinculado</b> (cuentan para la mesa; en Ajustes se ven aparte y, si alguno era de la mesa con otro nombre, se une) y las que no tienen vendedor quedan para asignar. Sin esa columna, el botón las pasa a quien elijas en "De". En Ajustes → Mesa ponés cómo figura cada uno en el CRM.</dd></dl>
  <h4>Gestión (equipo → gestión; team leader)</h4><dl>
    <dt>Target</dt><dd><b>Fijar target</b> (en equipo → gestión): los FTDs que tiene que hacer la mesa en el mes. Lo ve toda la mesa.</dd>
    <dt>Por agente</dt><dd>En equipo → gestión → <b>Por agente</b> (o tocando la columna Target): el target de cada uno. <b>Repartir el de la mesa</b> lo divide parejo. Cada uno ve el suyo en el inicio; los demás no.</dd>
    <dt>Ficha</dt><dd>De cada uno, todo: ventas, llamadas, jornada y seguimiento, por día, semana o mes (‹ › para ir para atrás), al lado la mesa y el período anterior, dónde puede vender más y el calendario día por día. El sueldo no aparece.</dd>
    <dt>Agendas vencidas</dt><dd>El Manager avisa cuando alguien tiene una agenda vencida hace más de 30 minutos sin cerrar (agrupadas por agente).</dd>
    <dt>Cierre del día</dt><dd>A las 17:35 Vitalis le manda al team leader y al administrador, en su privado, el resumen de la mesa: FTDs, llamadas contra el mínimo, RMO, CR (%) del día, velocidad al new y agendas vencidas. Los viernes, con el ranking de la semana.</dd></dl>
  <h4>Gerencia (team leader, admin y director)</h4><dl>
    <dt>Qué es</dt><dd>La mesa en números para los de arriba, por período: Hoy, cada semana del mes y el mes (y los meses anteriores). Cada número lleva una flecha contra el período anterior. Es la página del director; en equipo, lo mismo está repartido entre la mesa (por agente, el embudo) y qué filtrar (lead quality). Tecla G.</dd>
    <dt>La mesa, por agente</dt><dd>FTDs, CR (%) y RMO de cada uno y de la mesa.</dd>
    <dt>El embudo</dt><dd>De los news del período: cuántos se llamaron y cuántos depositaron (el mismo día o después); abajo, por agente (del primero que lo llamó).</dd>
    <dt>Lead Quality</dt><dd>Por afiliador y campaña: cuántos leads mandan, cuántos se llamaron, cuántos depositan (y cuántos late), a los cuántos días, y cuántos siguen en New, en llamada o depositaron.</dd>
    <dt>Director</dt><dd>Un rol para los de arriba: entra con su PIN y ve solo Gerencia, sin leads ni chat. Lo crea el administrador en Ajustes → Mesa.</dd></dl>
  <h4>Tus ventas (yo → ventas, tecla H)</h4><dl>
    <dt>Qué es</dt><dd>Todas tus ventas, venta por venta: cuándo, quién, de qué país y campaña, el monto, cuándo se registró y si fue new o late. Mes por mes contra tu target y con el CR (%); dónde vendés (país, afiliador, campaña, hora y día de la semana).</dd>
    <dt>Tus lates</dt><dd>Cuántos son, cuánto tardan en depositar (al día siguiente, a los 2–3 días…), de qué país y afiliador vienen y el que más tardó. Un late es un lead que depositó otro día que el del registro.</dd></dl>
  <h4>Sueldo</h4><dl>
    <dt>Cobro</dt><dd>El 5º día hábil del mes (sin domingos, sin feriados ni días que no se trabajan, según tus días de trabajo en Ajustes). Arriba en Sueldo está la cuenta regresiva.</dd>
    <dt>Bonos</dt><dd>No acumulables: cobrás solo el escalón más alto que alcanzaste.</dd>
    <dt>Ventas</dt><dd>Entran solas desde el CRM con la extensión. Ya no se cargan FTDs sin detalle.</dd>
    <dt>Líquido</dt><dd>Estimación con valores BPS 2026: jubilatorio 15%, FONASA ${fon}% (3% hasta 2,5 BPC), FRL 0,1% e IRPF por franjas. Sin aguinaldo ni vacacional.</dd></dl>
  <h4>Turno y agenda</h4><dl>
    <dt>Jornada</dt><dd>7 h 30: salís 7:30 después de tu primera llamada del día. Los descansos cuentan como trabajados.</dd>
    <dt>Encuestas</dt><dd>Cualquiera arma una en cualquier chat (el botón ◎ o escribiendo <b>/vitalis encuesta ¿Pregunta? | opción | opción</b>, que la manda Vitalis). Elegís si es anónima, si se votan varias opciones y cómo termina: cuando la cerrás, a una hora o cuando votaron todos. El voto se cambia hasta que cierra.</dd>
    <dt>Avisos</dt><dd>Tarjeta, sonido y destello acá. Con la extensión, también en la pestaña que estés y con Vitalis cerrado. Si a los 15 minutos no marcaste "Ya lo llamé", vuelve a avisar (cada 15 min, hasta hora y media) con la ficha a un toque.</dd>
    <dt>Tu día</dt><dd>Al marcar Salida ves tu resumen: llamadas, hablado, tiempo muerto y franja, FTDs y CR (%) del día y agendas.</dd></dl>
  <h4>Extensión de Chrome</h4><dl>
    <dt>Qué hace</dt><dd>Avisos de agenda, botón en el CRM para pasar ventas, registro y aviso de leads new, y los snippets en cualquier página. Las páginas del CRM con tabla se actualizan solas cada 10 s (si la estás usando, espera).</dd>
    <dt>Actualizar</dt><dd>Bajá el zip nuevo, descomprimilo en la misma carpeta y tocá ↻ en chrome://extensions.</dd>
    <dt>Instalar</dt><dd>Ajustes → Descargar extensión. Descomprimí el zip, abrí chrome://extensions, activá Modo de desarrollador, tocá Cargar descomprimida y elegí la carpeta. Recargá Vitalis.</dd></dl>
  <h4>Datos</h4><dl>
    <dt>Qué ve la mesa</dt><dd>Ventas, leads, snippets compartidos y el target. Tu sueldo es solo tuyo. Tu agenda, turnos, faltas y FTDs sin detalle los ves vos y el team leader.</dd>
    <dt>CSV</dt><dd>Exportar incluye registro, tipo y marca. Importar acepta el export de la plataforma y no duplica.</dd></dl>
  <h4>Atajos de teclado</h4><dl>
    <dt><kbd>Ctrl</kbd>+<kbd>K</kbd></dt><dd>El buscador</dd><dt><kbd>1</kbd>–<kbd>9</kbd>, <kbd>0</kbd></dt><dd>Secciones (1 home, 2 agenda, 3 tareas, 4 chat, 5 banking, 6 knowledgebase, 7 equipo, 8 docs, 9 yo; 0 ajustes)</dd><dt><kbd>K</kbd></dt><dd>Knowledgebase</dd><dt><kbd>B</kbd></dt><dd>Banking</dd><dt><kbd>E</kbd></dt><dd>Gestión (team leader)</dd><dt><kbd>C</kbd></dt><dd>Chat</dd><dt><kbd>F</kbd></dt><dd>Lo más vendido, para copiar</dd><dt><kbd>T</kbd></dt><dd>Tareas</dd><dt><kbd>A</kbd></dt><dd>Agendar</dd><dt><kbd>/</kbd></dt><dd>Buscar ventas</dd><dt><kbd>?</kbd></dt><dd>Esta ayuda</dd></dl>
  </div>`});
}

/* ---------- clicks y teclas ---------- */
const hv=el=>el.closest('#iTurno')&&$('#itHora')?($('#itHora').value||''):'';
const ACT={
  lockNow:()=>lockNow(), // el candado de la barra
  almendra:()=>almendra(), // Almendra, la ayudante de campañas (almendra.js)
  importar:()=>importar(),exportar:()=>exportar(),ayuda:()=>ayuda(),
  entrada:el=>marcar('entrada',hv(el)),d10:el=>marcar('d10',hv(el)),bano:el=>marcar('bano',hv(el)),pedirAyuda:()=>pedirAyuda(),d30:el=>marcar('d30',hv(el)),vuelta:el=>marcar('vuelta',hv(el)),salida:el=>marcar('salida',hv(el)),
  deshacer:()=>deshacer(),editHoy:()=>{const t=openTurno()||turnos[todayS()];editTurno(t?t.date:null)},
  cargarJornada:()=>editTurno(null),editTurno:el=>editTurno(el.dataset.d),
  editFtd:el=>{const f=team.find(x=>x._id===el.dataset.id);if(f&&canEdit(f))ftdForm(f)},
  delFtd:el=>{const f=team.find(x=>x._id===el.dataset.id);if(f&&canEdit(f))borrarFtd(f)},
  salir:async()=>{if(await confirmar('Salir','¿Cerrar la sesión en esta computadora? Para volver elegís tu nombre y ponés tu PIN.','Salir'))postTop({type:'ftd-agenda-dock',v:1,d:{off:1}}),await sb.auth.signOut().catch(()=>{}),location.reload()},
  nuevoCliente:()=>clienteModal(),nuevoSnip:()=>snipModal(),
  importarRespaldo:()=>importarRespaldo(),
  target:el=>targetModal(el.dataset.ym||ymNow()),foto:()=>avPick(),formers:()=>formersModal(null),hoyMas:()=>{hoyAll=!hoyAll;refresh()},utargets:el=>utModal(el.dataset.ym||ymNow(),el.dataset.uid),hoyVentas:()=>go('ventas',{who:'all',f:{desde:todayS(),hasta:todayS()}}),fotoX:async()=>{if(await confirmar('Sacar la foto','¿Saco tu foto de perfil? Vuelven a aparecer tus iniciales.','Sacar',true)&&await B.delAvatar())toast('Foto sacada.')},ficha:el=>fichaModal(el.dataset.uid),focusTc:()=>{const i=$('#suTc');i.focus();i.select()},
  fichaCl:el=>openFicha(el.dataset.id),
  pHecho:el=>pendHecho(pendOf(el)),pDeshacer:el=>{const p=pendOf(el);if(p&&noRO())B.updPend(p,{done:false,doneAt:null})},
  pMas:el=>posponer(pendOf(el),+el.dataset.m||60),pManana:el=>posponer(pendOf(el),0,addDays(todayS(),1)),
  pEdit:el=>pendEdit(pendOf(el)),pDel:el=>pendDel(pendOf(el)),
  probarAviso:()=>{primeAudio();beep(1);flash();
    if(extOn()&&postTop({type:'ftd-agenda-test',v:1}))toast('Así suena el aviso. Ahora le pido la tarjeta a Chrome…');
    else toast('Así suenan los avisos. '+sp('hot','La extensión de Chrome no está conectada.'))},
};
document.addEventListener('click',e=>{
  const v=e.target.closest('#nav [data-g]');if(v){if(v.dataset.g==='kb'&&cur==='kb'&&kbMode!=='edit'){kbGo('home');return} // el botón del menú vuelve a la portada del Knowledgebase
    goGroup(v.dataset.g);return}
  const tb=e.target.closest('#subnav [data-tab]');if(tb){go(tb.dataset.tab);return}
  const g=e.target.closest('[data-go]');if(g){e.preventDefault();if(g.closest('#sdMe,#bar')&&groupOf(g.dataset.go).g==='rend')yo.uid=me;go(g.dataset.go);return} // tu estado y las pastillas de arriba son lo tuyo: "yo" vuelve a vos
  const a=e.target.closest('[data-act]');if(a&&ACT[a.dataset.act]){e.preventDefault();primeAudio();ACT[a.dataset.act](a)}
});
document.addEventListener('pointerdown',primeAudio);
document.addEventListener('mousedown',e=>{if(e.target.closest('.chip'))e.preventDefault()}); // los chips no se quedan con el foco: Enter sigue guardando
document.addEventListener('keydown',e=>{
  primeAudio();
  if(padUp())return;
  if(modals.length)return;
  const tg=e.target,typing=tg&&((tg.matches&&tg.matches('input,select,textarea'))||tg.isContentEditable); // también lo que se escribe en el editor del Knowledgebase
  if(e.key==='Escape'){if(typing)tg.blur();hideTip();return}
  if(typing||e.ctrlKey||e.metaKey||e.altKey||!ready)return;
  if(NAVKEYS[e.key]){e.preventDefault();goGroup(NAVKEYS[e.key]);return} // los números siguen el orden del menú
  const k=e.key.toLowerCase();
  if(k==='t'){e.preventDefault();go('tareas');return}
  if(k==='b'){e.preventDefault();go('banking');return}
  if(k==='q'){e.preventDefault();go('cuest');return}
  if(k==='k'){e.preventDefault();if(cur==='kb'&&kbMode!=='edit')kbGo('home');else go('kb');return}
  if(k==='m'&&isLeader()){e.preventDefault();go('home');return}
  if(k==='c'){e.preventDefault();go('chat');return}
  if(k==='f'){e.preventDefault();go('filtros');return}
  if(k==='e'&&isLeader()){e.preventDefault();go('equipo');return}
  if(k==='g'&&isMgmt()){e.preventDefault();go('gerencia');return}
  if(k==='h'){e.preventDefault();go('historial');return}
  if(k==='a'){e.preventDefault();go('agenda');setTimeout(()=>{const i=$('#agForm [name=pid]');i&&i.focus()},0);return}
  if(e.key==='/'){e.preventDefault();go('ventas');setTimeout(()=>$('#pQ').focus(),0);return}
  if(e.key==='?'){e.preventDefault();ayuda();return}
});
