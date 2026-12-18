# Vitalis — instrucciones para trabajar en este repo

Vitalis es el asistente de ventas de la mesa **Team Matías** (12 agentes + 1 team leader): una web (`app/src/*` → `site/`, en Cloudflare Workers), una base en Supabase (`supabase/vitalis.sql`) y una extensión de Chrome (`extension/*`) que lee el CRM. El nombre es por un excompañero que siempre cebaba mates. El dueño (Joaquín Or, admin) pide cambios en español rioplatense; las respuestas y los textos de la app van en ese mismo español, cortos y sin explicaciones de más (la ayuda vive en el modal `?`).

**Para qué existe** (el dueño, 6/12/2026; el detalle y el camino de un cliente en `docs/claude/proposito.md`, que se lee antes de decidir algo de producto): ordenar y aclarar los procesos que en la empresa están mal organizados, ser el "amigo" del agente en su jornada, y traducir el CRM, que es muy crudo, para encontrar debilidades y oportunidades de venta.

**Siempre, pensando en los agentes: muchos no tienen muchas capacidades.** Todo tiene que ser demasiado intuitivo: una acción clara por pantalla, palabras simples, botones grandes, nada que haya que aprender ni configurar (lo pidió el dueño, noviembre 2026).

**Antes de cambios visuales grandes, mostrarle opciones en capturas y preguntar** (skill `opciones-en-capturas`): descartó un rediseño hecho sin consultar.

## Este archivo es el índice: el detalle de cada parte está en `docs/claude/`
Antes de tocar una parte, leé su archivo (si el cambio toca varias, todas). Ahí está cómo funciona, qué pidió el dueño, con sus palabras y la fecha, y lo que ya descartó.

| Archivo | Qué tiene |
|---|---|
| `docs/claude/proposito.md` | **Para qué existe Vitalis**, el camino de un cliente, el día del agente y del team leader, y qué hace Vitalis en cada paso |
| `docs/claude/diseno.md` | Temas (noche Hack The Box, claro Revolut), letra, minúsculas, íconos, banderas, el menú lateral |
| `docs/claude/ficha.md` | **La ficha de cada agente**: día · semana · mes contra la mesa, dónde puede vender más, el calendario; quién ve qué |
| `docs/claude/yo.md` | **"yo" es la ficha** (resumen · ventas · turnos · la semana · sueldo), el menú de tres (yo · Almendra · equipo) y **el buscador de la barra** con preguntas a Almendra |
| `docs/claude/equipo.md` | **Equipo en tres solapas** (la mesa · qué filtrar · gestión): qué hay en cada una, el período único, lo que cuelga de cada solapa y los nombres viejos (piso, filtros, radar) |
| `docs/claude/pantallas.md` | Menú (sin atajos de teclado), home, Manager, mis números, avisos, targets de la mesa |
| `docs/claude/crm.md` | Clientes del CRM (news y FTDs), New/Talking, cliente actual, sin nombres de clientes |
| `docs/claude/piso-estacion.md` | El piso (depósitos de las otras mesas, el piso contra la mesa) y la estación del team leader |
| `docs/claude/turno.md` | Entrada, descansos, baño, pedir ayuda, descuentos y "¿estabas en los 10?", llamadas, RMO, cierre del día |
| `docs/claude/rmo.md` | El RMO medido: llamadas repetidas, el fin del día y la salida sin marcar, la media y los 10 sin marcar, **las franjas t1 · t2 · t3 (tercios de la mesa)**, **VoiceSpin (la cuarta línea)** |
| `docs/claude/agenda-tareas.md` | Agendar, la hora de cada país, agendas vencidas, tareas |
| `docs/claude/analisis.md` | La mesa, Gerencia, historial, análisis de la semana, filtros |
| `docs/claude/previa-coaching.md` | La previa y el coaching de la semana |
| `docs/claude/campanas.md` | Campañas (afiliador · campaña · país), **el 🔥: qué campaña filtrar ahora y por qué (para traer lates)**, el Radar y la hora de cada país |
| `docs/claude/almendra.md` | **Almendra** (la IA): resumen del día en home, avisos de campañas, preguntas con números, agendados que pueden depositar, cierre en Toda la mesa |
| `docs/claude/chat.md` | Chat, encuestas, GIFs y audios, compartir, social, Vitalis (el bot) |
| `docs/claude/banking.md` | ¿Cómo paga el cliente?, procesadores, bancos, efectivo, carpetas, fallas |
| `docs/claude/docs-legal.md` | Docs (POI/POR) y el cuestionario de la plataforma |
| `docs/claude/kb.md` | Knowledgebase |
| `docs/claude/cuentas.md` | Entrada con PIN, roles, varias mesas, sesión vencida, bloquear, registro de accesos |
| `docs/claude/sueldo.md` | Dólar BROU, aguinaldo, cobro, faltas |
| `docs/claude/extension.md` | La extensión de Chrome: avisos, CRM, estación, cuándo toca el CRM |
| `docs/claude/extension-ficha.md` | La extensión: mini ficha en el CRM, la línea que toca, tablero, estética |
| `docs/claude/prueba.md` | La extensión de prueba (vTL y vAgente) para otras mesas |
| `docs/claude/velocidad.md` | Arranque, caché, tiempo real, modo quieto, actualización sola |
| `docs/claude/amigo.md` | Amigo invisible de la mesa: anotarse, lista de deseos, sorteo, mensajes anónimos |
| `docs/claude/leads.md` | **Leads exactos**: la pestaña Leads de la estación recorre la lista entera del CRM; de quién es cada lead y cuáles ya no son de la mesa |
| `docs/claude/avisos-tl.md` | **Mis avisos del team leader**: qué le llega a la extensión (cada new, minutos del sin gestionar, FTDs, agendas, descansos, sonido, no molestar) |
| `docs/claude/enlaces.md` | **Enlaces directos**: cada sección y rincón tiene su dirección (`#vista?clave=valor`), atrás y adelante, qué nunca va en una dirección |
| `docs/claude/mesas.md` | **Todas las mesas se ven entre sí**: el interruptor "mi mesa · todas las mesas" en la mesa, el chat de todo el piso y **los privados entre mesas**; qué se ve de otra mesa y qué nunca |
| `docs/claude/perfil.md` | **Cada nombre es un perfil**: dónde un nombre se toca (`pfA`, `nmB`) y dónde no, el @, y el perfil de alguien de otra mesa (solo FTDs) |

**Cómo mantenerlo**: cada cambio se anota en el archivo de su parte (qué hace, nombres del código, las palabras del dueño y la fecha), no acá. Acá solo va lo que vale para todo. Este archivo no pasa de 150 renglones; un archivo de `docs/claude/` que pase de ~20 KB se parte en dos y se suma a la tabla.

## Reglas que no se rompen
- **Todavía no está blanqueado con gerencia**: del CRM **solo se lee** (nunca escribir, tocar botones que cambien algo ni cargar datos ahí), nada fuera de la jornada (desde el 17/12/2026 la extensión toca el CRM todos los días de 8:30 a 00:30, ver `extension.md`) y nada que llame la atención.
- **Sin nombres de clientes**: el cliente es su ID y su país (ver `crm.md`).
- `app/config.json` tiene la URL y la clave **publishable** (pública). Jamás commitear la clave secret/service_role.
- Nunca habilitar el registro con email, nunca cargar ni resetear PINs, nunca escribir contraseñas.
- Lo nuevo de la base se aplica con migraciones re-ejecutables que no borran datos, y **la app nueva se fija si existe** (como `dedOk`, `chatDelOk`, `foldOk`): si la migración se atrasa, lo nuevo no se ofrece y nada se rompe.
- **El mínimo y qué ve la persona en el anuncio son "casi lo fundamental de vitalis"** (el dueño, 7/12/2026): no se sacan de donde estén (ver `proposito.md`).
- **Lo que el dueño descartó no vuelve sin que lo pida**: la Cola y los grupos de status (Vitalis es solo news y FTDs), la sección Cliente, el pool con estrellas, la Bandeja y "para hacer ahora", los mensajes para el cliente en docs, la regla/tema/guía del día en la previa, Campañas como sección, los bancos por defecto en banking, los clientes (y cuántos) en el 🔥, la etiqueta "dejó de ser new" (15/12/2026: "quiero que deje de existir"). El detalle, en el archivo de cada parte.

## Diseño en una línea (el detalle en `diseno.md`)
Noche es el tema de todos: el azul noche de Hack The Box (fondo `#101927`, tarjetas `#1a2332`, casillas `#242f40`) con **el morado del logo `#7c5cf5`** en lo elegido; claro es la estética Revolut. Desde el 12/12/2026, **grande y con aire**: letra **Instrument Sans** (bold en títulos; Geist Mono solo en IDs y la hora), tarjetas muy redondeadas con sombra y botones en pastilla; la letra no se cambia sin que el dueño lo pida. **Todo en minúscula salvo siglas y nombres propios** (`lowerize`; en las pruebas `LowStr`). Íconos de trazo en títulos y botones, banderas SVG propias. Sin barras de color ni mayúsculas espaciadas. "vitalis" en minúscula y bold.

## Datos que se usan en todos lados
- **Se dice "lead", nunca "cliente"** (el dueño, 15/12/2026: "Los clientes se llaman leads y así se llamarán en Vitalis"): en todo texto de la app, la extensión y Almendra. Quedan "cliente" solo los textos oficiales de la plataforma (cuestionario) y el "número de cliente" de las boletas de servicios; en el código, los nombres (`clientes`, `curCl`, `crm_clients`) no cambian.
- Ventas (`sales`) compartidas en la mesa; `settings`, `adjustments`, `agenda`, `shifts` privados de cada uno.
- En la app: `team` = todas las ventas de la mesa, `ftds` = las mías (sueldo, inicio, turnos usan `ftds`).
- Late = el FTD cae otro día calendario que el registro (confirmado por la empresa: un boleto en efectivo pagado al día siguiente es late).
- Trade24Seven quedó como archivo: se trabaja solo con Novara. Filtros arranca en Novara (`flBrand2`); la cola, la ficha y la conversión no usan Trade24Seven (`isArch`). El sueldo y la mesa cuentan todo.

## Flujo de cada cambio
1. Editar `app/src/*` (app) o `extension/*` (extensión de Chrome). **Nunca** editar `site/` a mano.
2. `python3 app/build.py` → regenera `site/` (incluye `site/vitalis-extension.zip`).
3. Probar (ver abajo). Si se tocó la extensión, subir `version` en `extension/manifest.json`.
4. Commit y `git push` a `main`. Vitalis vive en **https://vitalis.joaquin-or24.workers.dev** (Cloudflare Workers, sirve `site/`); Netlify (proyecto `vitaliscrm`, https://vitaliscrm.netlify.app) sigue publicando `site/` mientras dure el cambio.
5. Si cambió `supabase/vitalis.sql`, aplicarlo con el conector de Supabase (`apply_migration` en el proyecto `vitalis`, exmxdkiqodxjqkhdykpj) justo después del push y verificarlo (es re-ejecutable; no borra datos). Sin conector, el dueño lo pega en SQL Editor → Run. **Si la app nueva llama a una función o tabla nueva, la migración va antes del push** (si no, esas llamadas fallan hasta que se aplique).
6. Anotar el cambio en su archivo de `docs/claude/` (y en la tabla de arriba si es una parte nueva).

Todo esto, paso por paso, en la skill `subir-cambio`; la base, en `migracion-supabase`; un error que reporta el dueño, en `arreglar-error`. **Antes de subir un cambio que toca más de un archivo o la base, pasale el diff al agente `revisor`** (`.claude/agents/revisor.md`: solo lee y devuelve lo que encontró).

## Pruebas
- `cd test && npm ci && node sql.test.mjs` — permisos/RLS con Postgres local (PGlite). Tienen que pasar todas.
- `node test/server.mjs 54321` — Supabase de prueba (PostgREST + RPC + auth mínimos sobre PGlite, con el mismo SQL) que además sirve `site/`. Todos entran con PIN 0000.
- `cd test && python3 e2e.py` (app entera) y `python3 e2e_ext.py` (extensión) con Playwright + Chrome headless. Mirar las capturas de `test/shots/` después de cambios visuales. **`e2e.py` vive el lunes 30/11/2026** (`FAKE_AT`: los datos de ejemplo son de noviembre; el reloj del navegador con `clock.set_system_time` y el del servidor —y el de PGlite— con `VITALIS_FAKE_AT` en `server.mjs`; sigue corriendo desde ahí). Las de la extensión van con la hora real (el service worker no se puede engañar).
- `cd test && python3 e2e_trial.py` — la extensión de prueba (vTL y vAgente) sola contra la base de prueba.
- En cada push, GitHub Actions corre `sql.test.mjs` y arma `site/` para comprobar que es lo del build (`.github/workflows/pruebas.yml`, auditoría 14/12/2026); `e2e.py` queda a mano.
- La red del entorno no llega a `*.supabase.co`: no se puede probar contra la base real.
