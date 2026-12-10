// ---------- el piso contra la mesa (el dueño, 10/12/2026) ----------
// "¿Qué está vendiendo el resto del piso? ¿a qué hora? ¿cuáles son las diferencias con nosotros?" Entre tres capturas eligió la C:
// tres tarjetas, cada una contesta una pregunta con una frase. Solapa propia en el grupo la mesa, para toda la mesa.
// La regla (30/11 y 1/12/2026, repetida el 10/12): si el Sales Rep está registrado y activo en la mesa, la venta es nuestra (`team`);
// cualquier otro nombre es de otra mesa (`floor`, floor_sales) y no cuenta para la mesa en nada.
let psP='mes';
const PS_MIN=20; // con menos ventas del piso que esto, es una pista y lo dice
function psRange(){const t=todayS();return psP==='sem'?[weekStart(t),t]:[t.slice(0,8)+'01',t]}
const psIn=(f,a,b)=>f.date>=a&&f.date<=b&&!(typeof isArch==='function'&&isArch(f.brand));
const psHour=f=>{const h=parseInt(String(f.time||'').slice(0,2),10);return isNaN(h)?null:h};
function psCamps(list){const m=new Map();for(const f of list){const k=comboKey(f.aff,f.camp,f.country);const o=m.get(k)||{k,aff:f.aff,camp:f.camp,country:f.country,n:0};o.n++;m.set(k,o)}return m}
function psWin(list){const c={};let tot=0;for(const f of list){const h=psHour(f);if(h==null)continue;c[h]=(c[h]||0)+1;tot++}
  let best=null;for(let h=0;h<23;h++){const n=(c[h]||0)+(c[h+1]||0);if(n&&(!best||n>best.n))best={h,n}}
  const part=(a,b)=>tot?Math.round(100*Object.entries(c).filter(([h])=>+h>=a&&+h<b).reduce((s,[,n])=>s+n,0)/tot):0;
  return {tot,best,man:part(0,12),med:part(12,14),tar:part(14,24)}}
const psCampName=o=>`${o.aff?esc(String(o.aff))+' · ':''}${esc(camN(o.camp)||'sin campaña')} en ${esc(paisOf(o.country)||'sin país')}`;
const psRow=(txt,tag,p)=>`<div class="ps-row"><span class="grow">${txt}</span><span class="ps-tag${p?' p':''}">${tag}</span></div>`;
function psCalc(){const [a,b]=psRange(),M=team.filter(f=>psIn(f,a,b));
  // por las dudas: lo que es de alguien activo de la mesa, o ya está en las ventas de la mesa, no es del piso (floor_sales es compartida entre mesas)
  const mine=new Set(members.filter(m=>m.active).flatMap(m=>[norm(m.name||''),norm(m.crm_name||'')]).filter(Boolean)),got=new Set(team.map(f=>norm(f.brand)+'|'+norm(String(f.id))));
  const P=floor.filter(f=>psIn(f,a,b)&&!mine.has(norm(f.rep||''))&&!got.has(norm(f.brand)+'|'+norm(String(f.id))));
  const cm=psCamps(M),cp=psCamps(P),top=[...cp.values()].sort((x,y)=>y.n-x.n);
  const last=floor.reduce((d,f)=>f.date>d?f.date:d,'');
  return {a,b,M,P,cm,cp,top,wm:psWin(M),wp:psWin(P),last}}
function psHTML(){const S=psCalc(),{M,P,top,cm,cp,wm,wp}=S,per=psP==='sem'?'esta semana':'este mes';
  const bar=`<div class="lm-bar"><div class="seg ps-per">${[['sem','Esta semana'],['mes','Este mes']].map(([k,l])=>`<button type="button" class="${psP===k?'on':''}" data-psp="${k}">${l}</button>`).join('')}</div></div>`;
  const stale=!S.last||S.last<addDays(todayS(),-6);
  const warn=stale?`<p class="ps-warn">${ico('quest')}<span>${S.last?`La última venta del piso que vio vitalis es del ${dm(S.last)}.`:'Vitalis todavía no vio ventas del piso.'} ${isLeader()?'En la pestaña Transactions de la estación hay que sacar el filtro de mesa para que liste los depósitos de todo el piso.':'Avisale a tu team leader: la estación no está viendo el piso.'}</span></p>`:'';
  if(!P.length)return `${bar}${warn}<section class="card"><p class="p-sub bk-hint">Sin ventas del piso ${per}. La mesa lleva ${M.length} ${M.length===1?'FTD':'FTDs'}.</p></section>${psFoot()}`;
  const few=P.length<PS_MIN?`<p class="ps-warn">${ico('quest')}<span>Son pocas ventas del piso (${P.length}): tomalo como una pista.</span></p>`:'';
  // 1) qué vende
  const named=top.filter(o=>camN(o.camp)),say1=named.length?named.slice(0,2).map(psCampName).join(' y ')+'.':'Las ventas del piso no traen la campaña.';
  const c1=`<section class="card"><div class="card-h"><h3>¿Qué vende el piso?</h3></div><p class="ps-say keep">${say1}</p>
    ${top.slice(0,6).map(o=>`<div class="ps-row"><span class="grow keep"><b>${esc(String(o.aff||'')||'sin afiliador')} · ${esc(camN(o.camp)||'sin campaña')}</b> <span class="dim">· ${esc(paisOf(o.country)||'sin país')}</span></span><span class="ps-tag">la mesa ${(cm.get(o.k)||{n:0}).n}</span><span class="ps-tag p">el piso ${o.n}</span></div>`).join('')}</section>`;
  // 2) a qué hora
  const w=x=>x.best?`de ${x.best.h} a ${x.best.h+2} h`:'';
  const say2=wp.best?`El piso vende más ${w(wp)}.${wm.best?` La mesa, ${w(wm)}.`:''}`:'Las ventas del piso no traen la hora.';
  const c2=`<section class="card"><div class="card-h"><h3>¿a qué hora?</h3></div><p class="ps-say">${say2}</p>
    ${wm.tot&&wp.tot?`<div class="ps-bars">${[['mañana','man'],['mediodía','med'],['tarde','tar']].map(([l,k])=>`<div class="ps-b"><span class="dim">${l}</span><span class="grow"><i style="width:${wm[k]}%"></i><i class="p" style="width:${wp[k]}%"></i></span><span class="ps-pc">${wm[k]}% · ${wp[k]}%</span></div>`).join('')}</div>
    <div class="ps-leg"><span><i></i>la mesa</span><span><i class="p"></i>el resto del piso</span></div>`:''}</section>`;
  // 3) diferencias
  const rows=[];
  for(const o of top.filter(o=>o.n>=2&&camN(o.camp)&&!cm.get(o.k)).slice(0,2))rows.push(psRow(`El piso vende <b class="keep">${psCampName(o)}</b> y la mesa no`,`${o.n} a 0`,1));
  for(const o of [...cm.values()].filter(o=>o.n>=2&&camN(o.camp)&&!cp.get(o.k)).sort((x,y)=>y.n-x.n).slice(0,2))rows.push(psRow(`La mesa vende <b class="keep">${psCampName(o)}</b> y el piso no`,`${o.n} a 0`));
  const vm=new Set(M.map(f=>f.uid)).size,vp=new Set(P.map(f=>norm(f.rep||'')).filter(Boolean)).size,noRep=P.some(f=>!f.rep),f1=n=>(Math.round(n*10)/10).toString().replace('.',',');
  if(vm&&vp&&!noRep){const a=M.length/vm,b=P.length/vp;rows.push(psRow(`Por vendedor que vendió: la mesa ${f1(a)}, el piso ${f1(b)}`,`${vm} y ${vp} ${vp===1?'vendedor':'vendedores'}`,b>a))}
  const lm=M.length?Math.round(100*M.filter(isLate).length/M.length):0,lp=Math.round(100*P.filter(isLate).length/P.length);
  if(M.length)rows.push(psRow(`Lates: la mesa ${lm}% de sus ventas, el piso ${lp}%`,`${lm}% y ${lp}%`,lp>lm));
  if(wm.tot&&wp.tot&&Math.abs(wp.tar-wm.tar)>=15)rows.push(psRow(wp.tar>wm.tar?'a la tarde el piso vende más que la mesa':'a la tarde la mesa vende más que el piso',`${wm.tar}% y ${wp.tar}%`,wp.tar>wm.tar));
  const c3=`<section class="card"><div class="card-h"><h3>¿En qué nos diferenciamos?</h3></div><p class="ps-say">La mesa ${M.length} ${M.length===1?'FTD':'FTDs'}, el resto del piso ${P.length}.</p>${rows.join('')}</section>`;
  return `${bar}${warn}${few}<div class="ps-three">${c1}${c2}${c3}</div>${psFoot()}`}
const psFoot=()=>`<p class="ps-foot">El piso son los depósitos de vendedores que no están en ${esc(teamInfo&&teamInfo.name||'la mesa')}. No cuentan para la mesa. Lo lee la estación, solo mirando la lista de Transactions.</p>`;
V.piso={
  build(){$('#psBody').addEventListener('click',e=>{const b=e.target.closest('[data-psp]');if(b){psP=b.dataset.psp;this.render()}})},
  render(){$('#psBody').innerHTML=psHTML()},
};
