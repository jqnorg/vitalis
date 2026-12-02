/* ---------- cuestionario: el simulador del cuestionario de la plataforma (el dueño, 2/12/2026: "la plataforma tiene un cuestionario que en las cuentas test no podemos recrear… un simulador para que el agente tenga todas las respuestas que puede presionar") ----------
   Copiado tal cual de novaramarketsclients.com/#/questionnaire (cuenta de prueba del dueño, 2/12/2026, solo leyendo): 8 páginas, 37 preguntas.
   El texto en inglés va como lo ve el cliente (.keep: no lo toca lowerize); abajo, en castellano. Lo que se marca acá no se guarda en ningún lado. */
const CU_PAISES=[['Brazil','Brasil'],['Chile','Chile'],['Colombia','Colombia'],['Costa Rica','Costa Rica'],['French Guiana','Guayana Francesa'],['French Polynesia','Polinesia Francesa'],['Greece','Grecia'],['Guadeloupe','Guadalupe'],['Guatemala','Guatemala'],['Malaysia','Malasia'],['Martinique','Martinica'],['Mauritius','Mauricio'],['Mayotte','Mayotte'],['Mexico','México'],['New Caledonia','Nueva Caledonia'],['Nigeria','Nigeria'],['Panama','Panamá'],['Peru','Perú'],['Philippines','Filipinas'],['Romania','Rumania'],['Réunion','Reunión'],['Thailand','Tailandia'],['Ukraine','Ucrania']];
const CU_YN=[['Yes','sí'],['No','no']];
const CU_PAIS_NOTA='La lista trae solo estos 23 países. Si el del cliente no está, avisale a tu team leader.';
// k: txt (lo escribe) · date (día, mes y año) · one (elige una) · chk (tilda la casilla); r: obligatoria
const CU=[
  {t:'datos personales',h:'Client Onboarding Questionnaire',q:[
    {en:'First name(s):',es:'nombre o nombres',k:'txt',r:1,n:'Como en su documento.'},
    {en:'Middle Name(s):',es:'segundo nombre',k:'txt',r:0},
    {en:'Last Name(s):',es:'apellido o apellidos',k:'txt',r:1,n:'Como en su documento.'},
    {en:'Date of Birth:',es:'fecha de nacimiento',k:'date',r:1,n:'Viene puesta en la fecha de hoy de hace 18 años: hay que cambiarla. Los años van de 1936 a 2008 (solo mayores de 18).'},
    {en:'Nationality:',es:'nacionalidad',k:'one',r:1,o:CU_PAISES,n:CU_PAIS_NOTA},
    {en:'Second Nationality:',es:'segunda nacionalidad',k:'one',r:1,o:CU_PAISES,n:'La pide aunque no tenga otra, y la lista no trae "ninguna". Si no tiene, preguntale a tu team leader qué marcar.'},
    {en:'Country of Residence:',es:'país donde vive',k:'one',r:1,o:CU_PAISES},
    {en:'Country of Tax Residence:',es:'país donde paga impuestos',k:'one',r:1,o:CU_PAISES},
    {en:'Tax Identification Number (TIN):',es:'número de identificación fiscal',k:'txt',r:1,n:'Su número para los impuestos: en México el RFC, en Colombia el NIT (el número de la cédula), en Chile el RUT, en Perú el DNI o el RUC, en Brasil el CPF, en Guatemala el NIT, en Costa Rica y Panamá la cédula.'},
    {en:'How Did You Hear About Us?',es:'¿cómo nos conoció?',k:'one',r:1,o:[['Online Research','buscando en internet'],['Social Media','redes sociales'],['Search Engine','un buscador (Google)'],['Family/Friends','familia o amigos']]},
  ]},
  {t:'trabajo',q:[
    {en:'Employment Status:',es:'situación laboral',k:'one',r:1,o:[['Employed','empleado'],['Self-employed','trabaja por su cuenta'],['Retired','jubilado'],['Student','estudiante'],['Unemployed','sin trabajo'],['Other (please specify):','otra (escribe cuál)']]},
    {en:'Occupation:',es:'ocupación (el rubro)',k:'one',r:1,o:[['Healthcare','salud'],['Education','educación'],['IT','informática'],['Engineering','ingeniería'],['Professional Services','servicios profesionales'],['Banking/Financial Services','bancos y finanzas'],['Government','gobierno'],['Military/Defence','militar, defensa'],['Legal/Law Enforcemen','abogacía, policía'],['Gambling/gaming','apuestas, juegos de azar'],['Mining/Natural Resources','minería, recursos naturales'],['Politician/Public Official','político, funcionario público'],['Other (please specify):','otra (escribe cuál)']]},
  ]},
  {t:'ingresos y patrimonio',q:[
    {en:'Estimated Annual Income (USD):',es:'cuánto gana por año, en dólares',k:'one',r:1,o:[['<20,000','menos de 20.000'],['20,000–50,000','de 20.000 a 50.000'],['50,000–100,000','de 50.000 a 100.000'],['100,000+','más de 100.000']]},
    {en:'Estimated Net Worth (USD):',es:'su patrimonio, en dólares (lo que tiene, menos lo que debe)',k:'one',r:1,o:[['<50,000','menos de 50.000'],['50,000–200,000','de 50.000 a 200.000'],['200,000–500,000','de 200.000 a 500.000'],['500,000+','más de 500.000']]},
    {en:'Expected Deposit Amount (USD):',es:'cuánto piensa depositar, en dólares',k:'one',r:1,o:[['<20,000','menos de 20.000'],['20,000–50,000','de 20.000 a 50.000'],['50,000–100,000','de 50.000 a 100.000'],['100,000+','más de 100.000']]},
  ]},
  {t:'de dónde viene la plata',q:[
    {en:'Primary Source of Wealth:',es:'de dónde viene lo que tiene',k:'one',r:1,o:[['Employment Income','su sueldo'],['Self-Employment Income','su trabajo por su cuenta'],['Business Ownership','tiene un negocio'],['Investments','inversiones'],['Property/Real Estate','propiedades'],['Inheritance','una herencia'],['Pension','jubilación o pensión'],['Savings','ahorros'],['Other (please specify):','otra (escribe cuál)']]},
    {en:'Primary Source of Funds for Trading:',es:'de dónde sale la plata para operar',k:'one',r:1,o:[['Employment Income','su sueldo'],['Savings','ahorros'],['Business Income','lo que gana su negocio'],['Investment Income','lo que ganan sus inversiones'],['Property Sale','la venta de una propiedad'],['Inheritance','una herencia'],['Pension','jubilación o pensión'],['Other (please specify):','otra (escribe cuál)']]},
    {en:'Will all deposits be made from an account held in your name?',es:'¿todos los depósitos van a salir de una cuenta a su nombre?',k:'one',r:1,o:[['Yes','sí'],['No [Please add details]','no (hay que explicar por qué)']],n:'Si contesta que no, la plataforma le pide los detalles.'},
  ]},
  {t:'preguntas de cumplimiento',q:[
    {en:'Are you a Politically Exposed Person (PEP)?',es:'¿es una persona expuesta políticamente (PEP)?',k:'one',r:1,o:CU_YN,n:'PEP: tiene o tuvo un cargo público importante (ministro, legislador, juez, militar de alto rango, director de una empresa del Estado).'},
    {en:'Are you a family member or close associate of a PEP?',es:'¿es familiar o alguien cercano de un PEP?',k:'one',r:1,o:CU_YN},
    {en:'Have you ever been subject to financial regulatory action?',es:'¿alguna vez lo sancionó un regulador financiero?',k:'one',r:1,o:CU_YN},
    {en:'Have you ever been convicted of a financial crime?',es:'¿alguna vez lo condenaron por un delito financiero?',k:'one',r:1,o:CU_YN},
    {en:'Are you acting on behalf of another person?',es:'¿abre la cuenta para otra persona?',k:'one',r:1,o:CU_YN},
    {en:'Are you a US citizen or tax resident?',es:'¿es ciudadano de Estados Unidos o paga impuestos allá?',k:'one',r:1,o:CU_YN},
  ]},
  {t:'experiencia',q:[
    {en:'Have you previously traded or invested in any financial products?',es:'¿alguna vez invirtió u operó en productos financieros?',k:'one',r:1,o:CU_YN},
    {en:'How would you describe your knowledge of trading and investing?',es:'¿cuánto sabe de trading e inversiones?',k:'one',r:1,o:[['Beginner','principiante'],['Basic','básico'],['Intermediate','intermedio'],['Advanced','avanzado'],['Professional','profesional']]},
    {en:'Approximately how long have you been trading or investing?',es:'¿hace cuánto invierte u opera?',k:'one',r:1,o:[['I have no previous experience','nunca lo hizo'],['Less than 1 year','menos de 1 año'],['1–3 years','de 1 a 3 años'],['3–5 years','de 3 a 5 años'],['More than 5 years','más de 5 años']]},
    {en:'What is your primary reason for opening this account?',es:'¿para qué abre la cuenta?',k:'one',r:1,o:[['Long-term investing','invertir a largo plazo'],['Short-term trading','operar a corto plazo'],['Diversifying my investments','diversificar sus inversiones'],['Hedging existing investments','cubrir inversiones que ya tiene'],['Learning about financial markets','aprender de los mercados'],['Other (please specify):','otra (escribe cuál)']]},
    {en:'Have you previously traded leveraged products (e.g. CFDs or Forex)?',es:'¿alguna vez operó productos apalancados (CFDs, Forex)?',k:'one',r:1,o:CU_YN},
    {en:'Are you aware that trading leveraged products, such as CFDs and Forex, carries a high level of risk and you may lose all of the money you invest?',es:'¿sabe que operar productos apalancados (CFDs, Forex) es de alto riesgo y puede perder toda la plata que invierte?',k:'one',r:1,o:CU_YN},
  ]},
  {t:'cómo quiere invertir',q:[
    {en:'Primary Investment Objective:',es:'su objetivo principal',k:'one',r:1,o:[['Capital Growth','que crezca su capital'],['Income','tener ingresos'],['Hedging','cubrirse'],['Speculation','especular'],['Capital Preservation','cuidar su capital']]},
    {en:'Risk Tolerance:',es:'cuánto riesgo acepta',k:'one',r:1,o:[['Low','bajo'],['Moderate','moderado'],['High','alto'],['Very High','muy alto']]},
    {en:'Investment Horizon:',es:'por cuánto tiempo piensa invertir',k:'one',r:1,o:[['<1 year','menos de 1 año'],['1-3 years','de 1 a 3 años'],['3-5 years','de 3 a 5 años'],['>5 years','más de 5 años']]},
  ]},
  {t:'confirmaciones',q:[
    {en:'I confirm that all information provided is complete and accurate.',es:'confirma que todo lo que puso está completo y es verdad',k:'chk',r:1},
    {en:'I consent to the Company carrying out identity verification, sanctions screening, politically exposed person (PEP) screening, anti-money laundering and counter-terrorist financing checks, and any ongoing monitoring required to comply with applicable laws and regulations.',es:'acepta que la empresa verifique su identidad y lo revise en las listas de sanciones, de PEP y de lavado de dinero, también más adelante',k:'chk',r:1},
    {en:'I acknowledge that trading in financial instruments, including leveraged products such as CFDs and Forex, involves a high level of risk and may result in the loss of all or part of my invested capital. I confirm that I understand these risks.',es:'entiende que operar (sobre todo CFDs y Forex) es de alto riesgo y puede perder parte o toda la plata que invierte',k:'chk',r:1},
  ]},
];
CU.forEach((P,i)=>P.q.forEach((q,j)=>q.id=`${i}-${j}`));
let cuP=0,cuAll=false,cuEnd=false;const cuA={}; // en memoria: lo marcado no se guarda
const cuCnt=P=>{const q=P.q.filter(x=>x.k==='one'||x.k==='chk');return [q.filter(x=>cuA[x.id]!=null).length,q.length]};
const cuFl=es=>flKey(es)?bandera(es):'';
function cuQHTML(q,n){
  const kind={txt:'lo escribe',date:'elige día, mes y año',one:`elige una de ${(q.o||[]).length}`,chk:'tilda la casilla'}[q.k];
  let body='';
  if(q.k==='one')body=`<div class="cu-ops${q.o.length>12?' many':''}">${q.o.map(([en,es],i)=>`<button type="button" class="cu-op${cuA[q.id]===i?' on':''}" data-cuo="${q.id}" data-i="${i}">${q.o===CU_PAISES?cuFl(es):''}<span><b class="keep">${esc(en)}</b><small${q.o===CU_PAISES?' class="keep"':''}>${esc(es)}</small></span></button>`).join('')}</div>`;
  else if(q.k==='chk')body=`<button type="button" class="cu-chk${cuA[q.id]?' on':''}" data-cuo="${q.id}" data-i="1"><span class="cu-box">${cuA[q.id]?ico('check'):''}</span><span><b class="keep">${esc(q.en)}</b><small>${esc(q.es)}</small></span></button>`;
  else if(q.k==='date')body=`<div class="cu-date"><span class="cu-f keep">Day ▾</span><span class="cu-f keep">Month ▾</span><span class="cu-f keep">Year ▾</span></div>`;
  else body=`<div class="cu-f cu-fw">escribe acá</div>`;
  return `<div class="cu-q">${q.k==='chk'?'':`<div class="cu-qh"><span class="cu-n">${n}</span><div class="cu-qt"><b class="keep">${esc(q.en)}</b><small>${esc(q.es)}</small></div></div>`}
    <p class="cu-k">${q.k==='chk'?`<span class="cu-n">${n}</span>`:''}${kind} · ${q.r?'<b>obligatoria</b>':'opcional'}</p>${body}${q.n?`<p class="cu-nota">${esc(q.n)}</p>`:''}</div>`;
}
function cuPageHTML(i){
  const P=CU[i],[a,b]=cuCnt(P);let n=CU.slice(0,i).reduce((s,x)=>s+x.q.length,0);
  return `<section class="card cu-page" data-cupg="${i}"><div class="card-h"><h3>página ${i+1} de ${CU.length} · ${esc(P.t)}</h3><span class="grow"></span>${b?`<span class="cu-cnt${a>=b?' ok':''}">${a} de ${b} marcadas</span>`:''}</div>
    ${P.h?`<p class="cu-ph keep">${esc(P.h)}</p>`:''}
    ${P.q.map(q=>cuQHTML(q,++n)).join('')}
    ${cuAll?'':`<div class="cu-foot"><button type="button" class="btn" data-cugo="-1"${i?'':' disabled'}>← atrás</button><span class="grow"></span><button type="button" class="btn pri" data-cugo="1">${i<CU.length-1?'siguiente →':'terminar'}</button></div>`}
  </section>`;
}
V.cuest={
  build(){
    $('#cuBody').addEventListener('click',e=>{
      const o=e.target.closest('[data-cuo]');if(o){const q=o.dataset.cuo,i=+o.dataset.i,chk=o.classList.contains('cu-chk');if(chk?cuA[q]:cuA[q]===i)delete cuA[q];else cuA[q]=i;this.render({});return}
      const g=e.target.closest('[data-cugo]');if(g){const d=+g.dataset.cugo;if(d>0&&cuP===CU.length-1){cuEnd=true}else{cuEnd=false;cuP=Math.max(0,Math.min(CU.length-1,cuP+d))}this.render({});$('#v-cuest').scrollIntoView({block:'start'});return}
      const p=e.target.closest('[data-cup]');if(p){cuP=+p.dataset.cup;cuEnd=false;cuAll=false;this.render({});return}
      if(e.target.closest('[data-cuall]')){cuAll=!cuAll;cuEnd=false;this.render({});return}
      if(e.target.closest('[data-cureset]')){for(const k in cuA)delete cuA[k];cuP=0;cuEnd=false;cuAll=false;this.render({});return}
      if(e.target.closest('[data-cudocs]')){go('legal');return}
    });
  },
  render(){
    const steps=CU.map((P,i)=>{const [a,b]=cuCnt(P);return `<button type="button" class="cu-st${!cuAll&&!cuEnd&&i===cuP?' on':''}${b&&a>=b?' ok':''}" data-cup="${i}"><b>${i+1}</b><small>${esc(P.t)}</small></button>`}).join('');
    const done=`<section class="card cu-end"><div class="cu-endh">${ico('check')}<div><b>terminó las 8 páginas</b><small>En la plataforma, después le pide los documentos: identidad (POI) y domicilio (POR).</small></div></div>
      <div class="cu-foot"><button type="button" class="btn" data-cup="${CU.length-1}">← volver a la página 8</button><span class="grow"></span><button type="button" class="btn" data-cureset data-ic="0">empezar de nuevo</button><button type="button" class="btn pri" data-cudocs>qué documentos sirven</button></div></section>`;
    $('#cuBody').innerHTML=`<section class="card cu-nav"><div class="card-h"><h3>el cuestionario de la plataforma</h3><span class="grow"></span><button type="button" class="btn sm" data-cuall data-ic="0">${cuAll?'de a una página':'ver las 8 juntas'}</button><button type="button" class="btn sm" data-cureset data-ic="0">empezar de nuevo</button></div>
      <p class="cu-tip">El que le sale al cliente en la plataforma al abrir la cuenta: arriba, en inglés, lo que ve él; abajo, qué quiere decir. Lo que marques acá no se guarda en ningún lado. Las respuestas son del cliente: explicale qué le preguntan. En la plataforma, <b class="keep">NEXT</b> no deja pasar sin las obligatorias.</p>
      <div class="cu-steps">${steps}</div></section>
      ${cuEnd?done:cuAll?CU.map((P,i)=>cuPageHTML(i)).join(''):cuPageHTML(cuP)}`;
  },
};
