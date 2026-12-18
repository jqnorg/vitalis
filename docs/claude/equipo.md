# Equipo en tres solapas: la mesa · qué filtrar · gestión

El dueño, 17/12/2026, después de compactar "yo": **"Bueno. 'Yo' quedó mucho mejor, más compacto. Busquemos ahora la forma de compactar y optimizar toda la otra información. Por ejemplo la de equipo"**. Venía de "siento Vitalis como un laberinto" (la investigación está en `docs/investigacion/compactar-pestanas.md`).

## Qué eligió, y entre qué
Se le mostraron tres capturas (skill `opciones-en-capturas`):
- **A · tres solapas** (la que eligió): la mesa · qué filtrar · gestión.
- B · una sola página larga con todo. No la eligió.
- C · un tablero de tarjetas que se abren al tocar. No la eligió.

Y dos preguntas más:
- El piso: eligió **"bloque en qué filtrar"** (la otra opción era dejarlo como solapa).
- Gerencia: eligió **"repartirla"**: su tabla por agente y el embudo van a la mesa, lead quality a qué filtrar, y gerencia queda como la página del director.

Antes equipo tenía **ocho solapas** (la mesa, el piso, gestión, gerencia, ventas, leads, filtros, radar) y cuatro selectores de período distintos. No se borró ningún dato: todo quedó en una de las tres solapas o en una fila que se abre.

## Cómo quedó
`GROUPS` (`ui.js`), grupo `mesa`: `views:['lamesa','filtrar','equipo','ventas','clientes','gerencia']`, con `sub:{ventas:'lamesa',clientes:'lamesa',gerencia:'equipo'}`.
- **Solapas**: la mesa (`lamesa`) · qué filtrar (`filtrar`) · gestión (`equipo`, solo team leader y admin). El agente ve dos.
- **Páginas que cuelgan de una solapa** (`sub`): ventas y leads cuelgan de la mesa; gerencia, de gestión. No tienen solapa: queda marcada la solapa madre y al lado dice "› ventas" (`.sn-sub`); tocar la solapa vuelve. `goGroup` y `lastTab` recuerdan la solapa, no la página colgada.
- **Los nombres de antes siguen andando** (`VIEW_OLD` en `ui.js`): `go('piso')`, `go('filtros')` y `go('radar')` llevan a qué filtrar, a su bloque (`opts.sec`: piso baja a `#fqPiso`, filtros abre `#fqCopy`). `go('campanas')` va a qué filtrar; `go('trafico')`, a la mesa en ese día. No cambiaron los destinos del buscador (`BQ_DEST` en `buscar.js`, con los caminos nuevos).
- **Un solo período para las dos páginas**: día · semana · mes con ‹ › (`lmP`, `lmRange`, `lmPer`, `lmStep`, `lmBarClick` en `trafico.js`). "Ayer" ya no es un botón: día y ‹ (`trStep` para en los días de trabajo y en el sábado, domingo o feriado que se trabajó, `extraDays` de `home.js`; solo el fin de semana pegado a hoy, que es lo que esa lista trae). Lo elegido en una página es lo mismo en la otra. Los países (`lmPais`) y "ver por" (`lmVer`: campaña · afiliador · país) son de qué filtrar.

### la mesa (`V.lamesa`, `trafico.js`): la gente
- Arriba, al lado del período, **mi mesa · todas las mesas** (18/12/2026; `pisoSw`, `mesas.js`): con "todas las mesas" la página muestra el piso, mesa contra mesa. El detalle, en `mesas.md`.
- Números: **FTDs de la mesa** primero (en el mes, contra el target: "de 60 · faltan 12"), news, depositaron, al new en. **La mesa cuenta todo**: el total, "quién vende" y el gráfico usan `T.FA` (todas las ventas del período, también Trade24Seven), igual que el target y el sueldo; qué filtrar sigue con `T.F` (solo Novara).
- "Lo que hay que mirar" (`trWords`) y, al lado, **FTDs por día** (`lmChart`, new y late, y debajo "en qué quedaron" los news del período; en un día, "en qué quedaron" con la hora de los news).
- **Quién vende** (`lmQuien`): junta la tabla por agente de la mesa, la de gerencia y el ranking de gestión. Al team leader y al admin: FTDs (y lates) · CR (%) · al new en · RMO (`rmoOf`; hoy en vivo, lo demás de `rmo_days`, pedido una vez cada 3 min por período con `lmRmoAt`) · cierre probable (solo el mes que corre, `proj`) · en qué quedaron sus news; abajo, la fila de la mesa. Tocar a uno abre su ficha. El agente ve la tabla simple (# · agente · FTDs · new · late), sin la conversión ni la velocidad de los demás.
- Filas de abajo (`lmRows`; `eqRow` lleva a otra página, `eqDet` se abre ahí): venta por venta (ventas de toda la mesa en el período: los días elegidos, o el mes) · leads new por día (leads del CRM; team leader) · el embudo (`gerEmbudo`) · pronóstico del mes (`pronCard`, solo el mes que corre) · curva del agente nuevo (`curvaCard`).

### qué filtrar (`V.filtrar`, `trafico.js`; `#v-filtrar`): las campañas
- **Ahora** (`fqAhora`): las campañas del 🔥 a la vista, con el porqué, el mínimo y qué ve (`hotItem`, el mismo de la pastilla); hasta cuatro, y si hay más lo dice ("y 2 más: están en el 🔥 de arriba"). Sin leads ni cuántos, como pidió el 7/12/2026. Al lado, **el mapa del día** (`mapCard`: a qué hora deposita cada país).
- **Todas las campañas** (`lmTable`): **copiar** al lado del nombre (el nombre de la campaña, el afiliador o el país, para pegar en el filtro del CRM; va segundo para que se vea con Vitalis a media pantalla) · news · depositaron · antes · al new en · FTDs · el piso · mín. · en qué quedaron. "Ver por" campaña · afiliador · país adentro de la tarjeta. Tocar una campaña abre su anuncio y sus news (`campDetail`); tocar un país muestra sus campañas. Las primeras 12 a la vista, el resto en "N más".
- **El piso** (`piso.js`, `#psBody`): las tres tarjetas que eligió el 10/12/2026, ahora con el período y el país de la página (ya no tiene su "esta semana · este mes").
- **Nacen y se apagan** (`radarCard`).
- Filas que se abren: **lo más vendido, para copiar** (`#fqCopy`: lo que era la solapa filtros, con su período de últimos días y "mandar como tarea"; su primera tarjeta se llama "lo que más se vendió", antes "para filtrar ahora", que se confundía con el "ahora" de arriba) · días de cobro (`cobroCardRd`) · afiliadores que maduran tarde (`lateCard`) · lead quality (`gerLQ`, team leader; con los news **de la mesa** del período y el país elegido, no con todos los del CRM como en gerencia). Al pie, con qué historia se arma (`rdNote`).

### gestión (`V.equipo`, `views.js`): lo que se gestiona
Target del mes, descuentos de hoy, llamadas de hoy, RMO por día, estación, agentes (turno de hoy, target de cada uno, agenda, ficha) y **errores de la semana** (`errsCard`, antes al pie de gerencia). Los números, el ranking, el gráfico, el pronóstico y la curva pasaron a la mesa. Al dueño (`isGlobal()`) le queda al pie la fila **gerencia** (todas las mesas, crear mesa, mesas de prueba).

### gerencia (`V.gerencia`)
Sigue igual por dentro: es la página del director (que solo ve eso). Ya no es solapa.

## Para no romperlo
- **Pocas consultas**: el embudo y lead quality salen de los news que la página ya trajo (`T.R` de `lmCalc`), no de `campLoad`. Lo único que se suma es el RMO del período en la mesa (`rmo_days`, cada 3 min como mucho, solo líderes) y los errores de la semana en gestión (`errLoad`). Los news del período se vuelven a pedir cada 5 min como mucho (`LM_TTL`; con hoy adentro antes era cada minuto) y un pedido que falla no se reintenta hasta que venza (`trFetch`). La base está al límite: no sumar consultas al abrir estas páginas.
- El embudo de un día no lleva flechas (no tiene un período igual con qué compararse): `gerEmbudo(R,rows,null)`.
- Lo que se abre en una fila no es otra tarjeta adentro: `.eq-in` le saca el fondo y el título a la tarjeta (`.nh` saca el encabezado entero cuando diría lo mismo que la fila).
- Lo abierto sigue abierto al cambiar el período (`openKeys`/`reopen`, `data-k`; `lmOp`/`fqOp` lo guardan mientras dice "trayendo…").
- Las filas de equipo llevan `.eq-x` en su contenedor: el estilo de dos renglones en angosto es solo de ellas, las de "yo" no se tocan.
- Un bloque pedido antes de que lleguen los news (`go('piso')`) se guarda en `fqSec` y se baja de nuevo cuando cargan.
- Decisiones mías, sin consultar (se pueden cambiar): "ayer" sin botón propio; la fila gerencia solo para el dueño; "radar de campañas" pasó a llamarse "nacen y se apagan"; las columnas new y late de "quién vende" van juntas en FTDs ("13 · 9 late").
- Pruebas: `test/e2e.py`, "equipo en tres solapas" (después del Historial), el piso, el 🔥, las campañas y el tráfico de ayer.
