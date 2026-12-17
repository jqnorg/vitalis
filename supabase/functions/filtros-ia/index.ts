// Filtrar preguntando (el dueño, 14/12/2026: "una IA a la que preguntarle qué filtrar"; eligió la opción A).
// Recibe la pregunta y lo que se puede elegir en Ventas (marcas, afiliadores, campañas, países y los nombres de la mesa) y devuelve
// solo el filtro, que Vitalis vuelve a revisar contra esas listas antes de usarlo. A Anthropic va la pregunta y esas listas:
// nunca clientes ni IDs (en el modo razones van campañas y conteos sumados). La clave, en el secreto ANTHROPIC_API_KEY de esta función (no llega al navegador).
//   POST {q, hoy:'AAAA-MM-DD', opc:{marcas, afs, camps, paises, gente}}  →  {f:{periodo, desde, hasta, marca, afiliador, campana, pais, tipo, quien}}
//   POST {modo:'razones', q, hoy, desde, hasta, filas:[{n, campana, pais, veredicto, news, dep_de_10, antes_de_10, ftds_mesa, ftds_piso, lates, ftds_antes, hora}]}
//        → {items:[{n, veredicto:'ya'|'lates'|'despues', razon, consejo}]}  (Almendra: qué campañas filtrar y por qué; solo números de la mesa)
//   POST {modo:'charla', q, hoy, datos}  → {texto, columnas, filas:[{dato, valores}]}  (Almendra contesta con los números de la mesa que le manda la app)
//   POST {modo:'dia', hoy, datos}        → {saludo, mesa, atacar, lates}  (el resumen del día: frases sobre los números que ya armó la app)
//   POST {modo:'cierre', hoy, datos}     → {texto}  (el cierre de la jornada para el chat de la mesa)
//   POST {modo:'coaching', hoy, datos}   → {n, punto, porque, como_decirlo, para_la_semana}  (el coaching de un agente para el team leader)
//   POST {modo:'ir', q, hoy, datos:{soy, destinos:[{id, que}], gente}} → {destino, persona, periodo}  (el buscador de la barra: a qué lugar de la app ir)
//   POST {modo:'agente', hoy, ultima, messages} → {content, stop}  (Almendra con herramientas: pide números y Vitalis los calcula; ver armarAgente)
//   En los tres, `datos` son sumas armadas por la app (FTDs, lates, news, campañas, países, nombres de la mesa): nunca clientes ni IDs.
//   sin clave: {nokey:true}  ·  si no se pudo: {error} (la app usa entonces su lector sin IA)
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const PERIODOS = ['', 'hoy', 'ayer', 'sem', 'semp', 'd7', 'mes', 'mesp', 'd30', 'fechas'];
const S = { type: 'string' };
const SCHEMA = {
  type: 'object',
  properties: {
    periodo: { type: 'string', enum: PERIODOS },
    desde: S, hasta: S, marca: S, afiliador: S, campana: S, pais: S,
    tipo: { type: 'string', enum: ['', 'late', 'new'] },
    quien: S,
  },
  required: ['periodo', 'desde', 'hasta', 'marca', 'afiliador', 'campana', 'pais', 'tipo', 'quien'],
  additionalProperties: false,
};
const SYSTEM = `Traducís preguntas de agentes de ventas (español rioplatense) a un filtro de la pantalla Ventas de Vitalis.
Devolvé solo el filtro. Cada campo vacío ("") si la pregunta no lo pide.
- periodo: hoy · ayer · sem (esta semana) · semp (la semana pasada) · d7 (últimos 7 días) · mes (este mes) · mesp (el mes pasado) · d30 (últimos 30 días) · fechas (otras fechas: completá desde y hasta como AAAA-MM-DD, o AAAA-MM para un mes entero). Sin período: "".
- marca, afiliador, campana, pais: copiá exactamente un valor de la lista que te paso. Si no está en la lista, "".
- tipo: "late" (el depósito cayó otro día que el registro), "new" (mismo día), o "".
- quien: "me" (lo mío: mis, yo, mías), "all" (la mesa, todos, el equipo) o exactamente un nombre de la lista de gente. Si no se dice, "".
No inventes valores.`;

const list = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, n);

const SCHEMA_R = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { n: { type: 'integer' }, veredicto: { type: 'string', enum: ['ya', 'lates', 'despues'] }, razon: S, consejo: S },
        required: ['n', 'veredicto', 'razon', 'consejo'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};
const SYSTEM_R = `Sos Almendra, la ayudante de campañas de una mesa de ventas (agentes que llaman a leads registrados por afiliadores). Hablás en español rioplatense, corto, simple y cálido: muchos agentes no tienen muchas capacidades. A los registrados se les dice "leads" (nunca "clientes"). Nunca digas "dejó de ser new". Cada vez que nombres una campaña, nombrala con su afiliador, tal como te la paso (afiliador · campaña · país): hay campañas con el mismo nombre en distintos afiliadores. Nunca la nombres solo por su nombre.
Te paso campañas (afiliador · campaña · país) con sus números en un rango de fechas y en el rango anterior del mismo largo, ya ordenadas por Vitalis y cada una con su "veredicto" ya decidido: no cambies ni el orden ni el veredicto. Para cada una:
- veredicto: copiá el que viene en la fila ("ya": filtrala ya; "lates": deposita otro día, trae lates; "despues": dejala para después).
- razon: una o dos frases que expliquen ese veredicto con los números de esa fila (de cada 10 news cuántos depositan contra antes, FTDs de la mesa y del piso, lates). Usá los números tal como vienen: nunca inventes ni hagas cuentas (ni restas ni porcentajes).
- consejo: una frase concreta de qué hacer con la campaña (filtrarla, a qué hora), sin números nuevos. Nunca recomiendes leads sueltos.
"n" es el número de la fila. Devolvé todas las filas.`;
const num = (v: unknown) => (v != null && v !== '' && Number.isFinite(+(v as number)) ? Math.round(+(v as number) * 10) / 10 : null);
export function armarRazones(b: any) {
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(b?.hoy) ? b.hoy : new Date().toISOString().slice(0, 10);
  const fecha = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '');
  const t = (v: unknown, n: number) => String(v ?? '').replace(/\d{4,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const filas = (Array.isArray(b?.filas) ? b.filas : []).slice(0, 8).map((f: any, i: number) => ({
    n: i + 1, campana: t(f?.campana, 140), pais: t(f?.pais, 40), veredicto: ['ya', 'lates', 'despues'].includes(f?.veredicto) ? f.veredicto : '', news: num(f?.news), dep_de_10: num(f?.dep_de_10), antes_de_10: num(f?.antes_de_10),
    ftds_mesa: num(f?.ftds_mesa), ftds_piso: num(f?.ftds_piso), lates: num(f?.lates), ftds_antes: num(f?.ftds_antes), hora: t(f?.hora, 40),
  }));
  const user = `Hoy es ${hoy}. Rango: ${fecha(b?.desde)} a ${fecha(b?.hasta)}.\nPregunta: ${t(b?.q, 200)}\nFilas: ${JSON.stringify(filas)}`;
  return { filas, user };
}

// ---------- charla, día y cierre: Almendra habla sobre sumas que arma la app ----------
// los datos se limpian: solo números, textos cortos y listas chicas; cualquier número de 5 cifras o más (un ID) se borra
export function limpiar(v: unknown, prof = 0): unknown {
  if (prof > 5) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.replace(/\d{5,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (Array.isArray(v)) return v.slice(0, 40).map((x) => limpiar(x, prof + 1));
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v).slice(0, 40)) o[String(k).replace(/\d{5,}/g, ' ').slice(0, 40)] = limpiar(x, prof + 1);
    return o;
  }
  return null;
}
const VOZ = `Sos Almendra, la ayudante de una mesa de ventas (agentes que llaman a leads registrados por afiliadores; FTD = primer depósito; late = el FTD cayó otro día que el registro; "el piso" = las otras mesas). Los lates son buenos: cada late es una venta más (un lead de otro día que igual depositó). Más lates es mejor y menos lates es peor; nunca hables de los lates como algo malo ni propongas bajarlos. Hablás de campañas, afiliadores, países, horas y FTDs: nunca de leads sueltos ni de cuántos leads o news tiene cada persona, y nunca recomiendes buscar o llamar lates ni leads de un día (recomendá campañas). Hablás en español rioplatense, en minúscula salvo los nombres propios (países como Colombia o México, personas, afiliadores) y las siglas (FTD, FTDs, KYC), que van como se escriben siempre; corto, simple y cálido: muchos agentes no tienen muchas capacidades. Usá solo los números que te paso; si no están, decí que no lo sabés. Nunca inventes números ni nombres. A los registrados se les dice "leads" (nunca "clientes"). Nunca digas "dejó de ser new". Cada vez que nombres una campaña, nombrala con su afiliador, tal como te la paso (afiliador · campaña · país): hay campañas con el mismo nombre en distintos afiliadores. Nunca la nombres solo por su nombre.`;
const SYSTEM_C = VOZ + `
Te pregunta alguien de la mesa. "yo" en los datos es quien pregunta. Contestá exactamente lo que pregunta (si pide un país, solo ese país; si pide "la que más", nombrala primero) y después profundizá como una analista que conoce la mesa: en "texto", de tres a seis frases, con los números que importan en negrita usando **así**:
- primero la respuesta directa, con su número;
- después lo que la hace interesante: contra el rango anterior o el mes pasado, contra el piso, la tendencia de las semanas, el afiliador detrás, la hora fuerte, y el porqué con números (por ejemplo: muchos news pero pocos depositan, o pocos news que convierten muy bien);
- cerrá con una recomendación concreta (qué campaña, a qué hora, qué mirar).
Si en los datos viene "respuesta", es la respuesta que ya calculó Vitalis: decila primero con esos mismos números y profundizá solo con los números que están en los datos; no hagas cuentas nuevas (ni restas, ni sumas, ni porcentajes) y dejá columnas y filas vacías (la tabla la pone Vitalis).
Usá "campanas", "por_afiliador", "por_pais" y "tendencias" cuando estén. Una campaña con menos de 8 news no alcanza para hablar de conversión: decilo si es el caso. Si sirve comparar, armá una tabla chica: "columnas" (los encabezados de los valores, como "al 14/12", "al 14/11", "diferencia") y "filas" (cada una con "dato" y "valores" en el mismo orden). En la tabla, cada valor va solo (un número o un texto muy corto), sin ** ni otra marca. Si no hace falta tabla, columnas y filas vacías.`;
const SYSTEM_D = VOZ + `
Armá el resumen del día para quien abre Vitalis a la mañana. Cada campo, una o dos frases cortas:
- saludo: "buen día, <nombre>" y una frase de ánimo concreta (sin exagerar).
- mesa: cómo viene la mesa en el mes contra el target y cuánto hace falta por día; si hay, cómo viene la persona.
- atacar: qué campaña atacar primero y por qué (de la lista "campanas", la primera que convenga), con la hora fuerte si está.
- lates: siempre "".`;
const SYSTEM_K = VOZ + `
Escribí el final del cierre de la jornada para el chat de toda la mesa. Los números (FTDs de hoy, quién vendió, el mes contra el target, la campaña del día) ya los escribe Vitalis arriba: vos escribí 2 o 3 renglones cortos SIN NINGÚN NÚMERO (ni en cifras ni en letras): una felicitación concreta (podés nombrar a quien vendió) y un ánimo o una idea para mañana que no repita lo de arriba. Nunca retes a nadie ni nombres a quien no vendió. Sin títulos, sin ** ni otras marcas: el chat no las muestra.`;
const SYSTEM_O = VOZ + `
Ayudás al team leader con el coaching de la semana de un agente: 10 minutos, un solo punto. Te paso los números de la semana del agente contra la mesa (sumas, nunca leads) y sus puntos flojos numerados.
- n: el número del punto flojo que elegís (el que más FTDs puede sumar y que el agente puede cambiar esta semana); 0 si ninguno sirve.
- punto: el punto en una frase, en tercera persona, con su número contra la mesa (por ejemplo: "en México convierte 1,1 de cada 10 y la mesa 2,3").
- porque: una o dos frases con el porqué probable, cruzando otros números (velocidad al new, minutos hablados, franja, campañas que la mesa vendió y él no, quién de la mesa lo hace mejor), en porcentajes y campañas, nunca cuántos leads tiene. Si algo es una suposición, decilo.
- como_decirlo: cómo abrir la charla, para el team leader, empezando por algo que hizo bien si lo hay. Nunca retes ni compares para humillar.
- para_la_semana: un acuerdo concreto y medible para esta semana.
` + "Si hay pocos datos (menos de 2 días), decilo en porque. Nunca digas cuántos leads o news tiene el agente.";
const SCHEMA_O = { type: 'object', properties: { n: { type: 'integer' }, punto: S, porque: S, como_decirlo: S, para_la_semana: S }, required: ['n', 'punto', 'porque', 'como_decirlo', 'para_la_semana'], additionalProperties: false };
const SCHEMA_C = {
  type: 'object',
  properties: {
    texto: S,
    columnas: { type: 'array', items: S },
    filas: { type: 'array', items: { type: 'object', properties: { dato: S, valores: { type: 'array', items: S } }, required: ['dato', 'valores'], additionalProperties: false } },
  },
  required: ['texto', 'columnas', 'filas'],
  additionalProperties: false,
};
const SCHEMA_D = { type: 'object', properties: { saludo: S, mesa: S, atacar: S, lates: S }, required: ['saludo', 'mesa', 'atacar', 'lates'], additionalProperties: false };
const SCHEMA_K = { type: 'object', properties: { texto: S }, required: ['texto'], additionalProperties: false };
// el buscador de la barra (el dueño, 17/12/2026: "mostrame las ventas de Santiago Pa y te lleve al lugar donde verlas"): de lo que
// escribió, a qué lugar de la app ir. La app manda los lugares que ve ese rol y los nombres de la mesa, y revisa lo que vuelve.
const SYSTEM_I = `Sos Almendra, la ayudante de Vitalis, la app de una mesa de ventas. Alguien escribió en el buscador lo que quiere ver. En "destinos" están los lugares de la app (id y qué se ve ahí), en "gente" los nombres de la mesa y en "soy" el rol de quien pregunta. Respondé:
- destino: el id exacto del lugar de "destinos" donde eso se ve. "almendra" si lo que pide es un número, un ranking, una comparación o un porqué más que un lugar ("¿quién vendió más?", "¿cuánto falta para el target?", "¿por qué bajó la conversión?"), o si ningún lugar sirve.
- persona: el nombre tal cual está en "gente" si nombra a alguien de la mesa (aunque lo escriba incompleto, sin tilde o con un error); "" si habla de sí mismo, de toda la mesa o de nadie.
- periodo: "hoy", "ayer", "semana", "semana_pasada", "mes" o "mes_pasado" si lo dice; si no, "".
"mi mesa", "el equipo" o "todos" es toda la mesa (los destinos de la mesa), no una persona. Nunca inventes un id ni un nombre que no esté en las listas.`;
const SCHEMA_I = { type: 'object', properties: { destino: S, persona: S, periodo: { type: 'string', enum: ['', 'hoy', 'ayer', 'semana', 'semana_pasada', 'mes', 'mes_pasado'] } }, required: ['destino', 'persona', 'periodo'], additionalProperties: false };
export const MODOS: Record<string, { system: string; schema: unknown; max: number }> = {
  charla: { system: SYSTEM_C, schema: SCHEMA_C, max: 2500 },
  dia: { system: SYSTEM_D, schema: SCHEMA_D, max: 1200 },
  cierre: { system: SYSTEM_K, schema: SCHEMA_K, max: 1200 },
  coaching: { system: SYSTEM_O, schema: SCHEMA_O, max: 1500 },
  ir: { system: SYSTEM_I, schema: SCHEMA_I, max: 600 },
};
export function armarDatos(b: any) {
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(b?.hoy) ? b.hoy : new Date().toISOString().slice(0, 10);
  let d = JSON.stringify(limpiar(b?.datos ?? {}));
  if (d.length > 24000) d = d.slice(0, 24000);
  const q = String(b?.q ?? '').replace(/\d{4,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  const conQ = b?.modo === 'charla' || b?.modo === 'ir'; // los modos que llevan la pregunta de la persona
  const user = `Hoy es ${hoy}.\nDatos: ${d}` + (conQ ? `\n\nPregunta: ${q}` : '');
  return { q, user, ok: d.length > 2 && (!conQ || q.length >= 2) };
}

// ---------- agente: Almendra con herramientas (el dueño, 16/12/2026: "las respuestas son muy tontas e interpreta muy pocas";
// eligió "Haiku con herramientas. Pero mejoremoslo lo mejor posible"). Ella pide los números que necesita; las herramientas
// las calcula Vitalis en el navegador (almagente.js) con lo que ya tiene cargado y le devuelve sumas: nunca leads ni IDs.
// El navegador manda la charla entera en cada vuelta (con los bloques de pensamiento tal cual) y esta función la pasa a Claude
// con el mismo system y las mismas herramientas (no cambian entre vueltas).
//   POST {modo:'agente', hoy, ultima, messages}  →  {content, stop}  (content: lo que devolvió Claude, tal cual)
const STR = { type: 'string' }, INT = { type: 'integer' };
const obj = (props: Record<string, unknown>) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
export const AG_TOOLS = [
  {
    name: 'ventas',
    description: 'FTDs (ventas) y lates contados por Vitalis. Sirve para quién vende más, cuántos, cuándo, de qué campaña, afiliador o país, y para comparar con el período anterior. Se puede filtrar y agrupar hasta por dos cosas. Los campos que no uses van vacíos ("", [] o false).',
    strict: true,
    input_schema: obj({
      desde: { ...STR, description: 'AAAA-MM-DD, o AAAA-MM para el mes entero. Vacío = este mes hasta hoy.' },
      hasta: { ...STR, description: 'AAAA-MM-DD o AAAA-MM. Vacío = igual que desde (o hoy si desde está vacío).' },
      de: { type: 'string', enum: ['mesa', 'piso', 'todo'], description: 'mesa = solo nuestra mesa; piso = solo las otras mesas; todo = todo el piso, la nuestra incluida (para rankings de "todo el piso").' },
      agrupar: { type: 'array', items: { type: 'string', enum: ['vendedor', 'mesa', 'campana', 'afiliador', 'pais', 'marca', 'tipo', 'dia', 'semana', 'mes', 'hora', 'dia_semana'] }, description: 'Hasta dos. vendedor = cada agente (del piso, el Sales Rep del CRM); mesa = cada mesa; tipo = new o late; hora = hora de Uruguay. Vacío = solo el total.' },
      vendedor: { ...STR, description: 'Filtrar por un vendedor (nombre o parte), o "yo" para quien pregunta. Vacío = todos.' },
      pais: { ...STR, description: 'Filtrar por país. Vacío = todos.' },
      afiliador: { ...STR, description: 'Filtrar por afiliador. Vacío = todos.' },
      campana: { ...STR, description: 'Filtrar por nombre de campaña (sin afiliador ni país). Vacío = todas.' },
      marca: { ...STR, description: 'Filtrar por marca (Novara, Trade24Seven). Vacío = todas.' },
      tipo: { type: 'string', enum: ['', 'new', 'late'], description: 'Solo new o solo late. Vacío = los dos.' },
      comparar: { type: 'boolean', description: 'true = suma ftds_antes y diferencia contra el período anterior del mismo largo.' },
      max_filas: { ...INT, description: 'Cuántas filas como mucho (1 a 40). 0 = 20.' },
    }),
  },
  {
    name: 'conversion',
    description: 'Los news (leads registrados) de nuestra mesa en el CRM y cuántos depositaron, con "de_cada_10", contra el período anterior; además FTDs de la mesa y del piso. Sirve para conversión, tráfico, qué campaña, afiliador o país anda mejor o peor. Hasta 92 días. Solo Novara. Del piso no hay news.',
    strict: true,
    input_schema: obj({
      desde: { ...STR, description: 'AAAA-MM-DD o AAAA-MM. Vacío = este mes hasta hoy.' },
      hasta: { ...STR, description: 'AAAA-MM-DD o AAAA-MM. Vacío = igual que desde (o hoy).' },
      agrupar: { type: 'string', enum: ['campana', 'afiliador', 'pais', 'total'] },
      pais: { ...STR, description: 'Filtrar por país. Vacío = todos.' },
      afiliador: { ...STR, description: 'Filtrar por afiliador. Vacío = todos.' },
      campana: { ...STR, description: 'Filtrar por nombre de campaña. Vacío = todas.' },
      orden: { type: 'string', enum: ['news', 'conversion', 'ftds'], description: 'Cómo ordenar las filas.' },
      max_filas: { ...INT, description: '1 a 40. 0 = 15.' },
    }),
  },
  {
    name: 'metas',
    description: 'El target de la mesa en un mes: FTDs, cuánto falta, días hábiles que quedan, FTDs por día para llegar, el cierre al ritmo de ahora y dónde tendría que estar hoy. También el target y los FTDs de quien pregunta (el de otro agente no se puede saber).',
    strict: true,
    input_schema: obj({ mes: { ...STR, description: 'AAAA-MM. Vacío = este mes.' } }),
  },
  {
    name: 'responder',
    description: 'La respuesta final para quien preguntó. Usala una sola vez, cuando ya tenés los números.',
    strict: true,
    input_schema: obj({
      texto: { ...STR, description: 'De una a cuatro frases cortas. Los números importantes en negrita con **así**.' },
      columnas: { type: 'array', items: STR, description: 'Encabezados de la tabla (hasta 4, cortos). [] si no hace falta tabla.' },
      filas: { type: 'array', items: obj({ dato: STR, valores: { type: 'array', items: STR } }), description: 'Hasta 10 filas: dato = el nombre; valores = un valor corto por columna, en el mismo orden. [] si no hay tabla.' },
    }),
  },
];
export const SYSTEM_A = `Sos Almendra, la ayudante de una mesa de ventas: agentes que llaman a leads registrados por afiliadores. Te pregunta alguien de la mesa (en "Datos de hoy" está quién) y vos contestás con los números de Vitalis.

Palabras:
- FTD = una venta (el primer depósito de un lead). "ventas", "depósitos" y "FTDs" son lo mismo.
- late = un FTD que cayó otro día que el registro del lead. Los lates son buenos: cada late es una venta más. Más lates es mejor.
- new / news = leads recién registrados. "conversión" = de cada 10 news, cuántos depositaron (herramienta conversion).
- nuestra mesa = la de quien pregunta. "el piso" = las otras mesas. "todo el piso" o "en todo el piso" = todas las mesas, la nuestra incluida (de: "todo").
- "yo", "llevo", "mis" = quien pregunta. "llevamos", "la mesa", "vamos" = nuestra mesa.
- campaña = afiliador · campaña · país.

Cómo trabajás:
1. Pensá qué números necesitás y pedilos con las herramientas (ventas, conversion, metas). Podés pedir varias a la vez. Nunca contestes un número sin pedirlo.
2. Interpretá la pregunta con sentido común. Sin fechas, es este mes hasta hoy. "quién vende más" = ventas agrupadas por vendedor. "a qué hora" = agrupar por hora. "contra noviembre" o "contra el mes pasado" = el mismo tramo de días de ese mes (pedí los dos con ventas). Si la pregunta es corta ("¿y en México?", "¿y la semana pasada?"), completala con la charla anterior.
3. Si una herramienta devuelve poco o nada, probá otra forma (otro agrupado, otras fechas) antes de rendirte.
4. Terminá siempre con la herramienta responder.

Cómo contestás (en responder):
- Primero la respuesta directa a lo que preguntó, con su número. Después, si suma, un dato que la haga útil (contra antes, el puesto de nuestra mesa o de quien pregunta, la diferencia). De una a cuatro frases.
- Usá los números tal como vienen de las herramientas (los puestos, totales y diferencias ya vienen hechos). No hagas cuentas propias: ni restas, ni sumas, ni porcentajes.
- Si piden una lista, un ranking o una comparación, armá la tabla: "dato" es el nombre y "valores" números cortos (hasta 10 filas, hasta 4 columnas).
- No des consejos ni recomendaciones que nadie pidió. Nunca mandes a preguntarle a otra persona.
- Si un dato de verdad no existe (lo dicen las notas de la herramienta o no hay herramienta para eso), decilo en una frase y contestá lo que sí se puede.
- Si son pocos datos (pocos FTDs, menos de 8 news), decilo.
- Las horas son de Uruguay salvo que digas la del país (hora_en_el_pais). Las fechas, como 14/12.

Reglas:
- Español rioplatense, cálido y simple: muchos agentes no tienen muchas capacidades. En minúscula salvo nombres propios (personas, países, afiliadores, marcas) y siglas (FTD, FTDs).
- Se dice "leads", nunca "clientes". Nunca hables de leads sueltos ni de IDs, ni propongas llamar o buscar leads.
- Cada campaña se nombra completa, como viene (afiliador · campaña · país).
- El target de otro agente no se sabe: solo el de la mesa y el de quien pregunta.
- Nunca digas "dejó de ser new". Nunca retes a nadie.`;
const tx = (v: unknown, n: number) => String(v ?? '').replace(/\d{5,}/g, '').slice(0, n);
// la charla que manda el navegador: solo lo que puede venir de Almendra o de Vitalis, sin números de 5 cifras en lo que escribe Vitalis
export function armarAgente(b: any) {
  const M = Array.isArray(b?.messages) ? b.messages.slice(-24) : [];
  const out: any[] = [];
  for (const m of M) {
    if (m?.role === 'user') {
      // una pregunta, o la última con los datos de hoy (agContexto); nada de textos largos: no es un chat libre con la clave
      if (typeof m.content === 'string') out.push({ role: 'user', content: /^Datos de hoy: /.test(m.content) ? tx(m.content, 5000) : tx(m.content, 300) });
      else if (Array.isArray(m.content)) {
        const c = m.content.slice(0, 16).filter((x: any) => x?.type === 'tool_result' && typeof x.tool_use_id === 'string').map((x: any) => ({
          type: 'tool_result', tool_use_id: x.tool_use_id.slice(0, 120), content: tx(x.content, 12000), ...(x.is_error ? { is_error: true } : {}),
        }));
        if (c.length) out.push({ role: 'user', content: c });
      }
    } else if (m?.role === 'assistant') {
      if (typeof m.content === 'string') out.push({ role: 'assistant', content: tx(m.content, 1500) });
      else if (Array.isArray(m.content)) {
        const c = m.content.filter((x: any) => ['thinking', 'redacted_thinking', 'text', 'tool_use'].includes(x?.type)); // tal cual: los bloques de pensamiento no se tocan
        if (c.length) out.push({ role: 'assistant', content: c });
      }
    }
  }
  const largo = JSON.stringify(out).length;
  const ok = out.length > 0 && out[0].role === 'user' && out[out.length - 1].role === 'user' && largo < 90000 && out.filter((m) => typeof m.content === 'string' && m.role === 'user' && /^Datos de hoy: /.test(m.content)).length === 1 && out.every((m, i) => !i || m.role !== out[i - 1].role);
  return { messages: out, ok, ultima: !!b?.ultima };
}

export function armar(b: any) {
  const q = String(b?.q ?? '').replace(/\d{4,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200); // los números largos (IDs) no salen
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(b?.hoy) ? b.hoy : new Date().toISOString().slice(0, 10);
  const o = b?.opc || {};
  const L = { marcas: list(o.marcas, 20), afiliadores: list(o.afs, 200), campanas: list(o.camps, 300), paises: list(o.paises, 40), gente: list(o.gente, 40) };
  const user = `Hoy es ${hoy}.\n` + Object.entries(L).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n') + `\n\nPregunta: ${q}`;
  return { q, user };
}

// solo alguien que entró con su PIN (no basta con la clave pública): verify_jwt ya revisó la firma del token en la puerta;
// acá se pide que sea de una sesión de usuario (role authenticated, con sub). Sin llamadas de vuelta a Supabase: la primera
// versión leía /auth/v1/user y el perfil, y en la función publicada esa lectura se quedaba sin respuesta (403 a los 4 s).
// En Vitalis no hay registro con email: toda sesión es de alguien cargado en una mesa.
function activo(req: Request) {
  try {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').split('.')[1] || '';
    const p = JSON.parse(atob(t.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(t.length / 4) * 4, '=')));
    return p?.role === 'authenticated' && typeof p?.sub === 'string' && p.sub.length > 10;
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });
  if (req.method !== 'POST') return json({ error: 'solo POST' }, 405);
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ nokey: true });
  if (!activo(req)) return json({ error: 'sin permiso' }, 403);
  let b: any = {};
  try { b = await req.json(); } catch { return json({ error: 'sin pregunta' }, 400); }
  if (b?.modo === 'agente') {
    const G = armarAgente(b);
    if (!G.ok) return json({ error: 'sin pregunta' }, 400);
    try {
      const client = new Anthropic({ timeout: 22000, maxRetries: 0 }); // el navegador espera hasta 25 s por vuelta
      const r = await client.messages.create({
        model: 'claude-haiku-5-5',
        max_tokens: 8000,
        system: SYSTEM_A,
        tools: AG_TOOLS,
        tool_choice: G.ultima ? { type: 'none' } : { type: 'auto' }, // en la última vuelta, que conteste con lo que tiene
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        messages: G.messages,
      } as any);
      if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens') return json({ error: 'no entendí (' + r.stop_reason + ')' }, 422);
      console.log('filtros-ia agente', r.usage?.input_tokens, r.usage?.cache_read_input_tokens, r.usage?.output_tokens);
      return json({ content: r.content, stop: r.stop_reason });
    } catch (e) {
      console.error('filtros-ia agente:', e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : (e as Error).message);
      return json({ error: 'no se pudo preguntar' }, 502);
    }
  }
  const razones = b?.modo === 'razones', M = MODOS[String(b?.modo || '')] || null;
  const A = razones ? armarRazones(b) : null, D = M ? armarDatos(b) : null, F = razones || M ? null : armar(b);
  if (A ? !A.filas.length : D ? !D.ok : F!.q.length < 2) return json({ error: 'sin pregunta' }, 400);
  try {
    const client = new Anthropic({ timeout: b?.modo === 'charla' || b?.modo === 'coaching' ? 15000 : razones || M ? 11000 : 7000, maxRetries: 0 }); // el navegador espera 10 s (las razones, 12; las charlas, 16)
    const r = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: M ? M.max : razones ? 4096 : 2048,
      system: M ? M.system : razones ? SYSTEM_R : SYSTEM,
      messages: [{ role: 'user', content: M ? D!.user : razones ? A!.user : F!.user }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: M ? M.schema : razones ? SCHEMA_R : SCHEMA } },
    } as any);
    if (r.stop_reason !== 'end_turn') return json({ error: 'no entendí (' + r.stop_reason + ')' }, 422);
    const t = r.content.find((c: any) => c.type === 'text') as any;
    const out = JSON.parse(t?.text || '{}');
    console.log('filtros-ia', M ? b.modo : razones ? 'razones' : 'filtro', r.usage?.input_tokens, r.usage?.output_tokens);
    return json(M ? out : razones ? { items: out.items || [] } : { f: out });
  } catch (e) {
    console.error('filtros-ia:', e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : (e as Error).message);
    return json({ error: 'no se pudo preguntar' }, 502);
  }
});
