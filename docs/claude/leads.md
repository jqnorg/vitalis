# Leads exactos: la lista completa de leads de la mesa

Leelo antes de tocar: `roster_put`/`roster_fin`/`crm_roster_state` en `vitalis.sql` (la migración entera, con `crm_seen` y `station_beat` que también cambiaron: `supabase/leads_exactos_20261209.sql`), `sweepStep`/`rosterOf`/`pager` en `extension/crm.js`, `stSweepTick`/`stRoster` en `extension/sw.js`, `rosOn`/`convOwner`/`rosLoad` en `ahora.js`, la fila Leads de `estacion.js`.

## Qué pidió el dueño
- 9/12/2026: mandó el reporte de la empresa del 1 al 8/12 (por agente y por país) y pidió "compara estos reportes con tus datos". Los **FTDs daban exacto** (27, USD 3.620, agente por agente y país por país). Los **leads no**: el reporte 925, Vitalis 954; por agente Vitalis tenía de más en casi todos y Matías Me (el team leader) figuraba con 7 que Vitalis no le contaba.
- Enseguida: **"Haz tu mayor esfuerzo para encontrar la forma de que a partir de ahora el conteo de leads sea exacto."**

## Por qué no daba
Vitalis solo veía a un cliente **mientras estaba en New o Talking** (la pestaña de news de la estación y la de cada agente). Después de eso no se enteraba de nada:
- si lo pasaban a otro agente o al team leader, seguía contando para el primero (`first_agent`);
- si lo pasaban a otra mesa, seguía contando para la mesa;
- si nadie llegaba a verlo en New (entró y lo gestionaron entre dos lecturas, o de noche), no existía;
- los que veía solo el agente en su CRM (sin columna Sales Rep) quedaban sin agente en la base.
Con lo que se guardaba no había forma de que diera exacto: **la única cuenta exacta es la del CRM**.

## Cómo es ahora
- **Una tercera pestaña de la estación: Leads** (`SV`/`SVIEWS`/`ST_VIEWS` `leads`). El team leader abre la lista de clientes del CRM **filtrada por su mesa, con todos los status, ordenada por fecha de registro (la más nueva arriba), 100 por página**, y en el botón de Vitalis elige "Leads (todos los status)". Tiene que tener las columnas ID, registro, **Sales Rep** y **Sales Status**.
- **La extensión la recorre sola, solo leyendo** (`stSweepTick` en `sw.js`, solo en horario): cada **15 min** lo registrado ayer y hoy, cada **2 h** el mes entero (la primera semana del mes, también el anterior; la del mes no arranca en los últimos 20 min del día). Primero un ⟳ (o recarga) para tener lo último; después **un paso por vez** (`crm-sweep` → `sweepStep()` en `crm.js`, uno cada 5 a 10 s desde el reloj de la extensión: **en la pestaña no hay relojes**, porque a una pestaña en segundo plano Chrome se los frena a uno por minuto): ¿ya cargó la página que pedí (cambió y vino entera)? → la lee → toca **siguiente**. **Corta cuando una página entera es de antes de la fecha** (con un día de margen) o en la última página **confirmada** ("página N de N", o ya leyó el total que dice el CRM): si no puede confirmar el final, no la da por leída (`paginado`). Si la estás usando (foco y un toque en los últimos 15 s) no la mueve (`inUse`). Al final vuelve a la primera página. Nunca escribe.
- **Qué toca**: solo botones dentro de una caja de paginado (`PG_BOX`) que no contenga la lista y que no estén en una fila (`PG_ROW`), reconocidos por su clase o etiqueta (`dx-next`, "Next page"…) o por ser una flecha sola; nunca por un texto parecido. El clic "entero" (`tap`) solo si sabe en qué página está y no se movió en 20 s.
- Problemas que avisa (panel del CRM y tarjeta Estación en la mesa → por agente, `ST_LEADS`): `paginado` (no encuentra el paginado o no puede confirmar el final; "Copiar diagnóstico" copia solo la forma, `pagerDiag`), `columnas`, `orden` (no está la más nueva arriba y son muchas páginas), `tope` (más de 120 páginas), `sin-lectura` (tres recorridos seguidos que no llegaron al final: se espera media hora, `stSweepFail`), y del lado de la base `filtro`, `faltan`, `incompleto`.
- **A la base por partes**: `crm-roster` → `stRoster` arma partes de 400 (`{ros:1, pass, part, rows, fin}`) en la misma cola `crmQ` de los clientes vistos (de a dos por tanda; las llamadas, `full` y `ros` tienen su propia clave en la cola) → `crmSeenFromExt` → **`roster_put`** y, con la última, **`roster_fin(pass, {parts, from, full, total, pages, brand})`** (team leader/admin). Si falta una parte, no se toma nada.
- **`roster_fin`** (todo o nada):
  1. no se toma si más del 25% de las filas tiene un agente que no es de la mesa (`filtro`: es la lista de todo el piso), si de golpe falta más de la mitad de lo que había (`faltan`: un filtro de más; **no se acepta sola**, hasta que la lista vuelva a estar bien nadie se da por ido) o si la lectura tiene más de 30 min (`viejo`); si el cierre llega dos veces, la segunda no hace nada;
  2. a los que ya están en `crm_clients`: **el agente pasa a ser el del CRM ahora** (`crm_agent`), y si ya tienen otro status **dejaron de ser new** (`left_new_at`);
  3. los que nadie vio en New y ya tienen otro status **entran** como "dejó de ser new"; **los que siguen en New o Talking no entran por acá** (los trae la pestaña de news, con su aviso al agente);
  4. los de esos días que **no están en la lista dos lecturas seguidas** ya no son de la mesa: `gone_at` (`ros_miss`). Nunca uno que está en New/Talking ahora, uno visto hace menos de 30 min, ni **uno con una venta de la mesa**. Si vuelve a la lista, o si después aparece una venta de la mesa, vuelve (`gone_at = null`). `crm_seen` ya no toca `gone_at`.
  5. `crm_roster_state` (una fila por mesa, la lee toda la mesa): última lectura buena, `since` (desde qué día de registro hay lista), `n`, `problem`.
- Del resto de los status **no se guarda nada** (Vitalis sigue siendo solo news y FTDs): el status de la lista se usa en el momento para saber si sigue en New.
- **En la app**: los `gone_at` no se cargan (`crmLoad`, `crmApply`, `crmDelta`), así no cuentan en ningún lado. Las partes de la lista se procesan después de los clientes vistos y **nunca traban la cola** (si una falla, esa lectura se pierde y la próxima sale en 15 min). Desde `crm.ros.since` y mientras la lista se siga leyendo (`rosOn(día de registro)`: última lectura hace menos de 4 días), **el lead es de quien lo tiene en el CRM ahora** (`convOwner` → `crmOwner`), como lo cuenta la empresa; antes de esa fecha sigue la regla vieja (el primero que lo llamó). Con eso cambia sola toda la cuenta de leads y la conversión: home, mis números, la mesa → por agente, la mesa, Gerencia, historial, cierre. Los del team leader (`notLead`) cuentan para la mesa, no para un agente.
- Entre lectura y lectura, los news que entran se siguen viendo al instante por la pestaña de news (cuentan enseguida); la lista corrige agente y mesa a los 15 min.

## Ojo
- **No se pudo mirar el CRM al armarlo** (el Chrome del dueño no estaba conectado): el paginado está hecho para DevExtreme (`.dx-pager`, `.dx-next-button`, `dx-button-disable`, "Page 1 of 7 (634 items)") y para los comunes (Ant, Material, Prime). Si no lo encuentra, la vista queda en `paginado` y el diagnóstico dice qué hay.
- **Cómo cuenta el reporte de la empresa es una deducción** (leads = registrados en el período, de la mesa, por el Sales Rep de ahora): hay que comparar el próximo reporte con Vitalis y ajustar si no da.
- "Ya no es de la mesa" depende de que la lista esté filtrada por la mesa: si el team leader cambia el filtro, la base lo frena (`filtro`/`faltan`) pero conviene mirar la tarjeta Estación.

## Pruebas
- `sql.test.mjs` ("leads exactos"): permisos, parte que falta, agente nuevo, el que entra sin haberse visto, el que sigue en New no entra, margen del día, dos lecturas para irse, la venta lo protege, vuelve, `filtro`, `faltan`, la vista `leads` en `station_beat`.
- `e2e_ext.py` (antes de "apagarla desde el ícono"): un CRM de mentira con paginado DevExtreme de 3 páginas (la pestaña está escondida solo unos segundos: el freno de Chrome a los relojes no se prueba, por eso no hay relojes): marca la pestaña, ⟳, recorre sin saltearse páginas y corta, llega a la base, `gone_at` a la segunda, Vitalis deja de contarlo, la mesa → por agente, `columnas`.

- **Aplicada en Supabase el 9/12/2026** (`leads_exactos_20261209`), antes del push.
