// Prueba una migración sobre la base como estaba antes (no es parte de las pruebas de siempre).
// Uso: cd test && node migracion_check.mjs ../supabase/<archivo>.sql [commit]
// 1) arma la base con supabase/vitalis.sql de ese commit (por defecto HEAD~1),
// 2) corre la migración dos veces (tiene que ser re-ejecutable),
// 3) corre el vitalis.sql de ahora encima (tiene que seguir andando sobre una base ya migrada).
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [file, commit = 'HEAD~1'] = process.argv.slice(2);
if (!file) { console.log('uso: node migracion_check.mjs ../supabase/<archivo>.sql [commit]'); process.exit(2); }
const step = async (name, fn) => {
  try { await fn(); console.log('  ✔ ' + name); }
  catch (e) { console.log('  ✖ ' + name + ': ' + e.message); process.exit(1); }
};
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(fs.readFileSync(new URL('./auth-stub.sql', import.meta.url), 'utf8'));
const old = execFileSync('git', ['show', `${commit}:supabase/vitalis.sql`], { encoding: 'utf8', maxBuffer: 64 << 20 });
const mig = fs.readFileSync(file, 'utf8');
const now = fs.readFileSync(new URL('../supabase/vitalis.sql', import.meta.url), 'utf8');
await step(`la base de ${commit}`, () => db.exec(old));
await step('la migración, primera vez', () => db.exec(mig));
await step('la migración, segunda vez (re-ejecutable)', () => db.exec(mig));
await step('el vitalis.sql de ahora encima', () => db.exec(now));
console.log('Todo OK');
