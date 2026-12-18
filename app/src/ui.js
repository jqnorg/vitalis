
/* ============================================================
   UI base: avisos, ventanas, tooltip, gráficos, navegación
   ============================================================ */
function toast(html,kind='ok',o={}){
  const box=$('#toasts');
  if(o.key){const ex=box.querySelector(`[data-key="${o.key}"]`);if(ex)ex.remove()}
  const t=document.createElement('div');t.className='toast '+kind;if(o.key)t.dataset.key=o.key;t.setAttribute('role',kind==='alert'||kind==='err'?'alert':'status');if(o.sticky)t.dataset.sticky=1;
  const m=document.createElement('div');m.className='tm';m.innerHTML=html;t.appendChild(m);
  let gone=false;const close=()=>{if(gone)return;gone=true;t.classList.add('out');setTimeout(()=>t.remove(),180)};
  if(o.actions&&o.actions.length){
    const a=document.createElement('div');a.className='ta';
    for(const x of o.actions){const b=document.createElement('button');b.type='button';b.className='btn sm';b.textContent=x.l;b.onclick=()=>{close();x.fn&&x.fn()};a.appendChild(b)}
    t.appendChild(a);
  }
  const xb=document.createElement('button');xb.className='tx';xb.type='button';xb.textContent='✕';xb.title='Cerrar';xb.onclick=close;t.appendChild(xb);
  box.appendChild(t);
  if(!o.sticky)setTimeout(close,o.ms||(kind==='err'?7000:kind==='warn'?6000:4200));
  const all=[...box.children].filter(x=>!x.classList.contains('alert')&&!x.classList.contains('imp')&&!x.dataset.sticky&&!x.classList.contains('t-all'));while(all.length>3)all.shift().remove(); // los urgentes, importantes y fijos no se pierden
  toastAll();
  return {close,el:t,set:h=>{m.innerHTML=h}};
}
// con muchos avisos a la vez: los más viejos se apilan (se ven al pasar el mouse) y arriba "cerrar los N avisos"
function toastAll(){
  const box=$('#toasts');if(!box)return;const ts=[...box.children].filter(x=>x.classList.contains('toast')&&!x.classList.contains('out'));
  let b=box.querySelector('.t-all');
  if(ts.length<4){if(b)b.remove();box.classList.remove('many');return}
  box.classList.add('many');
  if(!b){b=document.createElement('button');b.type='button';b.className='t-all';b.dataset.ic='0';b.onclick=()=>{for(const x of [...box.querySelectorAll('.toast')]){x.classList.add('out');setTimeout(()=>x.remove(),180)}b.remove();box.classList.remove('many')};box.prepend(b)}
  b.textContent=`cerrar los ${ts.length} avisos`;
}
new MutationObserver(()=>toastAll()).observe(document.getElementById('toasts')||document.body,{childList:true});

let modals=[];
function modal({title,body,actions=[],onOpen,onClose,wide,ruta}){ // ruta: la ventana tiene dirección (rutas.js)
  try{hotPop(false)}catch(e){} // la lista del 🔥 no queda arriba de una ventana
  const ov=document.createElement('div');ov.className='ov';
  const box=document.createElement('div');box.className='mbox'+(wide?' wide':'');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
  box.innerHTML=`<div class="mh"><span class="mt">${title}</span><button type="button" class="tx" data-x aria-label="Cerrar">✕</button></div><div class="mb"></div><div class="mf"></div>`;
  const mb=box.querySelector('.mb'),mf=box.querySelector('.mf');
  if(typeof body==='string')mb.innerHTML=body;else if(body)mb.appendChild(body);
  const prevFocus=document.activeElement;
  let closed=false;
  const api={box,mb,mf,ruta,close(){if(closed)return;closed=true;ov.remove();modals=modals.filter(x=>x!==api);onClose&&onClose();rutaSoon();try{prevFocus&&prevFocus.focus&&prevFocus.focus()}catch(e){}},q:s=>box.querySelector(s)};
  for(const a of actions){
    const b=document.createElement('button');b.type='button';b.className='btn'+(a.cls?' '+a.cls:'');b.textContent=a.l;if(a.id)b.id=a.id;
    b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{const r=a.fn?await a.fn(api,b):undefined;if(r!==false)api.close()}finally{b.disabled=false}};
    mf.appendChild(b);
  }
  box.querySelector('[data-x]').onclick=api.close;
  if(ruta&&!(ruta&&ruta.ayuda)&&typeof shareModal==='function'&&!isDirector()){ // una ventana con dirección se comparte en el chat (share.js)
    const sb_=document.createElement('button');sb_.type='button';sb_.className='tx sh-m';sb_.title='Compartir en el chat';sb_.setAttribute('aria-label','Compartir en el chat');sb_.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-share"/></svg>';
    sb_.onclick=()=>shareModal(mb,{bare:true,title:box.querySelector('.mt').textContent+((mb.querySelector('.pf-h h2')||{}).textContent?' de '+mb.querySelector('.pf-h h2').textContent:'')});
    box.querySelector('[data-x]').before(sb_);
  }
  let downOnOv=false;
  ov.addEventListener('mousedown',e=>{downOnOv=e.target===ov});
  ov.addEventListener('click',e=>{if(e.target===ov&&downOnOv)api.close()});
  box.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();api.close()}
    else if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!['TEXTAREA','BUTTON','A'].includes(e.target.tagName)){const p=mf.querySelector('.pri');if(p){e.preventDefault();p.click()}}
  });
  ov.appendChild(box);document.body.appendChild(ov);modals.push(api);if(ruta)rutaSoon();
  onOpen&&onOpen(api);
  setTimeout(()=>{ // el primer campo que se pueda usar (los plegados no toman el foco); si no hay, el botón principal
    for(const f of [box.querySelector('[autofocus]'),...box.querySelectorAll('.mb input:not([type=hidden]),.mb select,.mb textarea'),mf.querySelector('.pri')]){if(!f)continue;f.focus();if(document.activeElement===f)break}
    if(!closed&&!box.contains(document.activeElement)){box.tabIndex=-1;try{box.focus({preventScroll:true})}catch(e){}}},0); // una ventana sin campos ni botón principal (un perfil): el foco entra igual, así Escape la cierra
  return api;
}
function confirmar(title,html,okL='confirmar',danger){
  return new Promise(res=>{let ok=false;
    modal({title,body:`<p class="mp">${html}</p>`,actions:[{l:'cancelar'},{l:okL,cls:'pri'+(danger?' danger':''),fn:()=>{ok=true}}],onClose:()=>res(ok)});
  });
}

const tip=$('#tip');
function hideTip(){tip.hidden=true}
function showTip(x,y,title,rows){
  tip.textContent='';
  const t=document.createElement('div');t.className='tt';t.textContent=title;tip.appendChild(t);
  for(const r of rows){
    const d=document.createElement('div');d.className='tr';
    if(r.key){const k=document.createElement('i');k.className='key';k.style.background=r.key;d.appendChild(k)}
    const v=document.createElement('span');v.className='val';v.textContent=r.v;d.appendChild(v);
    const l=document.createElement('span');l.className='lab';l.textContent=r.l;d.appendChild(l);
    tip.appendChild(d);
  }
  tip.hidden=false;
  const w=tip.offsetWidth,h=tip.offsetHeight;
  let left=x+14,top=y-h-10;
  if(left+w>innerWidth-8)left=x-w-14;if(top<8)top=y+16;
  tip.style.left=left+'px';tip.style.top=top+'px';
}

/* gráfico de columnas: a (new / horas) y b (late) apiladas, línea de referencia opcional */
function niceStep(v){const p=Math.pow(10,Math.floor(Math.log10(v||1))),n=v/p;return (n<=1?1:n<=2?2:n<=5?5:10)*p}
function colPath(x,y,w,h,r){
  if(h<=0)return '';r=Math.min(r,h,w/2);
  return `M${x},${y+h}V${y+r}A${r},${r} 0 0 1 ${x+r},${y}H${x+w-r}A${r},${r} 0 0 1 ${x+w},${y+r}V${y+h}Z`;
}
function colChart(el,data,o={}){
  el.textContent='';hideTip();
  if(!data.length||!data.some(d=>d.a+d.b>0)){el.innerHTML=`<div class="p-empty">${esc(o.empty||'Sin datos.')}</div>`;return}
  const W=Math.max(300,el.clientWidth||800),H=o.h||220,m={t:24,r:8,b:30,l:38},iw=W-m.l-m.r,ih=H-m.t-m.b;
  const max=Math.max(1e-9,...data.map(d=>d.a+d.b),o.ref||0,o.minTop||0),st=o.int?Math.max(1,niceStep(max/4)):niceStep(max/4),top=Math.ceil(max/st-1e-9)*st;
  const y=v=>m.t+ih-(v/top)*ih,band=iw/data.length,bw=Math.max(3,Math.min(26,band*.62));
  const fmt=o.fmt||(v=>String(v));
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width',W);svg.setAttribute('height',H);svg.setAttribute('role','img');svg.setAttribute('aria-label',o.label||'gráfico');
  const grid=getComputedStyle(document.body).getPropertyValue('--dim').trim()||'#5b685f';
  let s='';
  for(let v=0;v<=top+1e-9;v+=st){
    s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${grid}" stroke-opacity="${v?0.18:0.45}" stroke-width="1" shape-rendering="crispEdges"/>`;
    s+=`<text x="${m.l-8}" y="${y(v)+3.5}" text-anchor="end" font-size="11" fill="${grid}" style="font-variant-numeric:tabular-nums">${esc(o.fmtY?o.fmtY(v):nf(v,st<1?1:0))}</text>`;
  }
  const lblEvery=o.every||(band>=30?1:band>=16?2:band>=9?3:6),capAll=band>=(o.capMin||22),tot=data.map(d=>d.a+d.b),mx=Math.max(...tot),maxI=tot.indexOf(mx);
  data.forEach((d,i)=>{
    const x=m.l+i*band+(band-bw)/2,hA=d.a/top*ih,hB=d.b/top*ih,gap=d.a&&d.b?2:0;
    let g=`<g class="col" data-i="${i}">`;
    if(d.a)g+=`<path d="${d.b?`M${x},${y(0)}V${y(0)-hA}H${x+bw}V${y(0)}Z`:colPath(x,y(0)-hA,bw,hA,4)}" style="fill:${d.ca||'var(--s1)'}"/>`;
    if(d.b)g+=`<path d="${colPath(x,y(0)-hA-gap-hB,bw,hB,4)}" style="fill:${o.cb||'var(--s2)'}"/>`;
    s+=g+'</g>';
    const v=d.a+d.b;
    if(v&&(capAll||i===maxI||(o.capLast!==false&&i===data.length-1)))s+=`<text x="${x+bw/2}" y="${y(v)-gap-5}" text-anchor="middle" font-size="11" style="fill:var(--fg);font-variant-numeric:tabular-nums">${esc(fmt(v))}</text>`;
    if(i%lblEvery===0||i===data.length-1)s+=`<text x="${m.l+i*band+band/2}" y="${H-m.b+15}" text-anchor="middle" font-size="11" fill="${d.labC||grid}">${esc(d.lab)}</text>`;
  });
  if(o.ref){s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(o.ref)}" y2="${y(o.ref)}" style="stroke:var(--fg)" stroke-opacity=".6" stroke-dasharray="4 4" stroke-width="1" shape-rendering="crispEdges"/>`;
    if(o.refLab)s+=`<text x="${W-m.r}" y="${y(o.ref)-5}" text-anchor="end" font-size="11" style="fill:var(--fg)" fill-opacity=".8">${esc(o.refLab)}</text>`}
  svg.innerHTML=s;el.appendChild(svg);
  const cols=[...svg.querySelectorAll('.col')];let hot=-1;
  svg.addEventListener('pointermove',e=>{
    const r=svg.getBoundingClientRect(),i=Math.floor((e.clientX-r.left-m.l)/band);
    if(i<0||i>=data.length){hideTip();return}
    if(i!==hot){if(hot>=0&&cols[hot])cols[hot].classList.remove('hot');hot=i;cols[i]&&cols[i].classList.add('hot')}
    const t=o.tip(data[i]);showTip(e.clientX,e.clientY,t.title,t.rows);
  });
  svg.addEventListener('pointerleave',()=>{hideTip();if(hot>=0&&cols[hot])cols[hot].classList.remove('hot');hot=-1});
}

/* ---------- navegación ---------- */
const VIEWS=['gerencia','home','inicio','historial','analisis','banking','bkprocs','bkbancos','legal','cuest','kb','ventas','clientes','lamesa','agenda','turnos','sueldo','snippets','chat','social','config','equipo','tareas','filtrar','amigo'];
// el piso, filtros y el radar eran solapas: desde el 17/12/2026 son bloques de "qué filtrar" (docs/claude/equipo.md); el nombre viejo sigue llevando ahí (buscador, links guardados)
const VIEW_OLD={piso:'piso',filtros:'copiar',radar:'cuando'};
let cur='home';
const V={}; // vistas: {build(), render()}
// el menú: pocas secciones; las que tienen varias partes, con solapas arriba (recuerda la última que usaste)
function cliBadge(){const c=$('#nbCli');if(c){c.textContent=curCl?curCl.id:'';c.title=curCl?'Lead actual: '+(curCl.name||curCl.id):''}} // el cliente actual, en el botón del menú
// el menú (4/12/2026): arriba, la fila de tres botones como la de Hack The Box: home · yo (al team leader "por agente") · la mesa; debajo tu estado (sideMe) y la lista: agenda · tareas · chat | banking · docs · knowledgebase · cuestionario (grupos separados por una línea).
// Turnos y sueldo son solapas de "yo" desde el 17/12/2026 (compactar pestañas, docs/claude/yo.md)
const GROUPS=[
  {g:'home',views:['home']}, // lo de hoy, tuyo y de la mesa: el turno, ayer, la mesa hoy y, para team leader/admin, el Manager
  {g:'agenda',views:['agenda']},
  {g:'tareas',views:['tareas']},
  {g:'chat',views:['chat','social'],tabs:['chat','mate y toques']},
  {g:'amigo',views:['amigo']}, // amigo invisible (8/12/2026): aparece en diciembre (amigo.js, aiVisible)
  {g:'rend',views:['inicio','historial','turnos','analisis','sueldo'],tabs:['resumen','ventas','turnos','la semana','sueldo']}, // "yo" es la ficha (17/12/2026): resumen (inicio) · ventas (historial) · turnos · la semana (análisis) · sueldo; qué solapas hay lo dice yoTabs()
  // equipo (17/12/2026, el dueño eligió "A · tres solapas"): la mesa · qué filtrar · gestión (team leader y admin). Ventas y leads se abren desde la mesa y gerencia desde gestión
  // (sub: páginas sin solapa propia; queda marcada la solapa de la que cuelgan). El piso, filtros y el radar son bloques de "qué filtrar" (VIEW_OLD).
  {g:'mesa',views:['lamesa','filtrar','equipo','ventas','clientes','gerencia'],tabs:['la mesa','qué filtrar','gestión','ventas','leads','gerencia'],sub:{ventas:'lamesa',clientes:'lamesa',gerencia:'equipo'},def:'lamesa'},
  {g:'banking',views:['banking','bkprocs','bkbancos'],tabs:['¿cómo paga el lead?','procesadores','bancos'],def:'banking'},
  {g:'legal',views:['legal']}, // docs (antes "legalizar"): legalizar la cuenta, qué POI y POR sirven (1/12/2026)
  {g:'kb',views:['kb']},
  {g:'cuest',views:['cuest']}, // utilidades → cuestionario: el simulador del cuestionario de la plataforma (2/12/2026)
  {g:'gerencia',views:['gerencia']}, // el director solo ve esto (su botón propio)
  {g:'ajustes',views:['config','snippets'],tabs:['ajustes','snippets']},
];
// lo del menú que depende del rol: Equipo y el Manager (team leader y admin); el team leader no tiene Cliente (no tiene clientes)
function navRoles(){$('#navGer').hidden=!isDirector();document.body.classList.toggle('dir',isDirector());$('#navMesa').dataset.v='lamesa';$('#navSueldo').hidden=tlView();const r=$('#navRend');if(r){r.querySelector('.nm').textContent=tlView()?'agentes':'yo';r.title=tlView()?'Agentes: la ficha de cada uno, sus ventas y su semana':'Yo: tu resumen, tus ventas, tus turnos, tu semana y tu sueldo'}}
const groupOf=v=>GROUPS.find(G=>G.views.includes(v))||GROUPS[0];
let lastTab=local.get('tabs',{});
function goGroup(g){const G=GROUPS.find(x=>x.g===g);if(!G)return;const v=lastTab[g];go(G.views.includes(v)&&!(G.sub&&G.sub[v])?v:G.def||G.views[0])}
// "yo" es la ficha (el dueño, 17/12/2026, eligió la A entre tres capturas: solapas; y sueldo como solapa): una sola página para "cómo vengo".
// yo.uid = de quién se mira (el agente, siempre él; team leader y admin eligen arriba, en #yoWho); yo.mesa = "toda la mesa" en la semana;
// yo.st = el período de la ficha (día · semana · mes), que las otras solapas siguen (yoSync)
const yo={uid:'',mesa:true,st:{per:'mes',ref:'',t:'resumen'},moved:false,synced:{}};
const yoGente=()=>members.filter(m=>m.id!==me&&m.role!=='director'&&(m.active||team.some(f=>f.uid===m.id)));
function yoUid(){ // sin elegir (yo.uid vacío): yo, o el primero de la mesa para el team leader, que no vende
  if(!isLeader())return me;
  const g=yoGente();
  if(yo.uid&&(yo.uid===me||g.some(m=>m.id===yo.uid)))return yo.uid;
  return tlView()&&g.length?g[0].id:me;
}
// qué solapas hay: lo mío, todas (el team leader no tiene sueldo ni ventas propias); de otro, lo que se analiza (sus turnos, agenda, leads y tareas van plegados en el resumen)
function yoTabs(){const u=yoUid();return u!==me?['inicio','historial','analisis']:tlView()?['inicio','turnos']:['inicio','historial','turnos','analisis','sueldo']}
// llegar directo a una solapa que es solo de uno (turnos, sueldo) cambia a "vos"; a una que el team leader no tiene, al primero de la mesa
function yoFit(v){
  if(!isLeader())return;
  if(v==='turnos'||v==='sueldo')yo.uid=me;
  else if((v==='historial'||v==='analisis')&&tlView()&&yoUid()===me){const g=yoGente();if(g.length)yo.uid=g[0].id;if(v==='analisis')yo.mesa=true} // la semana, sin elegir a nadie: toda la mesa
}
function yoPick(id){
  if(id==='mesa')yo.mesa=true;else{yo.uid=id;yo.mesa=false}
  if(typeof hiOpen!=='undefined')hiOpen={}; // los meses abiertos eran de otro
  go(yoTabs().includes(cur)?cur:'inicio');
}
// las otras solapas siguen a quien se eligió y, si se movió el período en el resumen, también al período
function yoSync(v){
  const u=yoUid(),lead=isLeader();
  if(typeof hiWho!=='undefined')hiWho=u===me?'me':u;
  if(typeof anWho!=='undefined')anWho=lead?yoAn():me;
  if(!yo.moved||!yo.st.ref)return;
  const k=yo.st.per+yo.st.ref;if(yo.synced[v]===k)return;yo.synced[v]=k; // solo cuando el período del resumen cambió: lo que se movió después en esa solapa se respeta
  const ref=yo.st.ref,ym=ref.slice(0,7),te=todayS();
  if(v==='sueldo'&&typeof suYm!=='undefined')suYm=ym;
  if(v==='turnos'&&typeof tuPer!=='undefined'){if(ym!==te.slice(0,7)){tuYm=ym}else{tuYm='';tuPer=yo.st.per==='dia'&&ref===te?'hoy':yo.st.per==='sem'?(weekStart(ref)===weekStart(te)?'semana':weekStart(ref)===addDays(weekStart(te),-7)?'semanaP':'mes'):'mes'}}
  if(v==='analisis'&&typeof anWk!=='undefined'){const lim=weekStart(te),w=weekStart(ref);anWk=w>lim?lim:w<addDays(lim,-35)?addDays(lim,-35):w}
}
// la semana solo tiene a los que venden (anAgents): si el elegido no está ahí, es toda la mesa
const yoAn=()=>{const u=yoUid();return yo.mesa||typeof anAgents!=='function'||!anAgents().some(m=>m.id===u)?'mesa':u};
function yoWhoDraw(G,v){
  const el=$('#yoWho');if(!el)return;
  const on=G.g==='rend'&&isLeader()&&!isDirector();el.hidden=!on;if(!on){el.innerHTML='';return}
  const mesa=v==='analisis',an=mesa?yoAn():'',u=mesa?an:yoUid(),ag=mesa&&typeof anAgents==='function'?new Set(anAgents().map(m=>m.id)):null;
  const chip=(id,name,sel,extra)=>`<button type="button" data-yo="${esc(id)}" class="${sel?'on':''}" aria-pressed="${sel}">${name?avatar(name):''}<span>${extra||esc(name)}</span></button>`;
  const yoChip=ag&&!ag.has(me)?'':chip(me,memberName(me),u===me,'vos');
  el.innerHTML=(mesa?chip('mesa','',an==='mesa','toda la mesa'):'')+(tlView()?'':yoChip)+yoGente().filter(m=>!ag||ag.has(m.id)).map(m=>chip(m.id,m.name,u===m.id,esc(m.name)+(m.active?'':' (desvinculado)'))).join('')+(tlView()?yoChip:'');
}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('#yoWho [data-yo]');if(b)yoPick(b.dataset.yo)});
function go(v,opts){
  pass++;
  if(v==='campanas'){lmVer='camp';v='filtrar'} // las campañas viven en "qué filtrar" (17/12/2026; antes, en la mesa)
  if(Object.hasOwn(VIEW_OLD,v)){opts=Object.assign({sec:VIEW_OLD[v]},opts);v='filtrar'} // el piso, filtros y el radar: su bloque de "qué filtrar"
  if(v==='trafico'){lmP={k:'dia',d:trDay||ayerDate()};v='lamesa'}
  if(!VIEWS.includes(v)||(v==='equipo'&&!isLeader())||(v==='gerencia'&&!isMgmt()))v=VIEWS.includes(v)&&v!=='gerencia'?'ventas':'home';
  if(v==='callman')v='home'; // el Manager vive en home
  if(isDirector()&&v!=='gerencia'&&v!=='config')v='gerencia'; // el director solo ve Gerencia (y sus Ajustes)
  if(v==='clientes'&&!isLeader())v='lamesa'; // la solapa Clientes es del team leader (y el admin)
  if(v!=='chat'&&typeof chatPadOff==='function')chatPadOff(); // el teclado del PIN del chat no se queda escuchando en otra sección
  if(v!=='amigo'&&typeof aiHide==='function')aiHide(); // a quién le regalás se vuelve a esconder
  if(groupOf(v).g==='rend'&&VIEWS.includes(v)){yoFit(v);if(!yoTabs().includes(v))v='inicio';yoSync(v)} // "yo": cada solapa, de quien se eligió
  cur=v;hideTip();document.body.dataset.view=v;
  $$('.view').forEach(s=>s.hidden=s.id!=='v-'+v);
  const G=groupOf(v),tabOn=G.sub&&G.sub[v]||v;lastTab[G.g]=tabOn;local.set('tabs',lastTab);
  $$('#nav [data-g]').forEach(b=>{const on=b.dataset.g===G.g;b.classList.toggle('on',on);if(on){b.dataset.v=v;b.setAttribute('aria-current','page')}else b.removeAttribute('aria-current')});
  {const a=$('#navAjustes');if(a)a.classList.toggle('on',G.g==='ajustes')}
  const sn=$('#subnav'),tabs=isDirector()?[]:G.views.filter(x=>!(G.sub&&G.sub[x])&&((x!=='equipo'&&x!=='clientes')||isLeader())&&(x!=='gerencia'||isMgmt())&&(G.g!=='rend'||yoTabs().includes(x)));sn.hidden=tabs.length<2;
  yoWhoDraw(G,v);
  sn.innerHTML=tabs.length<2?'':tabs.map((x,i)=>`<button type="button" role="tab" data-tab="${x}" aria-selected="${x===tabOn}"${x===tabOn?' class="on"':''}>${esc(G.tabs[G.views.indexOf(x)])}</button>${x===tabOn&&tabOn!==v?`<span class="sn-sub">› ${esc(G.tabs[G.views.indexOf(v)])}</span>`:''}`).join(''); // en una página que cuelga de una solapa: la solapa marcada y "› ventas" pegado a ella; tocar la solapa vuelve
  rutaGo(v); // la dirección (rutas.js)
  $('#main').scrollTop=0;stuckSync();
  if(ready){V[v].render(opts||{});hoyBand();hotPill();lowerize($('#main'));iconize($('#main'))}
}
// tu cuenta, abajo del menú: tocar tu nombre abre ajustes · ayuda · salir (el dueño eligió "menú al tocar", 4/12/2026); se cierra al elegir, al tocar afuera o con Esc
function mePop(open){const p=$('#mePop'),b=$('#sMe');if(!p||!b)return;const o=open==null?p.hidden:open;if(!o&&p.hidden)return;p.hidden=!o;b.setAttribute('aria-expanded',String(o));b.classList.toggle('open',o)}
document.addEventListener('click',e=>{const t=e.target;if(!t.closest)return;if(t.closest('#sMe')){mePop();return}if(!t.closest('#mePop')||t.closest('#mePop button'))setTimeout(()=>mePop(false),0)},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')mePop(false)});
// el selector de partes (y el de home) queda pegado arriba al bajar: con .stuck lleva el fondo de la página de lado a lado (lo que pasa por detrás no se ve)
function stuckSync(){const m=$('#main');if(!m)return;const top=m.getBoundingClientRect().top+parseFloat(getComputedStyle(m).paddingTop||0)+2;
  for(const el of document.querySelectorAll('#subnav,.hm-sel')){if(!el.offsetParent){el.classList.remove('stuck');continue}el.classList.toggle('stuck',m.scrollTop>4&&el.getBoundingClientRect().top<=top)}}
{let raf=0;const m=document.getElementById('main');if(m)m.addEventListener('scroll',()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;stuckSync()})},{passive:true})}
// todo en minúscula salvo las siglas (el dueño, 27/11/2026): baja las palabras que empiezan con mayúscula seguida de minúscula ("Marcar entrada" → "marcar entrada");
// lo que es todo mayúsculas (FTD, CR, RMO, ID, USD, FB-01, PIN) queda. No toca lo que escribe la gente: chat, snippets, guías, comentarios, campos.
// **Los nombres propios quedan con su mayúscula** (el dueño, 1/12/2026: "los nombres de personas y entidades y otras cosas importantes deberían tener sus
// correspondientes mayúsculas"): en castellano una mayúscula en medio de la frase es un nombre propio y queda; al principio de un texto o de una frase baja,
// salvo que ahí empiece un nombre conocido (properNames: la gente de la mesa, países, bancos, empresas, procesadores, afiliadores, campañas, marcas).
// Los status del CRM y los nombres de las secciones bajan siempre (LOW_ALWAYS: "en New" → "en new", como pidió el dueño el 27/11).
const LOW_SKIP='input,textarea,select,option,datalist,[contenteditable],pre,code,.ch-m,.ch-pv,.sn .bd,.kb-body,.kb-edmain,.chc-b,.fi-cm,.keep,script,style';
const LOW_RE=/(^|[^\p{L}\p{N}])(\p{Lu})(\p{Ll}+)/gu;
const LOW_ALWAYS=new Set(['New','Talking','Nuevo','Hablando','Vitalis','Home','Inicio','Rendimiento','Turnos','Agenda','Sueldo','Equipo','Gerencia','Ventas','Clientes','Filtros','Radar','Campañas','Tareas','Chat','Banking','Docs','Knowledgebase','Ajustes','Manager','Historial','Análisis','Tráfico','Procesadores','Bancos','Análisis','Social','Cliente','Turno','Quality','Procesador']);
const LOW_BRANDS=['Novara','Trade24Seven','Omega','Gizat','Voiso','VoiceSpin','MicroSIP','SquareTalk','WhatsApp','Telegram','Google','Chrome','Windows','Excel','Supabase','Khipu','Servipag','ClaveÚnica','Sinpe','SINPE Móvil','Yappy','Plin','Almendra','Bre-B','Bancolombia','Davivienda','DaviPlata','Daviplata'];
let pnIdx=null,pnSig='';
const PN_NO=new Set(['Otro','Otra','Otros','Sin','Todos','Todas','Ninguno']);
const PN_GEN=/^(tarjetas?|transferencias?|efectivo|dep[oó]sitos?|d[eé]bito|cr[eé]dito|banco|billetera|cuenta|pago|card|bank|wallet)\b/i; // un método que se llama "Tarjeta de crédito" no es un nombre propio
function properNames(){ // primera palabra → nombres conocidos que empiezan así (de más largo a más corto); se rehace cuando cambia lo cargado
  let sig='';try{sig=[members.length,typeof pisoPpl!=='undefined'&&pisoPpl?pisoPpl.at:0,team.length,floor.length,teamInfo&&teamInfo.name,typeof crm!=='undefined'&&crm.rows?crm.rows.size:0,typeof bk!=='undefined'?(bk.banks||[]).length+'/'+(bk.procs||[]).length+'/'+(bk.methods||[]).length+'/'+(bk.procs||[]).map(p=>p.name).join(',').length+'/'+(bk.folders||[]).map(f=>f.name).join(','):0,typeof gerTeams!=='undefined'&&gerTeams?gerTeams.length:0,typeof roster!=='undefined'&&roster?JSON.stringify(roster).length:0,typeof lgDbAt!=='undefined'?lgDbAt:0].join('|')}catch(e){}
  if(pnIdx&&sig===pnSig)return pnIdx;
  const S=new Set(),add=x=>{x=String(x||'').replace(/\s*\(.*\)\s*$/,'').trim();if(x&&x.length<=60&&/\p{Lu}\p{Ll}/u.test(x)&&!PN_NO.has(x))S.add(x)};
  try{
    LOW_BRANDS.forEach(add);
    for(const m of members||[]){add(m.name);add(m.crm_name);const f=String(m.name||'').split(' ')[0];if(f.length>=3)add(f)} // también el nombre solo: "Sofía, felicitaciones"
    if(typeof pisoPpl!=='undefined'&&pisoPpl){for(const u in pisoPpl.p){const n=pisoPpl.p[u].name;add(n);const f=String(n||'').split(' ')[0];if(f.length>=3)add(f)}for(const t in pisoPpl.t)add(pisoPpl.t[t].name)} // la gente y las mesas de todo el piso (se les escribe en privado)
    if(teamInfo)add(teamInfo.name);
    if(typeof gerTeams!=='undefined')for(const t of gerTeams||[])add(t.name);
    if(typeof roster!=='undefined'&&roster){add(roster.team);for(const x of roster.people||[])add(x.name);for(const x of roster.teams||[])add(x.name)}
    if(typeof PAISES!=='undefined')PAISES.forEach(add);
    if(typeof LG_PAISES!=='undefined')LG_PAISES.forEach(x=>add(x[0]));
    ['Brasil','Argentina','Uruguay','Ecuador','Venezuela','Bolivia','Paraguay','Honduras','Nicaragua','El Salvador','República Dominicana','España','Estados Unidos'].forEach(add);
    if(typeof bk!=='undefined'){for(const b of bk.banks||[])add(b.name);for(const p of bk.procs||[])add(p.name);for(const m of bk.methods||[])if(!PN_GEN.test(m.name))add(m.name);for(const f of bk.folders||[])add(f.name)} // procesadores, sub-procesadores, métodos y carpetas, tal cual se crearon
    if(typeof LG_EMP!=='undefined')for(const p in LG_EMP)for(const d in LG_EMP[p])for(const e of LG_EMP[p][d])add(e.n);
    if(typeof lgDb!=='undefined')for(const p in lgDb){const E=(lgDb[p]||{}).emp||{};for(const d in E)for(const e of E[d]||[])add(e&&e.n)}
    for(const f of team||[])add(f.aff),add(f.camp);
    for(const f of floor||[])add(f.aff),add(f.camp),add(f.rep);
    if(typeof crm!=='undefined'&&crm.rows)for(const r of crm.rows.values())add(r.aff),add(r.camp),add(r.agent);
  }catch(e){}
  // la clave es la palabra como la encuentra LOW_RE (mayúscula + minúsculas): "PayPros" → "Pay" (antes "PayPros" y quedaba "payPros")
  const I=new Map();for(const x of S){const m=x.match(/^\p{Lu}\p{Ll}+/u);if(!m)continue;const w=m[0];if(!I.has(w))I.set(w,[]);I.get(w).push(x)}
  for(const l of I.values())l.sort((a,b)=>b.length-a.length);
  pnIdx=I;pnSig=sig;return I;
}
const LOW_START=/(?:^|[.!?:→·•|+−"“«]|\s[-–—]\s)[\s"“'«(\[¿¡\d.)+−\-–—]*$/u; // principio del texto o de una frase, una opción numerada, "+ algo", algo entre comillas
function lowText(v){
  if(!/\p{Lu}\p{Ll}/u.test(v))return v;
  const I=properNames();let keep=-1;
  return v.replace(LOW_RE,(m,a,b,c,off)=>{
    const at=off+a.length,w=b+c;
    if(at<keep)return m; // adentro de un nombre conocido
    const L=I.get(w);if(L)for(const x of L)if(v.startsWith(x,at)&&!/[\p{L}\p{N}]/u.test(v.charAt(at+x.length)||' ')){keep=at+x.length;return m} // un nombre conocido: queda entero
    if(LOW_ALWAYS.has(w))return a+b.toLowerCase()+c;
    if(!LOW_START.test(v.slice(0,at)))return m; // en medio de la frase: nombre propio
    return a+b.toLowerCase()+c;
  });
}
function lowerize(root){
  if(!root)return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentElement;return p&&!p.closest(LOW_SKIP)&&/\p{Lu}\p{Ll}/u.test(n.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT}});
  const l=[];while(w.nextNode())l.push(w.currentNode);
  for(const n of l){const v=lowText(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v}
  for(const el of root.querySelectorAll?root.querySelectorAll('[title],[placeholder],[aria-label]'):[])for(const at of ['title','placeholder','aria-label']){const v=el.getAttribute(at);if(v&&/\p{Lu}\p{Ll}/u.test(v)&&!el.closest(LOW_SKIP))el.setAttribute(at,lowText(v))}
}
// íconos en toda la app (el dueño, 1/12/2026: "quiero implementar lo de los íconos en toda la webapp"): un círculo suave con el ícono de trazo
// delante del título de cada tarjeta (.card-h h3), elegido por las palabras del título (ICONS, sin acentos);
// IC_MODE 'B' también en los botones por lo que dicen (ICONS_BTN). Lo hace iconize() en cada go y con el mismo MutationObserver.
// El dueño eligió B (títulos y botones) entre las dos capturas, 1/12/2026. '' apaga, 'A' solo títulos.
let IC_MODE='B';
const ICONS=[ // [palabras, ícono, tono]: el primero que coincide
  [/cuestionario|^pagina \d+ de \d+/,'quest','p'],[/amigo invisible|regalas|te regala|lista de deseos|^sorteo|^anotados|^participan|te anotas/,'gift','p'],[/registro de accesos|accesos/,'shield','r'],[/coaching|acordaste|mejoro lo que/,'chat','p'],[/descuento|descontad/,'clock','k'],[/lo que hay que mirar/,'ojo','b'],[/en que quedaron/,'filtros','k'],[/calidad|falla/,'alerta','r'],[/aguinaldo/,'gift','a'],[/simulador/,'calc','a'],[/dolar/,'cash','k'],
  [/dias de cobro|sueldo|nominal|liquido|bono|premio|falta|cobr/,'sueldo','a'],
  [/paga|banco|banking|procesador|metodo/,'bank2','k'],[/extension/,'bolt','p'],[/target/,'diana','p'],
  [/agenda|agendar|contacto/,'agenda','b'],[/turno|jornada|horas por dia|horario|dias de trabajo/,'turnos','p'],
  [/llamada|rmo|ritmo/,'tel','p'],[/estacion/,'wifi','p'],[/embudo/,'filtros','p'],[/lead quality|afiliador/,'star','a'],
  [/radar|mapa del dia|hora de los/,'grid','k'],[/campana|piso/,'diana','k'],[/donde vend/,'pin','k'],[/racha/,'flame','a'],[/lates/,'clock','a'],
  [/pronostico|curva|mes por mes|por mes|por dia|rendimiento|dias por cantidad/,'trend','p'],[/por agente|ranking|que mas/,'equipo','a'],
  [/ayer/,'clock','b'],[/venta|ftd/,'ventas','p'],[/\bleads?\b|cliente|news|\bnew\b|registro/,'clientes','b'],
  [/mesa|equipo|agentes/,'mesa','b'],[/cuenta|perfil/,'user','b'],[/apariencia|tema/,'sun','a'],[/datos/,'list','b'],
  [/docs|poi\b|por\b|legal/,'legal','k'],
  [/primeros dias|categoria|guia|knowledge/,'kb','p'],[/tarea/,'tareas','b'],[/pedir|hoy\b|social/,'social','r'],[/filtrar|filtro/,'filtros','b']];
const ICONS_BTN=[[/^\+|sumar|nuev|agregar|crear/,'plus'],[/agendar/,'agenda'],[/copiar/,'copy'],[/marcar entrada|entrada|volvi|salida/,'clock'],[/^ver|ver tabla|ver qu/,'ojo'],
  [/guardar|listo|ya lo|ya la|hecho|voy\b/,'check'],[/editar|corregir|ordenar/,'pencil'],[/borrar|quitar|cancelar|sacar/,'xx'],[/compartir/,'share'],[/target/,'diana'],[/pedir ayuda/,'campana'],[/bloquear/,'candado']];
const icNorm=t=>norm(t||'').toLowerCase();
const icSvg=(n,c)=>`<span class="h-ic t-${c}" aria-hidden="true"><svg class="ic"><use href="#i-${n}"/></svg></span>`;
function iconize(root){
  if(!IC_MODE||!root||!root.querySelectorAll)return;
  for(const h of root.querySelectorAll('.card-h > h3')){
    if(h.querySelector('.h-ic')||h.closest('.keep,.fi-c,.modal-b'))continue;
    const t=icNorm(h.textContent);if(!t)continue;
    const m=ICONS.find(x=>x[0].test(t));if(m)h.insertAdjacentHTML('afterbegin',icSvg(m[1],m[2]));
  }
  if(IC_MODE!=='B')return;
  for(const b of root.querySelectorAll('button.btn, .tb-pill, button.pill')){
    if(b.querySelector('svg')||b.dataset.ic==='0')continue;
    const t=icNorm(b.textContent).trim();if(!t||t.length>28)continue;
    const m=ICONS_BTN.find(x=>x[0].test(t));if(!m)continue;
    if(m[1]==='plus'){const w=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())&&!n.nodeValue.trim());if(n&&/^\s*\+\s*/.test(n.nodeValue))n.nodeValue=n.nodeValue.replace(/^\s*\+\s*/,'')} // "+ procesador" → el ícono hace de "+"
    b.insertAdjacentHTML('afterbegin',`<svg class="ic b-ic" aria-hidden="true"><use href="#i-${m[1]}"/></svg>`);
  }
}
// lo que aparece después (avisos, modales, lo que se redibuja) también baja, en el mismo microtask de la mutación, antes de pintar: si no, el texto "tiembla" (se vio el 27/11)
new MutationObserver(ms=>{const R=new Set();for(const m of ms)for(const n of m.addedNodes){if(!n.isConnected)continue;if(n.nodeType===1){lowerize(n);R.add(n.parentElement||n)}else if(n.nodeType===3&&n.parentElement){lowerize(n.parentElement);R.add(n.parentElement.parentElement||n.parentElement)}}
  if(typeof iconize==='function')for(const r of R)if(r.isConnected&&!r.closest('svg,.h-ic'))iconize(r)}).observe(document.documentElement,{childList:true,subtree:true});
let rT=null;
// con la pestaña escondida no se dibuja la sección (nadie la ve): se dibuja al volver. La barra y la extensión sí se actualizan.
let rDirty=false;
// lo que estaba desplegado sigue desplegado después de volver a dibujar
const openKeys=el=>new Set([...el.querySelectorAll('details[data-k][open]')].map(d=>d.dataset.k));
function reopen(el,keys){if(keys.size)for(const d of el.querySelectorAll('details[data-k]'))if(keys.has(d.dataset.k))d.open=true}
function refresh(){clearTimeout(rT);rT=setTimeout(()=>{pass++;if(!ready)return status();status();if(document.hidden)rDirty=true;else{rDirty=false;V[cur].render({})}syncExt();dockSoon()},60)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&rDirty&&ready){rDirty=false;V[cur].render({})}});

/* ---------- barra de estado ---------- */
const avHue=s=>{let h=0;for(const c of String(s||''))h=(h*31+c.charCodeAt(0))%360;return h};
const initials=n=>String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
const avatar=(name,cls='')=>{const m=members.find(x=>x.name===name)||(botU&&botU.name===name?botU:null),a=m&&avatars[m.id]; // con foto, si la subió (Vitalis también)
  return a?`<span class="av pic ${cls}" aria-hidden="true"><img src="${a.url}" alt=""></span>`:`<span class="av ${cls}" style="--h:${avHue(name)}" aria-hidden="true">${esc(initials(name))}</span>`};
const avU=(uid,name,cls='')=>members.some(m=>m.id===uid)||isBot(uid)?avatar(name,cls):`<span class="av ${cls}" style="--h:${avHue(name)}" aria-hidden="true">${esc(initials(name))}</span>`; // alguien de otra mesa: sus iniciales (avatar() busca por nombre en mi mesa y le pondría la foto de un tocayo)
/* cada nombre es un perfil (el dueño, 18/12/2026: "tiene que ser como una red social. cada mención a un nombre es un perfil"):
   pfA son los atributos que vuelven tocable a lo que ya dibuja a una persona (abre su perfil: social.js, data-prof); nmB envuelve
   un nombre suelto. Quien no tiene perfil (Vitalis, alguien que ya no está, alguien de otra mesa si la base no tiene todo el piso)
   queda como texto; el director no abre perfiles (no da toques ni escribe). Donde la fila entera ya abre algo de esa persona (la ficha, para el team leader), se deja como está. */
const profOk=uid=>!!uid&&!isDirector()&&!isBot(uid)&&(members.some(m=>m.id===uid)||(pisoOk()&&pisoPfHay()&&!!pisoPpl&&!!pisoPpl.p[uid]));
const pfA=uid=>profOk(uid)?` data-prof="${esc(uid)}" role="button" tabindex="0" title="Ver su perfil"`:'';
const nmB=(uid,h)=>{const a=pfA(uid);return a?`<span${a}>${h}</span>`:h};
const roleTxt=r=>r==='admin'?'Administrador':r==='leader'?'Team leader':r==='director'?'Director':'Agente';
function status(){
  pass++;
  const now=new Date(),te=todayS();
  $('#sClock').textContent=`${z(now.getHours())}:${z(now.getMinutes())}`;$('#sClock').title=`${DIAL[now.getDay()]} ${dm(te)}`;
  if(!ready){$('#sMes').textContent='Cebando…';return}
  const s=calc(ymNow());
  if(tlView()){const S=mesaMes(ymNow());$('#sMes').innerHTML=`<b>${S.n}</b> FTDs de la mesa`+(S.T?` <span class="dim">${S.falta?`faltan ${S.falta} para ${S.T}`:'target cumplido'}</span>`:'')}
  else $('#sMes').innerHTML=`<b>${s.n}</b> FTDs en ${esc(MES[now.getMonth()])}`+(s.next?` <span class="dim">faltan ${s.next[0]-s.n} para ${s.next[1]} USD</span>`:s.n?' <span class="dim">bono máximo</span>':'');
  if(!tlView()&&utOf(me))$('#sMes').insertAdjacentHTML('beforeend',` <span class="dim">· target ${utOf(me)}</span>`);
  const P=sueldoPesos(s);
  liqDraw(P); // el líquido va escondido hasta que se toca el ojo
  const open=pend.filter(p=>!p.done),venc=open.filter(p=>parseDue(p.due)<=now).length,hoy=open.filter(p=>p.due.slice(0,10)===te).length;
  $('#sPend').innerHTML=`Agenda <b>${hoy}</b>`+(venc?` <span class="hot b">${plural(venc,'vencido')}</span>`:'');
  $('#nbAg').textContent=venc||'';
  const lh=leads.filter(l=>l.date===te&&(isLeadUid(me)||leadOwner(l)===me)).length;$('#nbCl').textContent=lh||'';
  const so=pendingForMe(),ch=unreadAll(),tk=pendingTasks(),tkv=tk.filter(t=>t.due&&t.due<te).length;$('#nbSo').textContent=so||'';$('#nbCh').textContent=ch?(ch>99?'99+':ch):'';
  $('#nbTa').textContent=tk.length||'';
  if(crm.ok){const n=newsOf(tlView()||isLeadUid(me)?null:me).filter(inNew).length;$('#nbAh').textContent=n||''}
  if(isLeader())cmBadge(); // Manager: lo que hay que atender ya
  // una sola marca por sección, y solo si hay algo que hacer: Agenda = agendas vencidas; Chat = no leídos + pedidos para vos
  cliBadge();
  {$('#nbPanel').textContent=venc||'';$('#nbPanel').title=venc?plural(venc,'agenda vencida','agendas vencidas'):'';
   const cs=ch+so;$('#nbChat').textContent=cs?(cs>99?'99+':cs):''}
  // sin marca en Banking: siempre hay algo fallando y molestaba a la vista (lo pidió el dueño); las fallas viven en Banking
  $('#sAyuda').hidden=!profile||profile.role==='leader';
  $('#sTask').hidden=!tk.length;$('#sTask').innerHTML=`Tareas <b>${tk.length}</b>`+(tkv?` <span class="hot b">${plural(tkv,'vencida')}</span>`:'');
  document.title=(so+ch+tk.length?`(${so+ch+tk.length}) `:'')+'Vitalis';
  $('#sDb').hidden=navigator.onLine;
  $('#sMe').innerHTML=profile?`${avatar(profile.name)}<span style="min-width:0"><span class="nm">${esc(profile.name)}</span><span class="rl">${esc(roleTxt(profile.role))}</span></span><svg class="ch" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 14.5 5-5 5 5"/></svg>`:'';
  turnoBar();hoyBand();hotPill();sideMe();
}
/* ---------- tu estado arriba del menú (como el nivel de Hack The Box; el dueño, 3/12/2026) ----------
   Arriba, los FTDs del mes con un rombo por bono (lleno = alcanzado) y la pista al próximo bono; abajo, ventas, conversión y
   llamadas de hoy; el número de llamadas, del color de tu franja del RMO (t1 verde · t2 ámbar · t3 rojo), sin decir "RMO" (el dueño). Al team leader, la mesa:
   los FTDs del mes contra el target y lo de hoy de toda la mesa (sin franja). Tocar arriba lleva a tu mes (la mesa); abajo, a home. */
let sdKey='';
function sideMe(){
  const el=$('#sdMe');if(!el)return;
  if(!ready||!profile||isDirector()){el.hidden=true;return}
  const te=todayS(),ym=ymNow(),mes=MES[+ym.slice(5,7)-1],tl=tlView();
  let top,ven,cr,ll,q=0;
  if(tl){
    const S=mesaMes(ym),pct=S.T?Math.min(100,S.n/S.T*100):0;
    top=`<button type="button" class="sd-c sd-m" data-go="lamesa" title="La mesa en ${esc(mes)}"><span class="sd-h"><span>la mesa · ${esc(mes)}</span>${S.T?`<span>${S.n} de ${S.T}</span>`:''}</span><span class="sd-n"><b>${S.n}</b> ${S.n===1?'FTD':'FTDs'}</span>`+
      (S.T?`<span class="sd-bar"><i style="width:${pct.toFixed(1)}%"></i></span><span class="sd-cap">${S.falta?`faltan <b>${S.falta}</b> para el target`:'target cumplido'}</span>`:'')+`</button>`;
    const cv=convPeriod(te,te,null);ven=S.hoy;cr=cv.leads?cv.ftd/cv.leads:null;
    ll=members.filter(m=>m.active&&m.role!=='director').reduce((a,m)=>{const R=ritmo(m.id);return a+(R?R.n:0)},0);
  }else{
    // sobria, con los bonos (el dueño eligió la B, 4/12/2026: "muy tecnológica para vitalis, haz algo más sobrio"): el mes, el número, la barra hasta el último bono con una marquita por bono y lo que falta
    const c=calc(ym),T=tiers(),nx=c.next,got=T.filter(([t])=>c.n>=t),mx=T.length?T[T.length-1][0]:(nx?nx[0]:Math.max(c.n,1)),pct=Math.min(100,c.n/mx*100);
    top=`<button type="button" class="sd-c sd-m" data-go="inicio" title="Tu mes"><span class="sd-h"><span>${esc(mes)}</span>${got.length?`<span class="sd-got" title="${plural(got.length,'bono alcanzado','bonos alcanzados')} de ${T.length}">bono ${got[got.length-1][1]} ✓</span>`:''}</span>`+
      `<span class="sd-n"><b>${c.n}</b> ${c.n===1?'FTD':'FTDs'}</span><span class="sd-bar"><i style="width:${pct.toFixed(1)}%"></i>${T.map(([t])=>`<u class="${c.n>=t?'on':''}" style="left:${Math.min(100,t/mx*100).toFixed(1)}%"></u>`).join('')}</span>`+
      `<span class="sd-cap">${nx?`faltan <b>${nx[0]-c.n}</b> para el bono de ${nx[1]} USD`:c.n?'llegaste al bono máximo':'arranca el mes'}</span></button>`;
    const D=diaDe(me),R=D.R;ven=D.ftd;cr=D.cr;ll=R?R.n:0;q=R&&!R.young?R.q:0;
  }
  const crT=cr==null?'—':Math.round(cr*100)+'%';
  const bot=`<button type="button" class="sd-c sd-k${q?' q'+q:''}" data-go="home" title="${tl?'La mesa hoy':'Tu día'}"><span class="sd-kh"><span>${tl?'la mesa hoy':'hoy'}</span></span>`+
    `<span class="sd-kv"><span><b>${ven}</b><small>${ven===1?'venta':'ventas'}</small></span><span><b>${crT}</b><small>conversión</small></span><span><b class="sd-ll">${ll}</b><small>llamadas</small></span></span></button>`;
  const k=top+bot;if(k!==sdKey){sdKey=k;el.innerHTML=k}el.hidden=false;
}
let turnoKey='';
function turnoState(){const t=openTurno(),b=breakAbierto(t),h=turnos[todayS()];return {t,b,h,key:!t?('f'+(h?.out||'')):b?('b'+b.k+b.s):('w'+t.in)}}
function turnoBar(force){
  const el=$('#sTurno');if(!ready){el.innerHTML='';return}
  const {t,b,h,key}=turnoState(),now=Date.now();
  const btn=(act,label,title,cls='')=>`<button type="button" class="tb wr ${cls}" data-act="${act}" title="${title}">${label}</button>`;
  if(force||key!==turnoKey){
    turnoKey=key;dockSoon();
    if(!t)el.innerHTML=h&&h.out?`Turno de hoy <b>${durS(h.out-h.in)}</b>&nbsp;`:btn('entrada','Marcar entrada','La entrada se marca sola con tu primera llamada; marcala a mano solo si hoy no llamás','go');
    else if(b)el.innerHTML=`${isBano(b)?'En el baño':`Descanso ${b.k}'`} <span class="tLive"></span> ${btn('vuelta','Volví','Volver','go')}`;
    else el.innerHTML=`<span class="tLive"></span> ${btn('bano','Baño','Ir al baño')}${btn('d10','10 min','Descanso de 10 minutos')}${btn('d30','30 min','Descanso de media hora')}${btn('salida','Salida','Marcar salida')}`;
  }
  const live=el.querySelector('.tLive');if(!live||!t)return;
  if(b&&isBano(b)){live.innerHTML=`<b>${mmss(now-b.s)}</b>`;return}
  if(b){const left=b.s+b.k*6e4-now;live.innerHTML=left>=0?`<b>${mmss(left)}</b>`:`<b class="hot">+${mmss(-left)}</b>`}
  else{const sal=salidaDe(t),rest=sal-now,ex=now-sal;live.innerHTML=`<b>${durS(now-t.in)}</b> <span class="dim">${rest>0?'salís '+hhmm(sal):ex>=6e4?'':'tu hora de salida'}</span>${rest>0||ex<6e4?'':` <span class="hot">+${durS(ex)}</span>`}`} // pasada la salida (7:30 después de la primera llamada), lo de más es extra
}

// el líquido del mes en la barra: escondido por defecto, el ojo lo muestra (queda en `local` liqShow)
let liqLast=null;
function liqDraw(P){
  if(P!==undefined)liqLast=P;const P2=liqLast,show=local.get('liqShow',false)===true,v=$('#sLiq .liq-v'),eye=$('#sLiqEye');if(!v)return;
  v.innerHTML=!show?'Líquido <span class="dim">••••</span>':P2&&P2.total!=null?`Líquido ≈ <b>${esc(pesos(P2.total))}</b>${tcViejo()?' <span class="hot">dólar viejo</span>':''}`:`Líquido <span class="hot">cargá el dólar</span>`;
  if(eye){eye.innerHTML=`<svg class="ic"><use href="#i-${show?'ojo-off':'ojo'}"/></svg>`;eye.title=show?'Ocultar el líquido':'Mostrar el líquido'}
}
document.addEventListener('click',e=>{const b=e.target.closest('#sLiqEye');if(!b)return;e.stopPropagation();local.set('liqShow',local.get('liqShow',false)!==true);liqDraw()});
