/* ---------- la ficha de cada agente (el dueño, 17/12/2026: "quiero tener la información de absolutamente todo. Por día, por semana, por mes";
   eligió la A —tablero con período— "pero podemos implementar también el calendario de la C, que sea lo más detallado posible, pero manteniendo la legibilidad").
   Quién ve qué: el team leader y el admin, toda la ficha de todos; cada agente, toda la suya; de un compañero, solo sus ventas ("nada respecto a lo laboral").
   Todo sale de lo que ya está cargado (team, leads, crm, turnos, agenda) más rmo_days del período y del anterior (rmoLoad, con su cache). ---------- */
const FI_AG=()=>members.filter(m=>m.active&&m.role==='agent');
const fiWd=d=>{const x=parseYMD(d).getDay();return x>0&&x<6};
const fiPrevWd=d=>{let x=addDays(d,-1);while(!fiWd(x))x=addDays(x,-1);return x};
const fiHm=ms=>{const d=new Date(ms);return d.getHours()*60+d.getMinutes()};
const fiHmTxt=m=>{if(m==null)return '—';m=Math.round(m);return `${Math.floor(m/60)}:${z(m%60)}`};
const fiFull=uid=>isMgmt()||uid===me; // ve lo laboral: team leader, admin y director (el dueño: "El director tiene que ver todo"), y cada uno lo suyo
function fiRange(per,ref){
  const te=todayS();
  if(per==='dia'){const p=fiPrevWd(ref);return {from:ref,to:ref,lab:`${DIAL[parseYMD(ref).getDay()]} ${dm(ref)}`,prev:{from:p,to:p},prevLab:`el ${DIAL[parseYMD(p).getDay()]}`}}
  if(per==='sem'){const w=weekStart(ref),e=addDays(w,6),to=e>te?te:e,n=Math.round((parseYMD(to)-parseYMD(w))/864e5);return {from:w,to,lab:w===weekStart(te)?'esta semana':`semana del ${dm(w)}`,prev:{from:addDays(w,-7),to:addDays(w,n-7)},prevLab:'la semana anterior'}}
  const ym=ref.slice(0,7),[Y,M]=ym.split('-').map(Number),last=`${ym}-${z(new Date(Y,M,0).getDate())}`,to=last>te?te:last;
  const pm=new Date(Y,M-2,1),pym=`${pm.getFullYear()}-${z(pm.getMonth()+1)}`,pl=new Date(pm.getFullYear(),pm.getMonth()+1,0).getDate();
  return {from:ym+'-01',to,lab:MES[M-1]+(Y!==+te.slice(0,4)?' '+Y:''),prev:{from:pym+'-01',to:`${pym}-${z(Math.min(pl,+to.slice(8)))}`},prevLab:MES[pm.getMonth()]};
}
function fiMove(per,ref,d){ // ‹ ›
  if(per==='dia'){if(d<0)return fiPrevWd(ref);let x=addDays(ref,1);while(!fiWd(x))x=addDays(x,1);return x}
  if(per==='sem')return addDays(weekStart(ref),7*d);
  const [Y,M]=ref.split('-').map(Number),x=new Date(Y,M-1+d,1);return `${x.getFullYear()}-${z(x.getMonth()+1)}-01`;
}
const fiShifts=uid=>uid===me?turnos:(teamSh[uid]||{});
const fiFaltas=uid=>uid===me?(cfg.faltas||[]):((teamDays[uid]||{}).faltas||[]);
// los números de una persona en un rango (rr: las filas de rmo_days del rango)
function fiCalc(uid,from,to,rr){
  const inR=f=>f.date>=from&&f.date<=to,F=team.filter(f=>f.uid===uid&&inR(f)),late=F.filter(isLate).length;
  const R=rr.filter(x=>x.user_id===uid&&x.date>=from&&x.date<=to),sum=(L,k)=>L.reduce((a,x)=>a+(+x[k]||0),0),avg=(L,k)=>L.length?sum(L,k)/L.length:null;
  const cv=convPeriod(from,to,uid),sp=newSpeedOf(uid,from,to);
  const S=Object.values(fiShifts(uid)).filter(x=>x&&x.in&&x.date>=from&&x.date<=to),te=todayS();
  const br=S.flatMap(x=>x.breaks||[]),bm=f=>br.filter(f).reduce((a,b)=>a+((b.e||b.s)-b.s),0);
  const hs=S.filter(x=>x.out||x.date===te).map(x=>(x.out||Date.now())-x.in-(x.breaks||[]).reduce((a,b)=>a+((b.e||Date.now())-b.s),0));
  const A=agOf(uid),now=new Date(),inD=s=>s&&s.slice(0,10)>=from&&s.slice(0,10)<=to;
  const pais={},camp={},hrs=Array(24).fill(0);
  for(const l of leads)if(l.date>=from&&l.date<=to&&leadOwner(l)===uid){const k=paisOf(l.country)||l.country||'';if(k)(pais[k]||(pais[k]={n:0,d:0})).n++}
  for(const f of F){const k=paisOf(f.country)||f.country||'';if(k)(pais[k]||(pais[k]={n:0,d:0})).d++;if(f.aff||f.camp){const c=campNom(f.aff,f.camp,f.country);camp[c]=(camp[c]||0)+1}
    const h=parseInt(String(f.time||'').slice(0,2),10);if(h>=0&&h<24)hrs[h]++}
  const tasks_=typeof taskPeople!=='undefined'?taskPeople.filter(p=>p.user_id===uid).map(p=>({p,t:taskOf(p.task_id)})).filter(x=>x.t):[];
  return {uid,F,ftd:F.length,late,usd:sum(F,'amount'),cr:cv.rate,leads:cv.leads,
    R,rDays:R.length,calls:avg(R,'n'),req:avg(R.filter(r=>r.req),'req'),okD:R.filter(r=>r.req&&r.n>=r.req).length,talk:avg(R,'talk_ms'),dead:avg(R,'dead_ms'),
    S,days:S.length,ent:S.length?S.reduce((a,x)=>a+fiHm(x.in),0)/S.length:null,horas:hs.length?hs.reduce((a,b)=>a+b,0)/hs.length:null,
    media:S.length?bm(b=>b.k===30)/S.length:null,diez:S.length?bm(b=>b.k===10)/S.length:null,bano:br.filter(b=>!b.k).length,banoMs:bm(b=>!b.k),
    faltas:fiFaltas(uid).filter(x=>x.d>=from&&x.d<=to),
    sp:sp.n?sp.med:null,spN:sp.n,slow:sp.slow,
    agHechas:A.filter(p=>p.done&&inD(p.doneAt)).length,agDue:A.filter(p=>inD(p.due)).length,agVenc:A.filter(p=>!p.done&&parseDue(p.due)<=now&&inD(p.due)).length,agOpen:A.filter(p=>!p.done).length,
    tkDone:tasks_.filter(x=>x.p.done_at&&inD(x.p.done_at)).length,tkOpen:tasks_.filter(x=>!x.p.done_at).length,pais,camp,hrs};
}
// la mesa: el promedio de los agentes que trabajaron en el rango (con ventas, llamadas o turno)
function fiMesa(from,to,rr){
  const all=FI_AG().map(m=>fiCalc(m.id,from,to,rr)).filter(a=>a.ftd||a.rDays||a.days||a.leads);
  const av=(k,L=all)=>{const v=L.map(a=>a[k]).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
  const pais={},camp={},hrs=Array(24).fill(0);
  for(const a of all){for(const [k,o] of Object.entries(a.pais)){const p=pais[k]||(pais[k]={n:0,d:0});p.n+=o.n;p.d+=o.d}for(const [k,v] of Object.entries(a.camp))camp[k]=(camp[k]||0)+v;a.hrs.forEach((v,h)=>hrs[h]+=v)}
  const lab=all.filter(a=>a.days); // lo laboral, solo de quien tiene turnos a la vista (el team leader)
  const o={all,pais,camp,hrs,n:all.length,cr:convPeriod(from,to,null).rate};
  for(const k of ['ftd','late','usd','calls','talk','dead','sp'])o[k]=av(k);
  for(const k of ['ent','horas','media','diez','bano','agHechas','agVenc'])o[k]=lab.length>1?av(k,lab):null;
  return o;
}
function fiOps(A,M){ // dónde puede vender más (reglas fijas) y lo que hace bien; en la propia, de vos
  const yo=A.uid===me,v=(a,b)=>yo?b:a,out=[],good=[],tot=M.hrs.reduce((a,b)=>a+b,0);
  for(const [k,o] of Object.entries(A.pais).sort((a,b)=>b[1].n-a[1].n)){const m=M.pais[k];if(o.n<8||!m||!m.n||m.d/m.n<.04||o.d/o.n>=.5*(m.d/m.n))continue;
    const best=M.all.filter(a=>a.uid!==A.uid&&a.pais[k]&&a.pais[k].n>=8).sort((a,b)=>b.pais[k].d/b.pais[k].n-a.pais[k].d/a.pais[k].n)[0];
    out.push({ic:'globe',t:`${bandera(k)} <b>En ${esc(k)}</b> ${plural(o.d,'FTD')} de ${plural(o.n,'new')} (${pct(o.d/o.n)}); la mesa convierte ${pct(m.d/m.n)}.${best&&best.pais[k].d?` Quien mejor lo hace ahí: <b${pfA(best.uid)}>${esc(first(best.uid))}</b> (${pct(best.pais[k].d/best.pais[k].n)}).`:''}`})}
  if(A.dead!=null&&M.dead&&A.dead>1.2*M.dead)out.push({ic:'clock',t:`<b>Tiempo muerto</b>: ${minsTxt(A.dead)} por día; la mesa, ${minsTxt(M.dead)}.`});
  if(A.sp!=null&&M.sp&&A.sp>1.5*M.sp&&A.sp>3)out.push({ic:'bolt',t:`<b>Al new</b> ${v('llega','llegás')} en ${minTxt2(A.sp)}; la mesa, en ${minTxt2(M.sp)}.${A.slow?` ${plural(A.slow,'new esperó','news esperaron')} más de 5 min.`:''}`});
  let hb=-1,hv=0;for(let h=7;h<22;h++){const v=M.hrs[h]+M.hrs[h+1];if(v>hv){hv=v;hb=h}}
  if(hb>=0&&tot>=10&&A.ftd>=4){const mine=A.hrs[hb]+A.hrs[hb+1];if(mine/A.ftd<.5*hv/tot)out.push({ic:'trend',t:`<b>De ${hb} a ${hb+2} h</b> la mesa hace ${pct(hv/tot)} de sus FTDs; ${v('acá','vos hiciste')} ${mine} de ${A.ftd}.`})}
  const mc=Object.entries(M.camp).sort((a,b)=>b[1]-a[1]).find(([k,v])=>v>=4&&!A.camp[k]);if(mc)out.push({ic:'flame',t:`<b>${esc(mc[0])}</b>: la mesa hizo ${plural(mc[1],'FTD')} y ${v('acá ninguno','vos ninguno')}.`});
  if(A.agVenc)out.push({ic:'agenda',t:`<b>Agenda</b>: ${plural(A.agVenc,'contacto vencido','contactos vencidos')} sin cerrar.`});
  if(A.cr!=null&&M.cr!=null&&A.leads>=5&&A.cr>=M.cr)good.push(`${v('convierte','convertís')} ${pct(A.cr)}; la mesa, ${pct(M.cr)}`);
  if(A.ftd>=3&&M.ftd!=null&&A.late/A.ftd>(M.late||0)/(M.ftd||1))good.push(`${v('trae','traés')} lates: ${A.late} de ${A.ftd}`);
  if(A.calls!=null&&M.calls&&A.calls>=M.calls)good.push(`${v('hace','hacés')} ${Math.round(A.calls)} llamadas por día (la mesa, ${Math.round(M.calls)})`);
  if(A.dead!=null&&M.dead&&A.dead<=.85*M.dead)good.push(`poco tiempo muerto: ${minsTxt(A.dead)} por día`);
  if(A.sp!=null&&M.sp&&A.sp<=M.sp)good.push(`${v('llega','llegás')} rápido al new: ${minTxt2(A.sp)}`);
  if(A.agDue&&!A.agVenc)good.push(v('cierra todas sus agendas','cerrás todas tus agendas'));
  return {out:out.slice(0,4),good:good.slice(0,3)};
}
// cada número: su color contra la mesa y, abajo, la mesa y el período anterior
function fiCmp(v,m,p,fmt,low){
  if(v==null)return {st:'',txt:''};
  const st=m==null?'':(low?v<=m:v>=m)?'ok':'hot';
  const ar=p==null||Math.abs(v-p)<1e-9?'':`<i class="${(low?v<p:v>p)?'ok':'hot'}">${v>p?'▲':'▼'}</i>`;
  return {st,txt:[m==null?'':`mesa ${fmt(m)}`,p==null?'':`antes ${fmt(p)} ${ar}`].filter(Boolean).join(' · ')};
}
function fiBlocks(A,M,P,full,per,ym){
  const r=(l,v,c)=>`<div class="fa-r"><span class="l">${l}</span><b class="v ${c.st||''}">${v}</b>${c.txt?`<span class="c">${c.txt}</span>`:''}</div>`;
  const b=(t,ic,rows)=>`<div class="fa-b"><h4>${ico(ic)}${t}</h4>${rows.join('')}</div>`,n1=x=>nf(x,1),mt=minsTxt,no={st:'',txt:''};
  const T=per==='mes'?utOf(A.uid,ym):0,rank=isMgmt()&&M.n>1?1+M.all.filter(a=>a.ftd>A.ftd).length:0;
  const ftdC=fiCmp(A.ftd,M.ftd,P.ftd,n1);if(rank)ftdC.txt=`${rank}º de ${M.n} · `+ftdC.txt;
  const extra=per==='mes'&&full?(A.uid===me?(ajustes[ym]||0):((teamAdj[A.uid]||{})[ym]||0)):0;if(extra)ftdC.txt=`${A.ftd} cargados + ${extra} sin detalle · `+ftdC.txt;
  const V=b('ventas','ventas',[r('FTDs',`${A.ftd+extra}${T?` <small class="d">de ${T}</small>`:''}`,ftdC),r('CR (%)',A.cr==null?'—':pct(A.cr),{...fiCmp(A.cr,M.cr,P.cr,pct),txt:[`${plural(A.leads,'new')}`,fiCmp(A.cr,M.cr,P.cr,pct).txt].filter(Boolean).join(' · ')}),
    r('lates',`${A.late}${A.ftd?` <small class="d">de ${A.ftd}</small>`:''}`,fiCmp(A.late,M.late,P.late,n1)),r('depositado',`${money(A.usd)} <small class="d">USD</small>`,fiCmp(A.usd,M.usd,P.usd,x=>money(Math.round(x))))]);
  if(!full)return `<div class="fa-grid one">${V}</div>`;
  const dia=per==='dia';
  return `<div class="fa-grid">${V}
    ${b('llamadas','phone',[r(dia?'llamadas':'llamadas por día',A.calls==null?'—':`${Math.round(A.calls)}${A.req?` <small class="d">de ${Math.round(A.req)}</small>`:''}`,fiCmp(A.calls,M.calls,P.calls,x=>Math.round(x))),
      r(dia?'hablado':'hablado por día',A.talk==null?'—':mt(A.talk),fiCmp(A.talk,M.talk,P.talk,mt)),r('tiempo muerto',A.dead==null?'—':mt(A.dead),fiCmp(A.dead,M.dead,P.dead,mt,1)),
      r('franja',A.dead==null?'—':`<span class="qb q${qOf(A.dead)}">t${qOf(A.dead)}</span>`,A.rDays>1?{txt:`cumplió el mínimo ${A.okD} de ${A.rDays} días`}:no)])}
    ${b('jornada','turnos',[r(dia?'entrada':'entrada promedio',fiHmTxt(A.ent),fiCmp(A.ent,M.ent,P.ent,fiHmTxt,1)),r(dia?'horas':'horas por día',A.horas==null?'—':mt(A.horas),fiCmp(A.horas,M.horas,P.horas,mt)),
      r('la media · los 10',A.media==null?'—':`${Math.round(A.media/6e4)}′ · ${Math.round(A.diez/6e4)}′`,{txt:`${dia?'':'por día · '}baño ${A.bano===1?'1 vez':A.bano+' veces'}${A.bano?` (${mt(A.banoMs)})`:''}`}),
      r('faltas',A.faltas.length,A.faltas.length?{st:'hot',txt:A.faltas.map(x=>dm(x.d)+(x.j?' (just.)':'')).join(', ')}:{txt:dia?'':`${plural(A.days,'día trabajado','días trabajados')}`})])}
    ${b('seguimiento','agenda',[r('al new en',A.sp==null?'—':minTxt2(A.sp),{...fiCmp(A.sp,M.sp,P.sp,minTxt2,1),txt:[A.spN?`${plural(A.spN,'new')}${A.slow?`, ${A.slow} +5 min`:''}`:'',fiCmp(A.sp,M.sp,P.sp,minTxt2,1).txt].filter(Boolean).join(' · ')}),
      r('agendas hechas',A.agHechas,fiCmp(A.agHechas,M.agHechas,null,n1)),r('vencidas',A.agVenc,A.agVenc?{st:'hot',txt:`${plural(A.agOpen,'pendiente')} en total`}:{st:'ok',txt:`${plural(A.agOpen,'pendiente')} en total`}),
      r('tareas',A.tkDone,{txt:`hechas${A.tkOpen?` · ${A.tkOpen} pendiente${A.tkOpen===1?'':'s'}`:''}`})])}</div>`;
}
const fiOpsHTML=(O,yo)=>`<div class="fa-op"><div class="box"><h4>${yo?'dónde podés vender más':'dónde puede vender más'}</h4>${O.out.length?O.out.map(o=>`<div class="fa-li">${ico(o.ic)}<span>${o.t}</span></div>`).join(''):'<p class="d">Nada para marcar en este período.</p>'}</div>
  <div class="box good"><h4>${yo?'lo que hacés bien':'lo que hace bien'}</h4>${O.good.length?O.good.map(t=>`<div class="fa-li">${ico('check')}<span>${esc(cap(t))}.</span></div>`).join(''):'<p class="d">Todavía poco para decir.</p>'}</div></div>`;
// el calendario: cada día con FTDs, llamadas, entrada y la franja; a la derecha, la semana. Tocar un día abre ese día.
function fiCal(uid,from,to,rr,full,sel,one){ // one: una sola semana (semana o día); si no, el mes
  const te=todayS(),ym=from.slice(0,7);
  let w=weekStart(from),out='';if(!one&&addDays(w,4)<from)w=addDays(w,7); // el mes que empieza un fin de semana
  const fal=new Set(fiFaltas(uid).map(x=>x.d)),sh=fiShifts(uid);
  while(w<=to){
    let wf=0,wl=0,wc=0,wn=0;
    for(let i=0;i<5;i++){
      const d=addDays(w,i),inM=one||d.slice(0,7)===ym;
      if(!inM||d>te){out+=`<div class="fa-d off"><span class="n">${+d.slice(8)}</span></div>`;continue}
      const F=team.filter(f=>f.uid===uid&&f.date===d),lt=F.filter(isLate).length,R=rr.find(x=>x.user_id===uid&&x.date===d),s=sh[d],fe=feriado(d),nt=!fiWd(d)?'':fe?'feriado':'';
      wf+=F.length;wl+=lt;if(R){wc+=R.n;wn++}
      const q=full&&R?' q'+qOf(R.dead_ms):'',tip=full&&R?` title="${esc(`${R.n} llamadas · ${minsTxt(R.talk_ms)} hablando · ${minsTxt(R.dead_ms)} muertos`)}"`:'';
      const sub=full?[R?`${R.n} llam.`:'',s&&s.in?hhmm(s.in):''].filter(Boolean).join(' · '):'';
      out+=`<button type="button" class="fa-d${q}${d===sel?' sel':''}${d===te?' hoy':''}" data-fd="${d}"${tip}><span class="n">${+d.slice(8)}${d===te?' · hoy':''}</span>
        ${fal.has(d)&&full?'<span class="fx">falta</span>':nt&&!F.length&&!R?`<span class="nt">${esc(nt)}</span>`:`<span class="f">${F.length}<small>${lt?` · ${lt} late`:F.length===1?' FTD':' FTDs'}</small></span>`}
        ${sub?`<span class="s">${sub}</span>`:''}</button>`;
    }
    const wt=w<from?from:w,we=addDays(w,6)>to?to:addDays(w,6),cv=convPeriod(wt,we,uid);
    out+=`<button type="button" class="fa-w" data-fw="${w}"><span class="s">${one?'la semana':`semana del ${dm(w)}`}</span><span class="f">${wf}<small> FTD${wf===1?'':'s'}</small></span>
      <span class="s">${[wl?`${wl} late`:'',cv.rate!=null?`CR ${pct(cv.rate)}`:'',full&&wn?`${Math.round(wc/wn)} llam./día`:''].filter(Boolean).join(' · ')||'—'}</span></button>`;
    w=addDays(w,7);
  }
  return `<div class="fa-cal">${['lun','mar','mié','jue','vie',''].map(h=>`<span class="h">${h}</span>`).join('')}${out}</div>
    ${full?`<div class="fa-leg"><span style="--c:var(--fi-q1)">t1 · poco tiempo muerto</span><span style="--c:var(--raised)">t2</span><span style="--c:var(--fi-q3)">t3 · mucho</span><span>tocá un día para ver su detalle</span></div>`:'<div class="fa-leg"><span>tocá un día para ver sus ventas</span></div>'}`;
}
function fiDia(uid,d,full){ // el detalle del día: las ventas una por una y la jornada con sus horas
  const F=team.filter(f=>f.uid===uid&&f.date===d).sort((a,b)=>String(a.time).localeCompare(String(b.time))),s=fiShifts(uid)[d];
  const ventas=F.length?`<div class="hv fa-hv">${F.map(f=>`<div class="hv-r"><span class="t">${esc(f.time||'—')}</span><span class="n"><b>${esc(f.id)}</b><small>${bandera(f.country)} ${esc(paisOf(f.country)||f.country||'')}${f.camp||f.aff?' · '+esc(campNom(f.aff,f.camp,'')):''}</small></span><span class="m">${esc(money(f.amount))}</span><span class="b">${tipoBadge(f)}</span></div>`).join('')}</div>`:'<p class="d">Sin FTDs este día.</p>';
  let jor='';
  if(full){
    const ev=[];if(s&&s.in){ev.push([s.in,'entrada']);for(const b of s.breaks||[])ev.push([b.s,isBano(b)?'baño':`descanso ${b.k}′`,b.e]);if(s.out)ev.push([s.out,s.auto?'salida (sola)':'salida'])}
    const ag=agOf(uid).filter(p=>p.due.slice(0,10)===d).sort(byDue);
    jor=`<div class="box"><h4>la jornada</h4>${ev.length?ev.sort((a,b)=>a[0]-b[0]).map(([t,l,e])=>`<div class="fa-ev"><span class="t">${hhmm(t)}</span><span>${esc(l)}${e?` <span class="d">hasta ${hhmm(e)} · ${minsTxt(e-t)}</span>`:''}</span></div>`).join(''):'<p class="d">Sin turno marcado.</p>'}
      ${ag.length?`<h4 style="margin-top:12px">agenda del día</h4>${ag.map(p=>`<div class="fa-ev"><span class="t">${esc(p.due.slice(11,16))}</span><span><b>${esc(p.id)}</b> <span class="d">${esc(p.kw)}</span> ${p.done?'<span class="badge">hecho</span>':parseDue(p.due)<=new Date()?'<span class="badge bad">vencido</span>':''}</span></div>`).join('')}`:''}</div>`;
  }
  return `<div class="fa-op${full?'':' one'}"><div class="box"><h4>las ventas del día</h4>${ventas}</div>${jor}</div>`;
}
function fiSales(A,M){ // de un compañero: dónde convierte y qué campañas vendió
  const top=Object.entries(A.pais).filter(([,o])=>o.n||o.d).sort((a,b)=>b[1].n-a[1].n).slice(0,6),camps=Object.entries(A.camp).sort((a,b)=>b[1]-a[1]).slice(0,6);
  return `<div class="fa-op half"><div class="box"><h4>dónde convierte</h4>${top.length?top.map(([k,o])=>{const m=M.pais[k],r=o.n?o.d/o.n:null;return `<div class="fa-li">${bandera(k)}<span><b>${esc(k)}</b>: ${plural(o.d,'FTD')}${o.n?` de ${plural(o.n,'new')}, <b class="${m&&m.n&&r>=m.d/m.n?'ok':'hot'}">${pct(r)}</b> <span class="d">(la mesa, ${m&&m.n?pct(m.d/m.n):'—'})</span>`:''}</span></div>`}).join(''):'<p class="d">Sin news en este período.</p>'}</div>
    <div class="box"><h4>qué campañas vendió</h4>${camps.length?camps.map(([k,v])=>`<div class="fa-li">${ico('flame')}<span><b>${esc(k)}</b>: ${plural(v,'FTD')} <span class="d">(la mesa, ${M.camp[k]||0})</span></span></div>`).join(''):'<p class="d">Sin FTDs con campaña.</p>'}</div></div>`;
}
function fiList(uid,t,from,to){ // las pestañas de abajo: la lista de cada cosa en el período
  const te=todayS(),inR=s=>s&&s.slice(0,10)>=from&&s.slice(0,10)<=to;
  if(t==='ventas'){const F=team.filter(f=>f.uid===uid&&f.date>=from&&f.date<=to).sort((a,b)=>-byDate(a,b));
    return F.length?`<div class="hv fa-hv">${F.map(f=>`<div class="hv-r"><span class="t">${dm(f.date)} ${esc(f.time||'')}</span><span class="n"><b>${esc(f.id)}</b><small>${bandera(f.country)} ${esc(paisOf(f.country)||f.country||'')}${f.camp||f.aff?' · '+esc(campNom(f.aff,f.camp,'')):''}</small></span><span class="m">${esc(money(f.amount))}</span><span class="b">${tipoBadge(f)}</span></div>`).join('')}</div>`:'<div class="p-empty">Sin FTDs en este período.</div>'}
  if(t==='turnos'){const rows=Object.values(fiShifts(uid)).filter(x=>x&&x.in&&x.date>=from&&x.date<=to).sort((a,b)=>a.date<b.date?1:-1);
    return rows.length?`<table class="pt"><thead><tr><th>Día</th><th>Entrada</th><th>Salida</th><th class="r">Horas</th><th class="r">La media · los 10</th><th class="r">Baño</th></tr></thead><tbody>${rows.map(x=>{
      const end=x.out||(x.date===te?Date.now():null),br=x.breaks||[],bm=f=>br.filter(f).reduce((a,b)=>a+((b.e||end||b.s)-b.s),0),bn=br.filter(b=>!b.k);
      return `<tr><td>${esc(DIA[parseYMD(x.date).getDay()])} ${dm(x.date)}</td><td>${hhmm(x.in)}</td><td>${x.out?hhmm(x.out):x.date===te?'<span class="ok">en turno</span>':'—'}</td><td class="r">${end?esc(durS(end-x.in-bm(()=>1))):'—'}</td><td class="r">${Math.round(bm(b=>b.k===30)/6e4)}′ · ${Math.round(bm(b=>b.k===10)/6e4)}′</td><td class="r">${bn.length?`${bn.length} · ${esc(minsTxt(bm(b=>!b.k)))}`:'—'}</td></tr>`}).join('')}</tbody></table>`:'<div class="p-empty">Sin turnos marcados en este período.</div>'}
  if(t==='agenda'){const now=new Date(),A=agOf(uid).filter(p=>!p.done||inR(p.due)||inR(p.doneAt)).sort(byDue);
    return A.length?`<div class="fi-list">${A.slice(0,80).map(p=>{const d=parseDue(p.due),v=!p.done&&d<=now;return `<div class="fi-it${v?' hot':''}"><span class="wh">${esc(whenTxt(d))}</span><b>${esc(p.id)}</b><span class="dim">${esc(p.kw)}</span>${p.done?'<span class="badge">hecho</span>':v?'<span class="badge bad">vencido</span>':''}</div>`}).join('')}</div>`:'<div class="p-empty">Nada en la agenda en este período.</div>'}
  if(t==='leads'){const C=leads.filter(l=>leadOwner(l)===uid&&l.date>=from&&l.date<=to).sort((a,b)=>a.date<b.date?1:-1),sold=new Set(team.map(f=>norm(f.id)));
    return C.length?`<table class="pt"><thead><tr><th>Día</th><th>ID</th><th>País</th><th>Depositó</th></tr></thead><tbody>${C.slice(0,150).map(l=>`<tr><td>${dm(l.date)}</td><td><b>${esc(l.id)}</b></td><td>${bandera(l.country)} ${esc(paisOf(l.country)||l.country||'')}</td><td>${sold.has(norm(l.id))?'<span class="ok">sí</span>':'<span class="d">—</span>'}</td></tr>`).join('')}</tbody></table>`:'<div class="p-empty">Sin leads new en este período.</div>'}
  if(t==='tareas'){const rows=(typeof taskPeople!=='undefined'?taskPeople:[]).filter(p=>p.user_id===uid).map(p=>({p,t:taskOf(p.task_id)})).filter(x=>x.t).sort((a,b)=>(!!a.p.done_at-!!b.p.done_at)||b.t.t-a.t.t);
    return rows.length?`<div class="fi-list">${rows.slice(0,40).map(({p,t})=>`<div class="fi-it"><span class="wh">${esc(tkWhen(t.at))}</span><b>${esc(clip(taskTxt(t),90))}</b>${p.done_at?`<span class="badge">hecha ${esc(tkWhen(p.done_at))}</span>`:`<span class="badge bad">pendiente</span>`}</div>`).join('')}</div>`:'<div class="p-empty">No tiene tareas.</div>'}
  return '';
}
// la ficha se dibuja en cualquier caja: en su ventana (fichaModal) y en la página "yo" (V.inicio, 17/12/2026). st = {per, ref, t}; tabs vacío = sin pestañas
async function fiDraw(top,el,uid,st,tabs,alive){
    const full=fiFull(uid),my=st.seq=(st.seq||0)+1,R=fiRange(st.per,st.ref);
    top.innerHTML=`<span class="seg">${[['dia','día'],['sem','semana'],['mes','mes']].map(([k,l])=>`<button type="button" data-fp="${k}" class="${k===st.per?'on':''}">${l}</button>`).join('')}</span>
      <span class="fa-nav"><button type="button" data-fm="-1" aria-label="Anterior">‹</button><b>${esc(R.lab)}</b><button type="button" data-fm="1" aria-label="Siguiente"${fiMove(st.per,st.ref,1)>todayS()?' disabled':''}>›</button></span>
      ${tabs.length?`<span class="grow"></span><span class="seg fi-tabs">${tabs.map(([k,l])=>`<button type="button" data-ft="${k}" class="${k===st.t?'on':''}">${l}</button>`).join('')}</span>`:''}`;
    if(st.t!=='resumen'){el.innerHTML=fiList(uid,st.t,R.from,R.to)+(st.t==='ventas'?`<div class="fi-acts"><button type="button" class="btn sm" data-fi="ventas">Abrir en Ventas</button></div>`:'');return}
    if(!el.firstChild)el.innerHTML='<div class="p-empty">Cargando…</div>';
    const calFrom=st.per==='dia'?weekStart(R.from):R.from,calTo=st.per==='dia'?addDays(weekStart(R.from),6)>todayS()?todayS():addDays(weekStart(R.from),6):R.to;
    // a la base solo rmo_days: en el día, una carga para la semana y el día anterior; si no, el período y el anterior
    const [rr,rp]=!full?[[],[]]:st.per==='dia'?await rmoLoad(R.prev.from<calFrom?R.prev.from:calFrom,calTo).then(x=>[x,x]):await Promise.all([rmoLoad(R.from,R.to),rmoLoad(R.prev.from,R.prev.to)]);
    if(my!==st.seq||!alive())return;
    const A=fiCalc(uid,R.from,R.to,rr),M=fiMesa(R.from,R.to,rr),P0=fiCalc(uid,R.prev.from,R.prev.to,rp),P=P0.ftd||P0.rDays||P0.days||P0.leads?P0:{};
    const cal=fiCal(uid,calFrom,calTo,rr,full,st.per==='dia'?R.from:'',st.per!=='mes');
    el.innerHTML=`<p class="fa-sub">al lado de cada número: la mesa en promedio${P.ftd!=null?` y ${esc(R.prevLab)}`:''}${isMgmt()&&uid!==me&&R.from<addDays(todayS().slice(0,8)+'01',-62)?' · turnos y tareas: solo de los últimos dos meses':''}${full?'':' · de un compañero se ven solo sus ventas'}</p>
      ${fiBlocks(A,M,P,full,st.per,R.from.slice(0,7))}
      ${full?fiOpsHTML(fiOps(A,M),uid===me):fiSales(A,M)}
      <div class="fa-calw"><h4>${st.per==='mes'?'día por día':st.per==='sem'?'la semana, día por día':(uid===me?'tu semana':'su semana')}</h4>${cal}</div>
      ${st.per==='dia'?fiDia(uid,R.from,full):''}
      ${full?'':`<div class="fa-lock">${ico('candado')}<span>Lo demás lo ven solo ${esc(first(uid))} y el team leader.</span></div>`}`;
}
// un toque adentro de la ficha: cambia st y dice qué hacer ('' nada · 'draw' redibujar · 'ventas' abrir en Ventas)
function fiClick(e,st){
  const b=e.target.closest('[data-fp],[data-fm],[data-ft],[data-fd],[data-fw],[data-fi]');if(!b||b.disabled)return '';
  if(b.dataset.fp){if(st.per==='mes'&&b.dataset.fp!=='mes'){const [Y,M]=st.ref.split('-').map(Number);let d=`${st.ref.slice(0,7)}-${z(new Date(Y,M,0).getDate())}`;if(d>todayS())d=todayS();while(!fiWd(d)&&d.slice(0,7)===st.ref.slice(0,7))d=addDays(d,-1);st.ref=d}st.per=b.dataset.fp;st.t='resumen'}
  else if(b.dataset.fm){st.ref=fiMove(st.per,st.ref,+b.dataset.fm);if(st.ref>todayS())st.ref=todayS()}
  else if(b.dataset.ft)st.t=b.dataset.ft;
  else if(b.dataset.fd){st.per='dia';st.ref=b.dataset.fd;st.t='resumen'}
  else if(b.dataset.fw){st.per='sem';st.ref=b.dataset.fw<todayS()?b.dataset.fw:todayS();st.t='resumen'}
  else if(b.dataset.fi==='ventas')return 'ventas';
  return 'draw';
}
function fichaModal(uid=me,tab,s0){ // s0: {ref, t} de una dirección (rutas.js)
  const m=members.find(x=>x.id===uid);if(!m)return;
  const full=fiFull(uid),st={per:tab==='dia'||tab==='sem'?tab:'mes',ref:todayS(),t:'resumen'};
  const tabs=full?[['resumen','resumen'],['ventas','ventas'],['turnos','turnos'],['agenda','agenda'],['leads','leads'],['tareas','tareas']]:[['resumen','resumen'],['ventas','ventas']];
  if(s0){if(s0.ref&&s0.ref<=todayS())st.ref=s0.ref;if(tabs.some(x=>x[0]===s0.t))st.t=s0.t}
  const draw=api=>fiDraw(api.q('#fiTop'),api.q('#fiBody'),uid,st,tabs,()=>api.box.isConnected);
  modal({title:'ficha',wide:true,ruta:()=>({ficha:uid,fp:st.per!=='mes'?st.per:'',fd:rFix||st.ref!==todayS()?st.ref:'',ft:st.t!=='resumen'?st.t:''}),body:`<div class="pf fa">${`<div class="pf-h">${avatar(m.name,'xl')}<div><h2>${esc(m.name)}</h2><p>${esc(roleTxt(m.role))}${uid===me?' · vos':''}${full?` · ${esc(turnoHoy(uid).txt==='—'?'sin entrada hoy':turnoHoy(uid).txt)}`:' · sus ventas'}</p></div></div>`}
      <div class="fa-top" id="fiTop"></div><div id="fiBody" class="fi-body"></div><p class="note">El sueldo de cada uno es privado: acá no aparece.</p></div>`,
    onOpen:api=>{api.box.classList.add('fa-box');draw(api);
      api.box.addEventListener('click',e=>{
        const r=fiClick(e,st);if(!r)return;
        if(r==='ventas'){const R=fiRange(st.per,st.ref);api.close();go('ventas',{who:uid===me?'me':uid,f:{desde:R.from.slice(0,7),hasta:R.to.slice(0,7)}});return}
        draw(api);
      });}});
}
