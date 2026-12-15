/* ============================================================
   Almendra en el coaching (el dueño, 14/12/2026, eligió "coaching para el TL": en qué se separa cada agente de la mesa,
   con números y sin retar). En "lo hablamos" (coachModal), Almendra lee el análisis de la semana del agente (anCalc,
   anWords: sumas, nunca clientes) y propone UN punto de los flojos, el porqué con números, cómo decírselo y qué acordar.
   "usar esto" lo pasa a los campos; el team leader lo edita y guarda como siempre (coaching_set). Sin IA, no aparece.
   ============================================================ */
const almCoachC=new Map(); // uid|semana → lo que dijo Almendra (30 min)
function almCoachDatos(A,W){
  const pc=v=>v==null?null:Math.round(v*1000)/10,r1=v=>v==null?null:Math.round(v*10)/10,mn=ms=>ms==null?null:Math.round(ms/6e4);
  return {agente:first(A.uid),semana_del:A.w,
    ftds:A.ftd,ftds_semana_anterior:A.prev,promedio_por_agente_de_la_mesa:r1(A.ftdAvg),
    conversion:{agente_pct:pc(A.C.rate),mesa_pct:pc(A.CM.rate)},
    por_pais:(A.paises||[]).slice(0,6).map(x=>({pais:x.k,agente_pct:pc(x.rate),mesa_pct:pc(x.mesa),el_que_mejor_convierte_ahi:x.best?{nombre:first(x.best.uid),pct:pc(x.best.rate)}:null})),
    campanas_que_vendio_la_mesa_y_el_no:(A.missed||[]).map(c=>({campana:campTxt(c.aff,c.camp,c.pais),ftds_mesa:c.mesa,ftds_piso:c.piso})),
    minutos_al_new:{agente:r1(A.S.med),mesa:r1(A.SM.med),veces_mas_de_5_min:A.S.slow},
    lates:{agente:A.lates,agente_pct:pc(A.lateRate),mesa_pct:pc(A.lateMesa)},
    ritmo_por_dia:{dias:A.rmo.days,dias_que_llego_al_minimo:A.rmo.ok,llamadas:r1(A.rmo.n),llamadas_mesa:r1(A.rmoM.n),hablado_min:mn(A.rmo.talk),hablado_min_mesa:mn(A.rmoM.talk),muerto_min:mn(A.rmo.dead),muerto_min_mesa:mn(A.rmoM.dead)},
    franja_fuerte_de_la_mesa:A.hb?{de:A.hb.h,a:A.hb.h+2,ftds_mesa:A.hb.n,ftds_suyos:A.hMine}:null,
    lo_que_hizo_bien:(W.good||[]).slice(0,4),
    puntos_flojos:W.weakX.slice(0,4).map((x,i)=>({n:i+1,punto:String(x.t).replace(/\b\d+ de \d+ news\b/g,'sus news').replace(/\b\d+ news\b/g,'news'),para_la_semana:x.hacer}))};
}
async function almCoach(api,A,W,opts){
  const box=api.q('#coAlm');if(!box||!W.weakX.length)return;
  const ck=A.uid+'|'+A.w,hit=almCoachC.get(ck);let r=hit&&Date.now()-hit.at<30*6e4?hit.r:null;
  if(!r){box.hidden=false;box.innerHTML='<p class="p-sub">Almendra está mirando la semana…</p>';
    try{const j=await fnPost('filtros-ia',{modo:'coaching',hoy:todayS(),datos:almCoachDatos(A,W)},16000);
      if(j&&typeof j.punto==='string'&&j.punto.trim())r={n:+j.n||0,punto:almProlijo(clip(j.punto.trim(),300)),porque:almProlijo(clip(String(j.porque||'').trim(),500)),decir:almProlijo(clip(String(j.como_decirlo||'').trim(),400)),acordar:almProlijo(clip(String(j.para_la_semana||'').trim(),300))}}catch(e){}
    if(r)almCoachC.set(ck,{at:Date.now(),r})}
  if(!api.box.isConnected)return;
  if(!r){box.hidden=true;return}
  box.hidden=false;
  box.innerHTML=`<div class="al-say"><svg class="al-ic"><use href="#i-almendra"/></svg><p><b>${almMd(r.punto)}</b>${r.porque?`<br>${almMd(r.porque)}`:''}${r.decir?`<br><span class="d">cómo decírselo:</span> ${almMd(r.decir)}`:''}${r.acordar?`<br><span class="d">para la semana:</span> ${almMd(r.acordar)}`:''}</p></div>
    <button type="button" class="btn sm" id="coUse">usar esto</button>`;
  api.q('#coUse').onclick=()=>{
    const i=r.n-1,rad=i>=0&&i<opts.length?api.box.querySelector(`[name=coOp][value="${i}"]`):null;
    if(rad){rad.checked=true}
    api.q('#coPunto').value=r.punto.replace(/\*\*/g,'');if(r.acordar)api.q('#coAc').value=r.acordar.replace(/\*\*/g,'');
  };
}
