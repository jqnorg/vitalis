---
name: subir-cambio
description: Usar al terminar cualquier cambio de Vitalis (app, extensión o base) para armarlo, probarlo, revisarlo, documentarlo y subirlo a main. También cuando el dueño dice "subilo", "publicalo" o "que quede andando".
---

# Subir un cambio de Vitalis

1. **Armar**: `cd /home/claude/vitalis && python3 app/build.py` (regenera `site/`; nunca editar `site/` a mano).
   Sintaxis: `cat app/src/*.js > /tmp/all.js && node --check /tmp/all.js`.
2. **Base**: `cd test && node sql.test.mjs` → tiene que terminar en `Todo OK`. Si cambió la cantidad de tablas en tiempo real, se actualiza la cuenta al principio del archivo.
3. **App entera** (~15 min, 700+ pruebas). Correrla en segundo plano y **no rearmar mientras corre**:
   ```bash
   cat > /tmp/run_e2e.sh <<'X'
   #!/bin/bash
   cd /home/claude/vitalis/test; pkill -f 'node server.mjs'
   timeout 900 python3 e2e.py > /tmp/e2e.log 2>&1
   pkill -f 'node server.mjs'; echo fin > /tmp/e2e.done
   X
   chmod +x /tmp/run_e2e.sh; rm -f /tmp/e2e.done; (setsid /tmp/run_e2e.sh > /dev/null 2>&1 &)
   ```
   Mirar cada ~2 min: `grep -c "✔" /tmp/e2e.log; grep -n "✖\|Traceback" /tmp/e2e.log`. Termina con `Todo OK`.
   - Falla a veces sola: "a Matias le llega" (encuestas). Cualquier otra falla es real: se arregla, no se ignora.
   - Si una prueba nueva deja algo cambiado (una sesión en otra pantalla, datos), la que viene después puede fallar: dejar todo como estaba al final de cada bloque.
   - Si se tocó la extensión: `python3 e2e_ext.py` y subir `version` en `extension/manifest.json`.
4. **Mirar** las capturas de `test/shots/` que tienen que ver con el cambio (con Read). Lo que se ve raro, se arregla.
5. **Revisor**: si el cambio toca más de un archivo o la base, pasarle al agente `revisor` el diff (`git diff`) y para qué era el cambio. Arreglar lo que encuentre o decir por qué no.
6. **Documentar** en `docs/claude/<parte>.md`: qué hace, los nombres del código, las palabras del dueño y la fecha. Si es una parte nueva, sumarla a la tabla de `CLAUDE.md`.
7. **Commit** solo de lo que es del cambio. Nunca: PNG sueltos, `AUDITORIA.md`, `test/mock_*.html`, `test/fonts_cmp/`, `*.whl`. `test/package-lock.json` sí va (lo usa `npm ci` en el CI, `.github/workflows/pruebas.yml`): si `npm install` lo cambió, se commitea. El mensaje en español, con las líneas de atribución que pida la sesión. `git push origin main`.
8. **Publicación**: esperar a Cloudflare.
   ```bash
   gh api repos/jqnorg/vitalis/commits/<sha>/check-runs --jq '.check_runs[] | "\(.name) \(.status) \(.conclusion)"'
   ```
   Hasta `Workers Builds: vitalis completed success` y `pruebas completed success` (el CI de `.github/workflows/pruebas.yml`: `sql.test.mjs` y que `site/` sea lo del build). Si algo falla, leer el error y arreglarlo enseguida: el sitio ya está publicado igual, el CI no lo frena.
9. **Base real**: si cambió `supabase/vitalis.sql`, seguir la skill `migracion-supabase`.
10. **Avisarle al dueño** en dos o tres renglones, en rioplatense: qué cambia para la mesa y si falta algo de su lado (por ejemplo, pegar una migración). Sin contar los pasos.
