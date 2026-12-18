/* ============================================================
   Campañas: la unidad es afiliador · campaña · país (en todo Vitalis). Información para todos: la tabla vive en equipo → qué filtrar (lmTable, trafico.js) y el detalle en campDetail.
   De los registrados en el período (los news que vio la extensión en el CRM): cuántos se llamaron, cuántos depositaron
   (en el mismo día o después) y en qué quedaron (en New, en llamada, depositó). Los FTD del período salen de las ventas.
   Lo que promete el anuncio, de campaign_info. Solo news y FTDs (el dueño, 24/11/2026): nada de otros status.
   ============================================================ */
const camN=c=>{c=String(c??'').trim();return /^(null|undefined|-|—)$/i.test(c)?'':c};
const comboKey=(aff,cp,pais)=>norm(String(aff||''))+'|'+norm(camN(cp))+'|'+norm(paisOf(pais));
const campTxt=(aff,cp,pais)=>[String(aff||'')||'sin afiliador',camN(cp)||'sin campaña',paisOf(pais)||'sin país'].join(' · ');
// el nombre corto de una campaña, siempre con su afiliador (el dueño, 15/12/2026: "cada vez que se habla de una campaña se tiene que aclarar el afiliador"; hay campañas iguales en distintos afiliadores)
const campNom=(aff,cp,pais)=>[String(aff||'').trim(),camN(cp),paisOf(pais)].filter(Boolean).join(' · ');
const POCOS=10; // con menos registrados, los porcentajes van con "pocos datos"
// en qué quedó cada new: en New (nadie lo llamó todavía), en llamada (Talking), depositó; el que pasó a otro status no lleva etiqueta ("dejó de ser new" no existe más, 15/12/2026)
const CG=[['new','En New'],['talk','En llamada'],['ftd','Depositó']];
const cgOf=(r,paid)=>paid?'ftd':isTalking(r)?'talk':r.grp==='new'?'new':'gone';
const llamado=r=>!!(r.firstAgent||r.call||isTalking(r)||r.grp==='gone'||r.grp!=='new'); // ya lo llamaron (se lo vio contactado)
let cmp={key:'',rows:[],info:[],busy:null,at:0,pais:'',aff:'',q:'',open:false};

async function campLoad(from,to,force){
  const key=from+'|'+to;
  if(cmp.busy)return cmp.busy;
  if(!force&&cmp.key===key&&Date.now()-cmp.at<10*6e4)return; // 12/12/2026 (cuota de salida): con Gerencia abierta bajaba el período entero cada minuto
  cmp.busy=(async()=>{
    try{
      const base=()=>{let q=sb.from('crm_clients').select(CRM_COLS).neq('brand',ARCH);if(from>'0000')q=q.gte('reg',from);if(to<'9999')q=q.lte('reg',to+' 23:59');return q.order('client_id')};
      const [rows,info]=await Promise.all([crmPage(base,30000),ficOk===false?Promise.resolve([]):QO(sb.from('campaign_info').select('*'))]);
      Object.assign(cmp,{key,rows:rows.map(C2X),info,at:Date.now()});
    }catch(e){}finally{cmp.busy=null}
  })();
  return cmp.busy;
}
const regIn=(r,from,to)=>{const d=regDay(r);return d>=from&&d<=to};
// los números de cada combinación: de los registrados (rows) y de las ventas del período (sales)
function campStats(rows,sales){
  const S=soldIdx(),m=new Map();
  const get=(aff,cp,pais)=>{const k=comboKey(aff,cp,pais);let g=m.get(k);if(!g)m.set(k,g={k,aff:String(aff||''),camp:camN(cp),pais:paisOf(pais),reg:0,at:0,no:0,dep:0,nw:0,lt:0,grp:{},ftd:0,fnw:0,flt:0,rows:[]});return g};
  for(const r of rows){
    const g=get(r.aff,r.camp,r.country),f=S.get(ckey(r.brand,r.id)),paid=!!f||paidCrm(r),grp=cgOf(r,paid);
    g.reg++;g.rows.push(r);g.grp[grp]=(g.grp[grp]||0)+1;
    if(paid||llamado(r))g.at++;else g.no++; // at: llamados · no: todavía en New
    if(paid){g.dep++;const same=f?!isLate(f):!!(r.ftd&&r.ftd.slice(0,10)===regDay(r));if(same)g.nw++;else g.lt++}
  }
  for(const f of sales){const g=get(f.aff,f.camp,f.country);g.ftd++;if(isLate(f))g.flt++;else g.fnw++}
  return [...m.values()];
}
const infoOf=(aff,cp,pais)=>cmp.info.find(i=>comboKey(i.aff,i.camp,i.country)===comboKey(aff,cp,pais))||null;
const pctTxt=(a,b)=>b?Math.round(a/b*100)+'%':'—';
function stBar(g){
  const tot=g.reg||1;
  return `<span class="cb-bar" title="${esc(CG.filter(([k])=>g.grp[k]).map(([k,l])=>`${l}: ${g.grp[k]}`).join(' · '))}">${CG.filter(([k])=>g.grp[k]).map(([k])=>`<i class="cg-${k}" style="width:${(g.grp[k]/tot*100).toFixed(1)}%"></i>`).join('')}</span>`;
}
// la línea de la ficha: "de cada 10 de esta campaña, 1 deposita"
function campLine(g){
  if(!g||!g.reg)return '';
  if(g.reg<POCOS)return `${plural(g.reg,'new')} visto${g.reg===1?'':'s'}: ${g.dep} ${g.dep===1?'depositó':'depositaron'} <span class="d">(pocos datos todavía)</span>`;
  const dp=Math.round(g.dep/g.reg*10);
  return `De cada 10 news de esta campaña, ${dp} ${dp===1?'deposita':'depositan'}${g.lt?` <span class="d">(${pctTxt(g.lt,g.dep)} de los depósitos son late)</span>`:''}`;
}
// en la ficha: los números de la combinación del cliente (todo lo visto, sin fechas)
async function comboStats(aff,cp,pais){
  if(!aff&&!camN(cp))return null;
  let rows=[];
  if(crm.ok!==false){try{let q=()=>{let x=sb.from('crm_clients').select('*').neq('brand',ARCH);x=aff?x.eq('aff',String(aff)):x;x=camN(cp)?x.eq('camp',camN(cp)):x;return x.order('client_id')};
    rows=(await crmPage(q,5000)).map(C2X).filter(r=>comboKey(r.aff,r.camp,r.country)===comboKey(aff,cp,pais))}catch(e){}}
  pass++;
  const sales=team.filter(f=>!isArch(f.brand)&&comboKey(f.aff,f.camp,f.country)===comboKey(aff,cp,pais));
  const g=campStats(rows,sales).find(x=>x.k===comboKey(aff,cp,pais))||null;
  if(g){g.last=sales.reduce((a,f)=>!a||byDate(f,a)>0?f:a,null);g.f30=sales.filter(f=>f.date>=addDays(todayS(),-29)).length}
  return g;
}

/* ---------- la parte de Campañas en Clientes ---------- */
/* ---------- todo el piso: la actividad de cada campaña en todas las mesas (el dueño, 30/11/2026) ----------
   Depósitos aprobados que ve la estación de otras mesas (floor_sales) más los de la mesa: por afiliador · campaña · país,
   cuántos FTDs hubo en el piso, cuántos son nuestros, cuántos agentes distintos y el último. Hoy, las calientes arriba. */
function campDetail(k,from,to,perTxt){
  pass++;
  const sales=team.filter(f=>!isArch(f.brand)&&f.date>=from&&f.date<=to);
  const g=campStats(cmp.rows.filter(r=>regIn(r,from,to)),sales).find(x=>x.k===k);if(!g)return;
  const d={aff:g.aff,pais:g.pais,camp:g.camp,camps:[{camp:g.camp,info:infoOf(g.aff,g.camp,g.pais),mine:true}],reqs:[]};
  const i=d.camps[0].info,ed=bkEd();
  const body=()=>`<p class="mp">${esc(g.pais||'sin país')} · registrados ${esc(perTxt)}</p>
    ${g.reg?`<p class="fi-cline">${campLine(g)}</p>${stBar(g)}<div class="cmp-leg">${CG.filter(([x])=>g.grp[x]).map(([x,l])=>`<span><i class="cg-${x}"></i>${esc(l)} <b>${g.grp[x]}</b></span>`).join('')}</div>`:'<p class="p-sub">Sin registrados en el período.</p>'}
    <div class="cmp-k"><div><span>News</span><b>${g.reg}</b></div><div><span>Llamados</span><b>${pctTxt(g.at,g.reg)}</b></div><div><span>Depositaron</span><b>${pctTxt(g.dep,g.reg)}</b><small>${g.nw} new · ${g.lt} late</small></div><div><span>FTDs del período</span><b>${g.ftd}</b><small>${g.fnw} new · ${g.flt} late</small></div></div>
    <div class="fi-c"><h4>El anuncio</h4>${g.camp?(i?`<div class="fi-r"><span>Monto mínimo</span><b>${esc(i.min_amount||'—')}</b></div>${i.ad_text?`<p class="fi-ad">${esc(i.ad_text)}</p>`:''}<button type="button" class="lnk" data-cma="${ed?'edit':'req'}">${ed?'Editar':'Pedir un cambio'}</button>`:`<p class="p-sub" style="margin:0 0 6px">Sin datos todavía.</p><button type="button" class="btn sm" data-cma="add">Agregar</button>`):'<p class="p-sub" style="margin:0">Sin campaña.</p>'}</div>
    ${g.rows.length?`<h4 class="cmp-h">Sus news</h4><div class="p-tablewrap"><table class="pt"><thead><tr><th>Lead</th><th>Quedó</th><th>Registro</th><th>Agente</th></tr></thead><tbody>${g.rows.sort((a,b)=>(regAt(b)||0)-(regAt(a)||0)).slice(0,150).map(r=>`<tr><td><button type="button" class="lnkp" data-cmo="${esc(r.id)}"><b>${esc(r.id)}</b></button> <span class="ah-nm">${esc(r.name)}</span></td><td>${stBadge(r)||'—'}</td><td class="d">${esc(r.reg||'')}</td><td class="trunc">${esc(crmOwner(r)?memberName(crmOwner(r)):r.agent||'—')}</td></tr>`).join('')}</tbody></table></div>`:''}`;
  modal({ruta:{camp:k},title:esc(`${g.aff||'sin afiliador'} · ${g.camp||'sin campaña'}`),wide:true,body:body(),
    onOpen:api=>api.box.addEventListener('click',e=>{
      const o=e.target.closest('[data-cmo]');if(o){openFicha(o.dataset.cmo);return} // copia el ID
      const a=e.target.closest('[data-cma]');if(!a)return;
      const after=async()=>{await campLoad(from,to,true);if(typeof trInfo!=='undefined')trInfo.at=0;api.close();campDetail(k,from,to,perTxt);if(cur==='filtrar')V.filtrar.render()};
      if(a.dataset.cma==='req')return campReqModal(d,g.camp);
      campModal(d,g.camp,a.dataset.cma==='edit',after);
    }),actions:[{l:'Cerrar'}]});
}
