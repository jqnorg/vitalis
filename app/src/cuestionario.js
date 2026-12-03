/* ---------- cuestionario: el simulador del cuestionario de la plataforma (el dueño, 2/12/2026: "la plataforma tiene un cuestionario que en las cuentas test no podemos recrear… un simulador para que el agente tenga todas las respuestas que puede presionar") ----------
   Copiado tal cual de novaramarketsclients.com/#/questionnaire (cuenta de prueba del dueño, 2/12/2026, solo leyendo): 8 páginas, 37 preguntas.
   El texto en inglés va como lo ve el cliente (.keep: no lo toca lowerize); abajo, en castellano. Lo que se marca acá no se guarda en ningún lado. */
// los países: [inglés, español]
const CU_PAISES=[['Brazil','Brasil'],['Chile','Chile'],['Colombia','Colombia'],['Costa Rica','Costa Rica'],['French Guiana','Guayana Francesa'],['French Polynesia','Polinesia Francesa'],['Greece','Grecia'],['Guadeloupe','Guadalupe'],['Guatemala','Guatemala'],['Malaysia','Malasia'],['Martinique','Martinica'],['Mauritius','Mauricio'],['Mayotte','Mayotte'],['Mexico','México'],['New Caledonia','Nueva Caledonia'],['Nigeria','Nigeria'],['Panama','Panamá'],['Peru','Perú'],['Philippines','Filipinas'],['Romania','Rumania'],['Réunion','Reunión'],['Thailand','Tailandia'],['Ukraine','Ucrania']];
const CU_YN=[['Yes','Sí'],['No','No']];
const CU_PAIS_NOTA='La lista trae solo estos 23 países. Si el del cliente no está, avisale a tu team leader.';
const CU_OTRO=['Other (please specify):','Otro (especifique):','escribe cuál'];
/* cada pregunta: en = como la ve en inglés · es = como la ve en español (las capturas del dueño, 3/12/2026) · d = qué quiere decir, en palabras nuestras
   · k: txt (lo escribe) · date (día, mes y año) · one (elige una) · chk (tilda la casilla) · r: obligatoria · n: nota · x: el español no se vio todavía (traducción nuestra)
   las opciones: [inglés, español, qué quiere decir] */
const CU=[
  {t:'datos personales',h:['Client Onboarding Questionnaire','Cuestionario de Incorporación de Clientes'],q:[
    {en:'First name(s):',es:'Nombre(s):',k:'txt',r:1,n:'Como en su documento.'},
    {en:'Middle Name(s):',es:'Segundo(s) Nombre(s):',k:'txt',r:0},
    {en:'Last Name(s):',es:'Apellido(s):',k:'txt',r:1,n:'Como en su documento.'},
    {en:'Date of Birth:',es:'Fecha de Nacimiento:',k:'date',r:1,n:'Viene puesta en la fecha de hoy de hace 18 años: hay que cambiarla. Los meses salen en inglés aunque la plataforma esté en español (January, February…). Los años van de 1936 a 2008 (solo mayores de 18).'},
    {en:'Nationality:',es:'Nacionalidad:',k:'one',r:1,o:CU_PAISES,n:CU_PAIS_NOTA},
    {en:'Second Nationality:',es:'Segunda Nacionalidad:',k:'one',r:1,o:CU_PAISES,n:'La pide aunque no tenga otra, y la lista no trae "ninguna". Si no tiene, preguntale a tu team leader qué marcar.'},
    {en:'Country of Residence:',es:'País de Residencia:',d:'el país donde vive',k:'one',r:1,o:CU_PAISES},
    {en:'Country of Tax Residence:',es:'País de Residencia Fiscal:',d:'el país donde paga impuestos',k:'one',r:1,o:CU_PAISES},
    {en:'Tax Identification Number (TIN):',es:'Número de Identificación Fiscal (TIN):',k:'txt',r:1,n:'Su número para los impuestos: en México el RFC, en Colombia el NIT (el número de la cédula), en Chile el RUT, en Perú el DNI o el RUC, en Brasil el CPF, en Guatemala el NIT, en Costa Rica y Panamá la cédula.'},
    {en:'How Did You Hear About Us?',es:'¿Cómo se enteró de nosotros?',k:'one',r:1,o:[['Online Research','Investigación en línea','buscando en internet'],['Social Media','Redes sociales'],['Search Engine','Motor de búsqueda','Google o parecido'],['Family/Friends','Familia/Amigos']]},
  ]},
  {t:'trabajo',q:[
    {en:'Employment Status:',es:'Situación Laboral:',k:'one',r:1,o:[['Employed','Empleado'],['Self-employed','Autónoma','trabaja por su cuenta'],['Retired','Jubilado'],['Student','Estudiante'],['Unemployed','Desempleado','sin trabajo'],CU_OTRO]},
    {en:'Occupation:',es:'Ocupación:',d:'el rubro en el que trabaja',k:'one',r:1,o:[['Healthcare','Sanidad','salud'],['Education','Educación'],['IT','TI','informática'],['Engineering','Ingeniería'],['Professional Services','Servicios Profesionales'],['Banking/Financial Services','Banca/Servicios Financieros'],['Government','Gobierno'],['Military/Defence','Militar/Defensa'],['Legal/Law Enforcemen','Jurídico/Fuerzas del Orden','abogacía, policía'],['Gambling/gaming','Juegos de azar'],['Mining/Natural Resources','Minería/Recursos Naturales'],['Politician/Public Official','Político/Funcionario Público'],CU_OTRO]}, // x: las dos antes de "Otro" no se vieron en español
  ]},
  {t:'ingresos y patrimonio',q:[
    {en:'Estimated Annual Income (USD):',es:'Ingreso Anual Estimado (USD):',x:1,d:'cuánto gana por año, en dólares',k:'one',r:1,o:[['<20,000','<20,000','menos de 20.000'],['20,000–50,000','20,000–50,000'],['50,000–100,000','50,000–100,000'],['100,000+','100,000+','más de 100.000']]},
    {en:'Estimated Net Worth (USD):',es:'Patrimonio Neto Estimado (USD):',x:1,d:'lo que tiene en total, menos lo que debe, en dólares',k:'one',r:1,o:[['<50,000','<50,000','menos de 50.000'],['50,000–200,000','50,000–200,000'],['200,000–500,000','200,000–500,000'],['500,000+','500,000+','más de 500.000']]},
    {en:'Expected Deposit Amount (USD):',es:'Monto de Depósito Previsto (USD):',x:1,d:'cuánto piensa depositar, en dólares',k:'one',r:1,o:[['<20,000','<20,000','menos de 20.000'],['20,000–50,000','20,000–50,000'],['50,000–100,000','50,000–100,000'],['100,000+','100,000+','más de 100.000']]},
  ]},
  {t:'de dónde viene la plata',q:[
    {en:'Primary Source of Wealth:',es:'Fuente Principal de Patrimonio:',d:'de dónde viene lo que tiene',k:'one',r:1,o:[['Employment Income','Ingresos Laborales','su sueldo'],['Self-Employment Income','Ingresos por Trabajo Autónomo','su trabajo por su cuenta'],['Business Ownership','Propiedad de Negocio','tiene un negocio'],['Investments','Inversiones'],['Property/Real Estate','Propiedad/Bienes Raíces','casas, terrenos'],['Inheritance','Herencia'],['Pension','Pensión','jubilación'],['Savings','Ahorros'],CU_OTRO]},
    {en:'Primary Source of Funds for Trading:',es:'Fuente Principal de Fondos para Operar:',d:'de dónde sale la plata que va a depositar',k:'one',r:1,o:[['Employment Income','Ingresos Laborales','su sueldo'],['Savings','Ahorros'],['Business Income','Ingresos Empresariales','lo que gana su negocio'],['Investment Income','Ingresos por Inversiones'],['Property Sale','Venta de Propiedad'],['Inheritance','Herencia'],['Pension','Pensión','jubilación'],CU_OTRO]},
    {en:'Will all deposits be made from an account held in your name?',es:'¿Todos los depósitos se realizarán desde una cuenta a su nombre?',x:1,k:'one',r:1,o:[['Yes','Sí'],['No [Please add details]','No [Añada detalles]','hay que explicar por qué']],n:'Si contesta que no, la plataforma le pide los detalles.'},
  ]},
  {t:'preguntas de cumplimiento',q:[
    {en:'Are you a Politically Exposed Person (PEP)?',es:'¿Es usted una Persona Expuesta Políticamente (PEP)?',x:1,k:'one',r:1,o:CU_YN,n:'PEP: tiene o tuvo un cargo público importante (ministro, legislador, juez, militar de alto rango, director de una empresa del Estado).'},
    {en:'Are you a family member or close associate of a PEP?',es:'¿Es usted familiar o colaborador cercano de una PEP?',x:1,k:'one',r:1,o:CU_YN},
    {en:'Have you ever been subject to financial regulatory action?',es:'¿Alguna vez ha sido objeto de una acción regulatoria financiera?',x:1,d:'si alguna vez lo sancionó un regulador financiero',k:'one',r:1,o:CU_YN},
    {en:'Have you ever been convicted of a financial crime?',es:'¿Alguna vez ha sido condenado por un delito financiero?',x:1,k:'one',r:1,o:CU_YN},
    {en:'Are you acting on behalf of another person?',es:'¿Actúa en nombre de otra persona?',x:1,d:'si abre la cuenta para otra persona',k:'one',r:1,o:CU_YN},
    {en:'Are you a US citizen or tax resident?',es:'¿Es usted ciudadano o residente fiscal de los Estados Unidos?',x:1,k:'one',r:1,o:CU_YN},
  ]},
  {t:'experiencia',q:[
    {en:'Have you previously traded or invested in any financial products?',es:'¿Ha operado o invertido previamente en algún producto financiero?',x:1,k:'one',r:1,o:CU_YN},
    {en:'How would you describe your knowledge of trading and investing?',es:'¿Cómo describiría su conocimiento sobre trading e inversión?',k:'one',r:1,o:[['Beginner','Principiante'],['Basic','Básico'],['Intermediate','Intermedio'],['Advanced','Avanzado'],['Professional','Profesional']]},
    {en:'Approximately how long have you been trading or investing?',es:'¿Aproximadamente cuánto tiempo lleva operando o invirtiendo?',k:'one',r:1,o:[['I have no previous experience','No tengo experiencia previa'],['Less than 1 year','Menos de 1 año'],['1–3 years','1-3 años'],['3–5 years','3-5 años'],['More than 5 years','Más de 5 años']]},
    {en:'What is your primary reason for opening this account?',es:'¿Cuál es su principal motivo para abrir esta cuenta?',k:'one',r:1,o:[['Long-term investing','Inversión a largo plazo'],['Short-term trading','Trading a corto plazo'],['Diversifying my investments','Diversificar mis inversiones'],['Hedging existing investments','Cubrir inversiones existentes','protegerse de pérdidas en lo que ya tiene'],['Learning about financial markets','Aprender sobre los mercados financieros'],CU_OTRO]},
    {en:'Have you previously traded leveraged products (e.g. CFDs or Forex)?',es:'¿Ha operado previamente con productos apalancados (por ejemplo, CFD o Forex)?',k:'one',r:1,o:CU_YN},
    {en:'Are you aware that trading leveraged products, such as CFDs and Forex, carries a high level of risk and you may lose all of the money you invest?',es:'¿Es consciente de que operar con productos apalancados, como CFD y Forex, conlleva un alto nivel de riesgo y puede perder todo el dinero que invierta?',x:1,k:'one',r:1,o:CU_YN}, // x: se vio solo el principio
  ]},
  {t:'cómo quiere invertir',q:[
    {en:'Primary Investment Objective:',es:'Objetivo Principal de Inversión:',x:1,k:'one',r:1,o:[['Capital Growth','Crecimiento del Capital','que crezca su plata'],['Income','Ingresos','tener ingresos'],['Hedging','Cobertura','cubrirse'],['Speculation','Especulación'],['Capital Preservation','Preservación del Capital','cuidar su plata']]},
    {en:'Risk Tolerance:',es:'Tolerancia al Riesgo:',d:'cuánto riesgo acepta',k:'one',r:1,o:[['Low','Baja'],['Moderate','Moderada'],['High','Alta'],['Very High','Muy Alta']]},
    {en:'Investment Horizon:',es:'Horizonte de Inversión:',x:1,d:'por cuánto tiempo piensa invertir',k:'one',r:1,o:[['<1 year','<1 año','menos de 1 año'],['1-3 years','1-3 años'],['3-5 years','3-5 años'],['>5 years','>5 años','más de 5 años']]},
  ]},
  {t:'confirmaciones',q:[
    {en:'I confirm that all information provided is complete and accurate.',es:'Confirmo que toda la información proporcionada es completa y precisa.',d:'que todo lo que puso es verdad',k:'chk',r:1},
    {en:'I consent to the Company carrying out identity verification, sanctions screening, politically exposed person (PEP) screening, anti-money laundering and counter-terrorist financing checks, and any ongoing monitoring required to comply with applicable laws and regulations.',es:'Doy mi consentimiento para que la Empresa realice la verificación de identidad, el control de sanciones, el control de personas políticamente expuestas (PEP), las comprobaciones de prevención de blanqueo de capitales y financiación del terrorismo, así como cualquier seguimiento continuo necesario para cumplir con las leyes y normativas aplicables.',d:'que la empresa verifique su identidad y lo revise en las listas de sanciones, de PEP y de lavado de dinero, también más adelante',k:'chk',r:1},
    {en:'I acknowledge that trading in financial instruments, including leveraged products such as CFDs and Forex, involves a high level of risk and may result in the loss of all or part of my invested capital. I confirm that I understand these risks.',es:'Reconozco que operar con instrumentos financieros, incluidos productos apalancados como CFD y Forex, implica un alto nivel de riesgo y puede resultar en la pérdida total o parcial del capital invertido. Confirmo que entiendo estos riesgos.',d:'que entiende que puede perder parte o toda la plata que invierte',k:'chk',r:1},
    {en:'I confirm that I have read, understood and agree to be bound by the Terms and Conditions, the Client Agreement, the Risk Disclosure, the Privacy Policy and other applicable legal and regulatory disclosures of the Company.',es:'Confirmo que he leído, comprendido y acepto quedar vinculado por los Términos y Condiciones, el Acuerdo con el Cliente, la Divulgación de Riesgos, la Política de Privacidad y demás divulgaciones legales y regulatorias aplicables de la Empresa.',d:'que leyó y acepta los términos, el acuerdo con el cliente, los riesgos y la privacidad',k:'chk',r:1}, // en inglés no estaba el 2/12/2026: es nuestra traducción
  ]},
];
CU.forEach((P,i)=>P.q.forEach((q,j)=>q.id=`${i}-${j}`));
let cuP=0,cuAll=false,cuEnd=false;const cuA={}; // en memoria: lo marcado no se guarda
let cuLang=local.get('cuLang','es')==='en'?'en':'es'; // en qué idioma tiene la plataforma el cliente (el español, por defecto)
const cuT=x=>cuLang==='en'?x.en:x.es; // el texto como lo ve el cliente
const cuSub=(x,d)=>cuLang==='en'?x.es+(d?' · '+d:''):d||''; // abajo: en español lo que quiere decir; en inglés, el español
const cuCnt=P=>{const q=P.q.filter(x=>x.k==='one'||x.k==='chk');return [q.filter(x=>cuA[x.id]!=null).length,q.length]};
const cuFl=es=>flKey(es)?bandera(es):'';
function cuQHTML(q,n){
  const kind={txt:'lo escribe',date:'elige día, mes y año',one:`elige una de ${(q.o||[]).length}`,chk:'tilda la casilla'}[q.k];
  const opt=(o,i)=>{const x={en:o[0],es:o[1]},sub=cuSub(x,o[2]),pa=q.o===CU_PAISES;return `<button type="button" class="cu-op${cuA[q.id]===i?' on':''}" data-cuo="${q.id}" data-i="${i}">${pa?cuFl(o[1]):''}<span><b class="keep">${esc(cuT(x))}</b>${sub&&!(pa&&cuLang==='es')?`<small${pa?' class="keep"':''}>${esc(sub)}</small>`:''}</span></button>`};
  let body='';
  if(q.k==='one')body=`<div class="cu-ops${q.o.length>12?' many':''}">${q.o.map(opt).join('')}</div>`;
  else if(q.k==='chk'){const sub=cuSub(q,q.d);body=`<button type="button" class="cu-chk${cuA[q.id]?' on':''}" data-cuo="${q.id}" data-i="1"><span class="cu-box">${cuA[q.id]?ico('check'):''}</span><span><b class="keep">${esc(cuT(q))}</b>${sub?`<small>${esc(sub)}</small>`:''}</span></button>`}
  else if(q.k==='date')body=`<div class="cu-date">${(cuLang==='en'?['Day','Month','Year']:['día','mes (en inglés)','año']).map(t=>`<span class="cu-f keep">${t} ▾</span>`).join('')}</div>`;
  else body=`<div class="cu-f cu-fw">escribe acá</div>`;
  const sub=cuSub(q,q.d);
  return `<div class="cu-q">${q.k==='chk'?'':`<div class="cu-qh"><span class="cu-n">${n}</span><div class="cu-qt"><b class="keep">${esc(cuT(q))}${q.r?'<span class="cu-ast" aria-hidden="true"> *</span>':''}</b>${sub?`<small>${esc(sub)}</small>`:''}</div></div>`}
    <p class="cu-k">${q.k==='chk'?`<span class="cu-n">${n}</span>`:''}${kind} · ${q.r?'<b>obligatoria</b>':'opcional'}</p>${body}${q.n?`<p class="cu-nota">${esc(q.n)}</p>`:''}</div>`;
}
function cuPageHTML(i){
  const P=CU[i],[a,b]=cuCnt(P);let n=CU.slice(0,i).reduce((s,x)=>s+x.q.length,0);
  return `<section class="card cu-page" data-cupg="${i}"><div class="card-h"><h3>página ${i+1} de ${CU.length} · ${esc(P.t)}</h3><span class="grow"></span>${b?`<span class="cu-cnt${a>=b?' ok':''}">${a} de ${b} marcadas</span>`:''}</div>
    ${P.h?`<p class="cu-ph keep">${esc(cuLang==='en'?P.h[0]:P.h[1])}</p>`:''}
    ${P.q.map(q=>cuQHTML(q,++n)).join('')}
    ${cuAll?'':`<div class="cu-foot"><button type="button" class="btn" data-cugo="-1"${i?'':' disabled'}>← ${cuLang==='en'?'<span class="keep">BACK</span>':'volver'}</button><span class="grow"></span><button type="button" class="btn pri" data-cugo="1">${i<CU.length-1?(cuLang==='en'?'<span class="keep">NEXT</span>':'siguiente')+' →':'terminar'}</button></div>`}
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
      const lg=e.target.closest('[data-culang]');if(lg){cuLang=lg.dataset.culang;local.set('cuLang',cuLang);this.render({});return}
      if(e.target.closest('[data-cudocs]')){go('legal');return}
    });
  },
  render(){
    const steps=CU.map((P,i)=>{const [a,b]=cuCnt(P);return `<button type="button" class="cu-st${!cuAll&&!cuEnd&&i===cuP?' on':''}${b&&a>=b?' ok':''}" data-cup="${i}"><b>${i+1}</b><small>${esc(P.t)}</small></button>`}).join('');
    const done=`<section class="card cu-end"><div class="cu-endh">${ico('check')}<div><b>terminó las 8 páginas</b><small>En la plataforma, después le pide los documentos: identidad (POI) y domicilio (POR).</small></div></div>
      <div class="cu-foot"><button type="button" class="btn" data-cup="${CU.length-1}">← volver a la página 8</button><span class="grow"></span><button type="button" class="btn" data-cureset data-ic="0">empezar de nuevo</button><button type="button" class="btn pri" data-cudocs>qué documentos sirven</button></div></section>`;
    $('#cuBody').innerHTML=`<section class="card cu-nav"><div class="card-h"><h3>el cuestionario de la plataforma</h3><span class="grow"></span><button type="button" class="btn sm" data-cuall data-ic="0">${cuAll?'de a una página':'ver las 8 juntas'}</button><button type="button" class="btn sm" data-cureset data-ic="0">empezar de nuevo</button></div>
      <div class="cu-lang"><span>el cliente tiene la plataforma en</span><div class="seg" role="group" aria-label="Idioma de la plataforma del cliente"><button type="button" data-culang="es" class="${cuLang==='es'?'on':''}">español</button><button type="button" data-culang="en" class="${cuLang==='en'?'on':''}">inglés</button></div></div>
      <p class="cu-tip">El que le sale al cliente al abrir la cuenta, con las mismas palabras que ve él${cuLang==='en'?' en inglés; abajo, en español':''}. Lo que marques acá no se guarda en ningún lado. Las respuestas son del cliente: explicale qué le preguntan. En la plataforma, <b class="keep">${cuLang==='en'?'NEXT':'SIGUIENTE'}</b> no deja pasar sin las obligatorias (<span class="cu-ast">*</span>).</p>
      <div class="cu-steps">${steps}</div></section>
      ${cuEnd?done:cuAll?CU.map((P,i)=>cuPageHTML(i)).join(''):cuPageHTML(cuP)}`;
  },
};
