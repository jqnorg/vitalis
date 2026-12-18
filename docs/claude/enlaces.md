# Enlaces directos: cada cosa tiene su dirección

Pedido del dueño (17/12/2026): "que cada sección y rincón de vitalis tenga un enlace directo. que cada cosa tenga una url". Antes la barra decía solo `#vista`, y al abrir la página Vitalis lo ignoraba y entraba siempre a home: un enlace pegado no abría nada.

Leelo antes de tocar: `app/src/rutas.js` (todo vive ahí), `go()` en `ui.js` (llama a `rutaGo`), `onReady` y `boot` en `views.js` (`rutaEntrar`, `rutaWire`), `modal({ruta})` en `ui.js`.

## Cómo es una dirección
`#vista?clave=valor&…`, por ejemplo `#filtrar?p=dia&d=2026-11-27&pais=Chile` o `#lamesa?p=semana&ficha=<id del agente>`.
- **La barra siempre dice dónde estás.** `rutaHash()` arma la dirección con lo que la pantalla tiene elegido (`RUTAS[vista].get`), lo desplegado (`rAbiertos`: los `details` con `data-k`, `data-yx` o `data-ym`) y la ventana abierta si tiene dirección. `rutaSync` la corrige 80 ms después de cada clic, cambio o plegado (`rutaWire` escucha en captura), después de cada `go()` y al cerrar una ventana.
- **Solo va lo que no es lo de siempre**: sin fecha es "hoy" (el enlace de hoy mañana sigue siendo el de hoy); sin `p` es el mes.
- **Abrir una dirección** (`rutaIr`): cierra las ventanas, deja la pantalla como dice (`RUTAS[vista].set`, que valida cada dato: fechas, meses, países de la lista, personas de la mesa), va con `go()`, abre lo desplegado (`rAbre`: lo intenta varias veces porque algunas pantallas todavía están trayendo datos; un toque de la persona lo suelta) y la ventana (`rVentana`).
- **Atrás y adelante andan**: cambiar de sección suma un paso al historial (`pushState` en `rutaGo`); moverse adentro de una sección solo corrige la dirección (`replaceState`). `rutaPop` atiende atrás, adelante y una dirección pegada con Vitalis abierto. Con un teclado de PIN a la vista no se va a ningún lado.
- **Al entrar** (`rutaEntrar` → `rutaBoot`): si la página se abrió con una dirección, entra ahí; recargar deja donde estabas (también la recarga sola después de publicar). **La primera entrada del día con la pestaña que quedó de ayer va a home**: solo un enlace abierto a propósito (navegación `navigate`) gana (ojo: un marcador guardado en una sección también es `navigate` y entra ahí; si molesta, la salida es ir a home y ofrecer el lugar en un aviso). Un enlace abierto con Vitalis bloqueado espera al PIN (`rPend`, `unlock`); el destape de siempre sigue yendo a home. **Al salir** (`salir`, "no soy yo") la dirección se borra (`rutaFuera`): no le queda al que entra después en esa compu. Los nombres viejos (`#piso`, `#filtros`, `#radar`, `#campanas`, `#trafico`) siguen llevando a su lugar.

## Qué lleva cada pantalla
| Pantalla | Claves |
|---|---|
| la mesa (`lamesa`) | `p` día · semana · mes, `d` fecha (mes: `AAAA-MM`), `piso=1` todas las mesas (`mesas.md`) |
| qué filtrar (`filtrar`) | `p`, `d`, `ver` (aff · pais), `pais`, `sec` (piso · copiar), y `camp` con una campaña abierta |
| yo (`inicio`, `historial`, `analisis`) | `de` (de quién: va siempre, también cuando sos vos, porque el enlace es para mandar), `p` y `d` del resumen, `tipo` (new · late), `sem` (el lunes) |
| turnos | `p`, `mes` |
| sueldo · gestión | `mes`; gestión acepta además `sec` (target · pool · rmo · errores) para bajar a un bloque |
| mate y toques (`social`) | `con` (a quién) |
| gerencia | `mes`, `p` (hoy · w1… · mes) |
| ventas | `de` (todos o una persona; va siempre), `desde`, `hasta`, `marca`, `pais`, `late`, y `aff`/`camp` solo si son de una venta de la mesa (`rVenta`: esos dos campos se escriben a mano) |
| leads (`clientes`) | `p` |
| banking | `pais`, `via` (efectivo · otro · un banco); en bancos, `banco` con uno abierto |
| docs | `pais`, `que`, `doc`, `emp`, `nac` |
| cuestionario | `pag`, `todo` |
| knowledgebase | `guia` o `cat` |
| chat | `c` (el chat), `msj` (ir a un mensaje, solo al abrir) |
| en cualquiera | `abre` (lo desplegado), `ficha` (+ `fp`, `fd`, `ft`), `perfil`, `ayuda` |

## Lo que nunca va en una dirección
- **Nada escrito a mano**: los buscadores de ventas, leads e historial buscan por nombre de lead; tampoco las preguntas a Almendra. (Regla de siempre: sin nombres de leads.)
- El amigo invisible (a quién le regalás), el simulador de sueldo, lo marcado en el cuestionario.
- **Nada que saltee los permisos**: la dirección solo elige qué mirar; `go()` y cada pantalla siguen decidiendo quién ve qué. Un agente que abre el "yo" de un compañero ve lo suyo y la ficha del otro con sus ventas; gestión, leads y gerencia no se le abren: se queda donde estaba y un aviso le dice "eso lo ve solo el team leader" (gerencia: "esa parte no está en tu Vitalis"). El sueldo y los turnos son siempre los propios.

## En el chat
Lo que se comparte con el botón de cada tarjeta lleva su dirección, y tocarlo en el chat abre ese lugar (`cardGo`, ver `chat.md`). Esa dirección va **con la fecha puesta** aunque sea hoy (`rutaHash(true)`, `rFix`): lo compartido es una foto de ese día, y mañana "abrir" tiene que mostrar ese día, no el nuevo. Lo de sueldo y turnos se comparte sin dirección (es de cada uno: al otro le abriría lo suyo).
Un enlace de Vitalis pegado en un mensaje (`fmtBody` → `rutaDe`) se abre en la misma pestaña y se lee con su nombre ("vitalis › equipo · la mesa › 27/11", `rutaNom`); los de afuera siguen abriendo otra pestaña. Los de otra mesa (otro dominio) son de afuera.

## Sumar una pantalla o una ventana
- Pantalla: una entrada en `RUTAS` con `get()` (solo lo que no es lo de siempre) y `set(o)` (validar todo; puede devolver `{opts}` para `go`, `{sec}` para bajar a un bloque).
- Ventana: `modal({ruta:{clave:valor}})` (o una función si cambia adentro, como la ficha) y su caso en `rVentana`.
- Las claves son de 1 a 8 letras minúsculas. No usar `m` ni nada que termine en `mesa`: `auth.js` lee `#m=<slug>` y `mesa=` de los links viejos.
