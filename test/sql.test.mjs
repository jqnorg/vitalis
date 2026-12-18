// Prueba el esquema de Vitalis en un Postgres local (PGlite) imitando lo que hace Supabase:
// auth.users, auth.uid() desde el JWT y los roles "anon" / "authenticated" con RLS.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';

const db = new PGlite({ extensions: { pgcrypto } });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✔ ' : '  ✖ ') + m); if (!c) fails++; };

await db.exec(fs.readFileSync(new URL('./auth-stub.sql', import.meta.url), 'utf8'));
const sql = fs.readFileSync(new URL('../supabase/vitalis.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // se puede correr dos veces
ok((await db.query("select count(*)::int c from public.teams where slug is distinct from 'pruebas'")).rows[0].c === 1, 'una sola mesa aunque se corra dos veces (más la de Pruebas, que no es una mesa)');
ok((await db.query("select count(*)::int c from pg_publication_tables where pubname='supabase_realtime'")).rows[0].c === 32, 'tablas en tiempo real');

async function as(uid, q, params = []) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || '']);
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  try { return await db.query(q, params); } catch (e) { return { error: e.message }; } finally { await db.exec('reset role'); }
}
const J = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const rpc = async (uid, q, params) => { const r = await as(uid, q, params); return r.error ? { error: r.error } : J(r.rows[0].j); };

// ---------- la lista de la mesa ----------
ok((await db.query('select count(*)::int c from public.profiles')).rows[0].c === 13, 'la mesa arranca con 13 personas (aunque se corra dos veces)');
let R = await rpc(null, "select public.roster('matias') j");
ok(R && R.team === 'Team Matías' && R.people.length === 13, 'se ve la lista de nombres sin código (una sola mesa)');
const P = Object.fromEntries(R.people.map((p) => [p.name, p]));
ok(P['Matias Me'].role === 'leader' && P['Joaquín Or'].role === 'agent' && !R.people.some((p) => p.role === 'admin'), 'Matias es team leader; todavía no hay admin');
ok(R.people.every((p) => !p.pin_set), 'nadie creó su PIN todavía');
ok(!Object.keys(R.people[0]).some((k) => /pin_hash|secret|login/.test(k)), 'la lista no trae datos de la cuenta');
const tok = (await db.query("select count(*)::int c from auth.users where confirmation_token is null or recovery_token is null or email_change is null or email_change_token_new is null")).rows[0].c;
ok(tok === 0, 'las cuentas tienen los campos que espera Supabase (sin NULL)');
ok((await db.query('select count(*)::int c from auth.identities')).rows[0].c === 13, 'cada cuenta tiene su identidad de email');

let r = await as(null, 'select * from public.pins');
ok(!!r.error || r.rows.length === 0, 'anon no puede leer los PIN');
r = await as(null, "select public._new_seat((select id from public.teams), 'Intruso', 'admin')");
ok(!!r.error, 'anon no puede crear cuentas');
let e2 = null; try { await db.query("insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ('z@x.com', $1, '{\"provider\":\"email\"}')", [JSON.stringify({ vitalis_seat: true })]); } catch (e) { e2 = e.message; }
ok(e2 && e2.includes('SIGNUP_DISABLED'), 'registrarse con email está cerrado (aunque se mande vitalis_seat en los datos)');

// ---------- ingreso con PIN ----------
const login = (name, pin) => rpc(null, 'select public.pin_login($1, $2) j', [P[name].id, pin]);
R = await login('Alfonso Ro', '1234');
ok(R.ok === false && R.error === 'wrong' && R.left === 4, 'PIN equivocado: quedan 4 intentos');
R = await rpc(null, 'select public.pin_login($1, $2) j', ['00000000-0000-0000-0000-000000000000', '0000']);
ok(R.ok === false && R.error === 'nouser', 'alguien que no está en la lista no entra');
for (let i = 0; i < 3; i++) await login('Alfonso Ro', '9999');
R = await login('Alfonso Ro', '1111');
ok(R.ok === false && R.error === 'locked' && R.minutes === 15, 'al quinto error: bloqueado 15 minutos');
R = await login('Alfonso Ro', '0000');
ok(R.ok === false && R.error === 'locked', 'bloqueado: ni con el PIN correcto');
await db.query("update public.pins set locked_until = now() - interval '1 minute' where user_id = $1", [P['Alfonso Ro'].id]);
for (let i = 0; i < 5; i++) R = await login('Alfonso Ro', '9999');
ok(R.error === 'locked' && R.minutes === 30, 'el segundo bloqueo seguido dura el doble (30 min)');
await db.query("update public.pins set locked_until = now() - interval '1 minute' where user_id = $1", [P['Alfonso Ro'].id]);
R = await login('Alfonso Ro', '0000');
ok(R.ok === true && (await db.query('select locks from public.pins where user_id = $1', [P['Alfonso Ro'].id])).rows[0].locks === 0, 'entrar bien resetea los bloqueos');
R = await login('Joaquín Or', '0000');
ok(R.ok === true && R.email && R.password && R.pin_set === false, 'la primera vez entra con 0000');
const pw1 = R.password;
ok((await db.query('select (encrypted_password = crypt($2, encrypted_password)) m from auth.users where id = $1', [P['Joaquín Or'].id, pw1])).rows[0].m, 'la contraseña interna abre la cuenta de Supabase');
R = await login('Joaquín Or', '0000');
ok(R.password !== pw1 && !(await db.query('select (encrypted_password = crypt($2, encrypted_password)) m from auth.users where id = $1', [P['Joaquín Or'].id, pw1])).rows[0].m, 'en cada ingreso cambia la contraseña interna');

const A = P['Joaquín Or'].id, B = P['Alfonso Ro'].id, C = P['Arlette Ga'].id, M = P['Matias Me'].id;
const setPin = (uid, n, o) => rpc(uid, 'select public.set_pin($1, $2) j', [n, o ?? null]);
R = await setPin(A, '0000');
ok(!!R.error && /0000/.test(R.error), 'no se puede quedar con 0000');
R = await setPin(A, '12a4');
ok(!!R.error && /4 números/.test(R.error), 'el PIN son 4 números');
R = await setPin(A, '4821');
ok(R.ok && R.role === 'admin', 'el primero que crea su PIN queda como admin');
R = await setPin(B, '1357');
ok(R.ok && R.role === 'agent', 'el segundo queda como agente');
R = await setPin(M, '2468');
ok(R.ok && R.role === 'leader', 'el team leader sigue de team leader');
{ // otra mesa sin admin (como Toty): el team leader no pasa a admin, y con un admin global tampoco el agente
  const t2 = (await db.query("insert into public.teams (name, slug, invite_code) values ('Mesa Pin', 'mesapin', 'MESAPIN-1') returning id")).rows[0].id;
  const ids = [];
  for (const [nm, rl] of [['Lider Dos', 'leader'], ['Agente Dos', 'agent']]) {
    await db.query('select public._new_seat($1, $2, $3)', [t2, nm, rl]);
    ids.push((await db.query('select id from public.profiles where team_id = $1 and name = $2', [t2, nm])).rows[0].id);
  }
  await db.query("update public.profiles set global = true where id = $1", [A]);
  R = await setPin(ids[0], '2580'); ok(R.ok && R.role === 'leader', 'en una mesa nueva, el team leader sigue de team leader (no pasa a admin)');
  R = await setPin(ids[1], '2580'); ok(R.ok && R.role === 'agent', 'y con el dueño como admin global, el primer agente tampoco');
  await db.query("update public.profiles set global = false where id = $1", [A]);
  await db.query('delete from auth.users where id = any($1::uuid[])', [ids]); // que no cuente en las pruebas de varias mesas
  await db.query('delete from public.teams where id = $1', [t2]);
}
R = await login('Joaquín Or', '0000');
ok(R.ok === false, 'después de crear el PIN, 0000 ya no entra');
R = await login('Joaquín Or', '4821');
ok(R.ok === true && R.pin_set === true, 'entra con su PIN nuevo');
R = await setPin(A, '1111', '0000');
ok(!!R.error && /actual/.test(R.error), 'para cambiar el PIN hay que saber el actual');
R = await setPin(A, '1111', '4821');
ok(R.ok, 'cambia su PIN sabiendo el actual');
R = await rpc(null, 'select public.set_pin($1, $2) j', ['5555', null]);
ok(!!R.error, 'sin sesión no se cambia ningún PIN');
r = await as(B, 'update public.profiles set pin_set = false where id = $1', [B]);
ok(!!r.error, 'nadie se toca pin_set a mano');
r = await as(A, "update public.profiles set login = 'x' where id = $1", [B]);
ok(!!r.error, 'ni el admin cambia la cuenta interna de otro');
R = await rpc(B, 'select public.reset_pin($1) j', [A]);
ok(!!R.error, 'un agente no resetea PINs');
R = await rpc(A, 'select public.reset_pin($1) j', [B]);
ok(R.ok && (await login('Alfonso Ro', '0000')).ok, 'el admin vuelve el PIN de alguien a 0000');
R = await rpc(B, "select public.add_member('Nuevo Ag', 'agent') j");
ok(!!R.error, 'un agente no suma gente');
R = await rpc(A, "select public.add_member('  Nuevo   Ag ', 'agent') j");
ok(R.ok && (await rpc(null, "select public.roster('matias') j")).people.some((p) => p.name === 'Nuevo Ag'), 'el admin suma a alguien y aparece en la lista');
R = await rpc(A, "select public.add_member('nuevo ag') j");
ok(!!R.error && /nombre/.test(R.error), 'no se repiten nombres');
R = await rpc(null, "select public.add_member('Otro') j");
ok(!!R.error, 'anon no suma gente');
{ // 16/12/2026: el team leader suma agentes y los desvincula o reactiva (solo agentes de su mesa)
  R = await rpc(M, "select public.add_member('Ag Del Tl', 'agent') j");
  const nt = (await db.query("select id, role, team_id from public.profiles where name = 'Ag Del Tl'")).rows[0];
  ok(R.ok && nt && nt.role === 'agent' && nt.team_id === (await db.query('select team_id from public.profiles where id = $1', [M])).rows[0].team_id, 'el team leader suma un agente a su mesa');
  R = await rpc(M, "select public.add_member('Tl Nuevo', 'leader') j"); ok(!!R.error, 'pero no suma team leaders ni otros roles');
  R = await rpc(M, 'select public.set_agent_active($1, false) j', [nt.id]);
  ok(R.ok && (await db.query('select active from public.profiles where id = $1', [nt.id])).rows[0].active === false, 'el team leader desvincula a un agente');
  R = await rpc(M, 'select public.set_agent_active($1, true) j', [nt.id]);
  ok(R.ok && (await db.query('select active from public.profiles where id = $1', [nt.id])).rows[0].active === true, 'y lo reactiva');
  R = await rpc(M, 'select public.set_agent_active($1, false) j', [nt.id]);
  R = await rpc(M, "select public.add_member('Ag Del Tl', 'agent') j"); const nt2 = R.id;
  R = await rpc(M, 'select public.set_agent_active($1, true) j', [nt.id]); ok(!!R.error && /nombre/.test(R.error), 'no reactiva a uno si ya hay otro activo con su nombre');
  await db.query('delete from auth.users where id = $1', [nt2]);
  R = await rpc(M, 'select public.set_agent_active($1, true) j', [nt.id]);
  R = await rpc(M, 'select public.set_agent_active($1, false) j', [A]); ok(!!R.error, 'no desvincula al admin');
  R = await rpc(M, 'select public.set_agent_active($1, false) j', [M]); ok(!!R.error, 'ni a sí mismo');
  R = await rpc(B, 'select public.set_agent_active($1, false) j', [nt.id]); ok(!!R.error, 'un agente no desvincula a nadie');
  r = await as(M, 'update public.profiles set active = false where id = $1', [nt.id]); ok(!!r.error || (await db.query('select active from public.profiles where id = $1', [nt.id])).rows[0].active === true, 'y a mano tampoco (solo con la función)');
  r = await as(M, "update public.profiles set role = 'leader' where id = $1", [nt.id]); ok(!!r.error || (await db.query('select role from public.profiles where id = $1', [nt.id])).rows[0].role === 'agent', 'el team leader no cambia roles');
  await db.query('delete from auth.users where id = $1', [nt.id]);
}

// ---------- ventas compartidas ----------
r = await as(A, "insert into public.sales (date, client_id, name, amount, tx, brand) values ('2026-11-17','68336','Maria',100,'51271','Novara Markets') returning id, team_id, user_id");
ok(!r.error && r.rows[0].user_id === A, 'A carga una venta (mesa y vendedor automáticos)');
const saleA = r.rows[0].id;
r = await as(B, 'select client_id, user_id from public.sales');
ok(r.rows.length === 1 && r.rows[0].user_id === A, 'B ve la venta de A');
r = await as(B, 'update public.sales set amount = 1 where id = $1 returning id', [saleA]);
ok(!r.error && r.rows.length === 0, 'B no puede editar la venta de A');
r = await as(B, 'delete from public.sales where id = $1 returning id', [saleA]);
ok(!r.error && r.rows.length === 0, 'B no puede borrar la venta de A');
r = await as(B, "insert into public.sales (user_id, date, client_id, amount) values ($1,'2026-11-17','1',1)", [A]);
ok(!!r.error, 'B no puede cargar una venta a nombre de A');
r = await as(B, "insert into public.sales (date, client_id, name, amount, tx, brand) values ('2026-11-17','68336','Maria',100,'51271','novara markets')");
ok(!!r.error && /duplicate|unique/i.test(r.error), 'misma transacción y marca en la mesa: rechazada');
r = await as(B, "insert into public.sales (date, client_id, amount, tx, brand) values ('2026-11-17','70001',250,'51271','Trade24Seven') returning id");
ok(!r.error, 'misma transacción en otra marca: permitida');
const saleB = r.rows[0].id;
r = await as(B, "insert into public.sales (user_id, date, client_id, amount, tx) values ($1,'2026-11-17','71000',100,'71000') returning id", [C]);
ok(!!r.error, 'un agente no carga ventas a nombre de otro');

// ---------- privados ----------
await as(A, "insert into public.agenda (client_id, kw, due) values ('4521','docs','2026-11-18T09:00')");
await as(A, `insert into public.settings (cfg) values ('{"base":33500}')`);
await as(A, "insert into public.shifts (date, data) values ('2026-11-17','{}')");
await as(A, "insert into public.adjustments (ym, n) values ('2026-11', 3)");
for (const t of ['agenda', 'settings', 'shifts', 'adjustments']) {
  r = await as(B, `select * from public.${t}`);
  ok(r.rows.length === 0, `B no ve ${t} de A`);
}
r = await as(A, 'select * from public.settings');
ok(r.rows.length === 1, 'A ve sus settings');
r = await as(B, "insert into public.agenda (user_id, client_id, due) values ($1, 'x', '2026-11-18T09:00')", [A]);
ok(!!r.error, 'B no puede escribir en la agenda de A');

// ---------- snippets ----------
r = await as(A, "insert into public.snippets (shortcut, title, body) values ('kyc','KYC','Hola {yo}...') returning id");
ok(!r.error, 'A crea un snippet privado');
const snipA = r.rows[0].id;
r = await as(A, "insert into public.snippets (shortcut, body) values ('kyc','otro')");
ok(!!r.error, 'A no puede repetir su atajo');
r = await as(A, "insert into public.snippets (shortcut, body) values ('KYC Doc','x')");
ok(!!r.error, 'atajo con mayúsculas o espacios: rechazado');
r = await as(B, 'select * from public.snippets');
ok(r.rows.length === 0, 'B no ve el snippet privado de A');
r = await as(A, "insert into public.snippets (shortcut, body, shared) values ('saludo','Buenas!', true) returning id");
const snipShared = r.rows[0].id;
r = await as(B, 'select shortcut from public.snippets');
ok(r.rows.length === 1 && r.rows[0].shortcut === 'saludo', 'B ve el snippet compartido de A');
r = await as(B, "insert into public.snippets (shortcut, body) values ('kyc','el mío') returning id");
ok(!r.error, 'B puede tener su propio /kyc');
r = await as(B, "update public.snippets set body = 'hackeado' where id = $1 returning id", [snipShared]);
ok(!r.error && r.rows.length === 0, 'B (agente) no edita el compartido de A');
r = await as(B, 'delete from public.snippets where id = $1 returning id', [snipA]);
ok(!r.error && r.rows.length === 0, 'B no borra el privado de A');

// ---------- clientes new ----------
r = await as(A, "insert into public.leads (client_id, name, date) values ('80001','Ana','2026-11-17'),('80002','Beto','2026-11-17') returning id");
ok(!r.error && r.rows.length === 2, 'A registra 2 clientes new');
r = await as(B, "insert into public.leads (client_id, name) values ('80001','Ana') on conflict (team_id, client_id) do nothing returning id");
ok(!r.error && r.rows.length === 0, 'el mismo cliente no se registra dos veces en la mesa');
r = await as(B, 'select client_id from public.leads');
ok(r.rows.length === 2, 'B ve los clientes de la mesa');
r = await as(B, "delete from public.leads where client_id = '80001' returning id");
ok(!r.error && r.rows.length === 0, 'B no borra clientes de A');
r = await as(B, "insert into public.leads (user_id, client_id) values ($1, '1')", [A]);
ok(!!r.error, 'B no registra clientes a nombre de A');

// ---------- roles ----------
r = await as(B, "update public.profiles set role = 'admin' where id = $1", [B]);
ok(!!r.error, 'B no puede hacerse admin');
r = await as(B, "update public.profiles set name = 'Alfonso R.' where id = $1 returning name", [B]);
ok(!r.error && r.rows[0].name === 'Alfonso R.', 'B cambia su nombre');
r = await as(A, "update public.profiles set role = 'leader' where id = $1 returning role", [C]);
ok(!r.error && r.rows[0].role === 'leader', 'A pone a C de team leader');
r = await as(C, 'update public.sales set amount = 260 where id = $1 returning amount', [saleB]);
ok(!r.error && r.rows.length === 1, 'el team leader corrige una venta de B');
r = await as(C, "insert into public.sales (user_id, date, client_id, amount, tx, brand) values ($1,'2026-11-17','72000',150,'72000','Trade24Seven'), ($2,'2026-11-17','72001',90,'72001','Novara Markets') returning user_id", [B, A]);
ok(!r.error && r.rows.length === 2 && r.rows[0].user_id === B, 'el team leader carga ventas de la mesa a nombre de cada uno (las dos marcas)');
r = await as(C, "insert into public.sales (user_id, date, client_id, amount) values ('00000000-0000-0000-0000-000000000000','2026-11-17','1',1)");
ok(!!r.error, 'ni el team leader carga a nombre de alguien de afuera');
r = await as(C, 'update public.sales set user_id = $2 where id = $1 returning user_id', [saleB, A]);
ok(!r.error && r.rows[0].user_id === A, 'el team leader cambia el vendedor de una venta');
R = await rpc(C, "select public.set_crm_name($1, ' Alfonso Rodriguez ') j", [B]);
ok(R.ok && (await db.query('select crm_name from public.profiles where id = $1', [B])).rows[0].crm_name === 'Alfonso Rodriguez', 'el team leader guarda cómo figura alguien en el CRM');
R = await rpc(B, "select public.set_crm_name($1, 'x') j", [B]);
ok(!!R.error, 'un agente no cambia nombres del CRM');
r = await as(C, "update public.snippets set body = 'Buenas tardes!' where id = $1 returning id", [snipShared]);
ok(!r.error && r.rows.length === 1, 'el team leader corrige un snippet compartido');
r = await as(A, "update public.profiles set role = 'agent' where id = $1", [A]);
ok(!!r.error, 'el único admin no puede sacarse el rol');
r = await as(B, "update public.teams set invite_code = 'X' returning id");
ok(!r.error && r.rows.length === 0, 'B no cambia el código de la mesa');

// ---------- social ----------
const ping = (uid, kind, to = null, body = null) => as(uid, 'insert into public.pings (kind, to_id, body) values ($1, $2, $3) returning id, team_id', [kind, to, body]);
r = await ping(B, 'mate');
ok(!r.error && r.rows.length === 1, 'B pide un mate a toda la mesa');
const mateB = r.rows[0].id;
r = await ping(B, 'mate');
ok(!!r.error && /mate.*min/.test(r.error), 'pedir otro mate enseguida: hay que esperar (' + (r.error || '').slice(0, 60) + ')');
r = await ping(B, 'd10', C);
ok(!r.error, 'B le pregunta a C si sale a los 10');
const d10 = r.rows[0].id;
r = await ping(B, 'd10', C);
ok(!!r.error && /esperá/.test(r.error), 'la misma pregunta a la misma persona: hay que esperar');
r = await ping(B, 'd30', B);
ok(!!r.error, 'no se puede pedir algo a uno mismo');
r = await ping(B, 'msg', C, '   ');
ok(!!r.error, 'mensaje vacío: no');
r = await as(C, 'select id from public.pings');
ok(r.rows.length === 2, 'C ve el mate de la mesa y lo que le mandaron');
r = await as(A, 'select id from public.pings');
ok(r.rows.length === 1, 'A ve solo el mate de la mesa (no lo de B a C)');
R = await rpc(A, 'select public.reply_ping($1, $2) j', [d10, 'si']);
ok(!!R.error, 'A no contesta lo que era para C');
R = await rpc(C, 'select public.reply_ping($1, $2) j', [d10, 'si']);
ok(R.ok === true, 'C contesta que sí');
R = await rpc(B, 'select public.reply_ping($1, $2) j', [mateB, 'si']);
ok(!!R.error, 'nadie se contesta a sí mismo');
R = await rpc(C, 'select public.reply_ping($1, $2) j', [mateB, 'no']);
r = await db.query('select reply from public.pings where id = $1', [mateB]);
ok(R.ok === true && R.skip === true && r.rows[0].reply === null, 'un "ahora no" al mate no lo cierra ni le llega a B');
R = await rpc(A, 'select public.reply_ping($1, $2) j', [mateB, 'si']);
ok(R.ok === true, 'A le ceba el mate a B (el primer sí)');
R = await rpc(C, 'select public.reply_ping($1, $2) j', [mateB, 'si']);
ok(R.ok === false && R.taken === true, 'el mate ya lo cebó otro');
r = await as(A, "update public.pings set reply = 'no' where id = $1 returning id", [mateB]);
ok(!!r.error || r.rows.length === 0, 'las respuestas solo por la función (nadie edita a mano)');
r = await as(B, "update public.profiles set quiet_until = now() + interval '1 hour' where id = $1 returning quiet_until", [B]);
ok(!r.error && r.rows.length === 1, 'B silencia los avisos sociales');
await db.query("insert into public.pings (team_id, from_id, kind, created_at) select team_id, $1, 'mate', now() - interval '8 days' from public.profiles where id = $1", [M]);
await db.query("update public.pings set created_at = now() - interval '8 days' where from_id = $1", [M]);
r = await ping(C, 'd30');
ok((await db.query('select count(*)::int c from public.pings where from_id = $1', [M])).rows[0].c === 0, 'los pedidos de hace más de una semana se borran solos');

// toques
r = await ping(B, 'toque');
ok(!!r.error && /toque/.test(r.error), 'el toque es para alguien');
r = await ping(B, 'toque', C);
ok(!r.error, 'B le da un toque a C');
const toqueB = r.rows[0].id;
r = await ping(B, 'toque', C);
ok(!!r.error && /COOLDOWN/.test(r.error), 'otro toque a C enseguida: cooldown');
r = await ping(B, 'toque', M);
ok(!r.error, 'a otra persona sí puede darle un toque');
R = await rpc(C, 'select public.reply_ping($1, $2) j', [toqueB, 'si']);
ok(R.ok === true, 'C le devuelve el toque');

// pedir ayuda (al team leader y a los administradores)
r = await ping(B, 'ayuda');
ok(!r.error, 'B pide ayuda');
const ayudaB = r.rows[0].id;
r = await ping(B, 'ayuda');
ok(!!r.error && /COOLDOWN/.test(r.error) && /ayuda/.test(r.error), 'otra vez enseguida: ya les llegó (pausa de un minuto)');
R = await rpc(M, 'select public.reply_ping($1, $2) j', [ayudaB, 'si']);
ok(R.ok === true, 'el team leader dice "Voy"');
R = await rpc(A, 'select public.reply_ping($1, $2) j', [ayudaB, 'si']);
ok(R.ok === false && R.taken === true, 'si otro ya va, queda tomado');

// ---------- chat ----------
const team = (await db.query('select id from public.chats where kind = $1', ['team'])).rows;
ok(team.length === 1, 'hay un chat de toda la mesa (aunque el SQL se corra dos veces)');
const TC = team[0].id;
const FL = (await db.query("select id from public.chats where kind = 'floor'")).rows.map((x) => x.id)[0];
const rid = async (uid, q, params) => { const r = await as(uid, q, params); return r.error ? { error: r.error } : r.rows[0].j; };
const say = (uid, cid, body) => as(uid, 'insert into public.messages (chat_id, body) values ($1, $2) returning id, user_id, body', [cid, body]);
r = await say(A, TC, '  Buen día, mesa!  ');
ok(!r.error && r.rows[0].body === 'Buen día, mesa!' && r.rows[0].user_id === A, 'A escribe en el chat de la mesa (sin espacios de más)');
r = await as(B, 'select body from public.messages where chat_id = $1', [TC]);
ok(r.rows.length === 1, 'B lo ve');
// quien entra a la mesa no ve el historial (1/12/2026): add_member le pone chat_since; ve solo lo de después
{
  const NU = (await db.query("select id, chat_since from public.profiles where name = 'Nuevo Ag'")).rows[0];
  ok(!!NU.chat_since, 'el que sumó el admin tiene chat_since');
  await db.query("update public.profiles set chat_since = now() + interval '1 minute' where id = $1", [NU.id]); // como si hubiera entrado después de ese mensaje
  r = await as(NU.id, 'select body from public.messages where chat_id = $1', [TC]);
  ok(r.rows.length === 0, 'y no ve lo que se escribió antes de entrar');
  await db.query("update public.profiles set chat_since = now() - interval '1 hour' where id = $1", [NU.id]);
  r = await as(NU.id, 'select body from public.messages where chat_id = $1', [TC]);
  ok(r.rows.length === 1, 'desde su chat_since sí ve los mensajes');
  await db.query("update public.profiles set chat_since = now() where id = $1", [NU.id]);
}
// el chat viejo de quien se cambió de mesa (1/12/2026): chat_archive → lee lo de su mesa anterior hasta ese momento, no escribe
{
  const FU = (await db.query("select id, team_id from public.profiles where name = 'Nuevo Ag'")).rows[0];
  const OT = (await db.query("insert into public.teams (name, slug, invite_code) values ('Otra mesa', 'otra', 'OTRA01X') returning id")).rows[0].id;
  await db.query('update public.profiles set team_id = $2 where id = $1', [FU.id, OT]);
  r = await as(FU.id, 'select body from public.messages where chat_id = $1', [TC]);
  ok(r.rows.length === 0, 'el que se fue de la mesa ya no lee su chat');
  await db.query("insert into public.chat_archive (user_id, team_id, until) values ($1, $2, now() + interval '1 second')", [FU.id, FU.team_id]);
  await db.query("update public.profiles set chat_since = null where id = $1", [FU.id]);
  r = await as(FU.id, 'select id, kind from public.chats where id = $1', [TC]);
  ok(r.rows.length === 1, 'con el chat viejo ve el chat de su mesa anterior');
  r = await as(FU.id, 'select body from public.messages where chat_id = $1', [TC]);
  ok(r.rows.length >= 1, 'y lo que se escribió hasta que se fue');
  r = await say(FU.id, TC, 'sigo acá?');
  ok(!!r.error, 'pero no escribe');
  r = await as(FU.id, 'select public.chat_archive_info() j', []);
  ok(!r.error && String(JSON.stringify(r.rows[0].j)).includes('Otra') === false && JSON.stringify(r.rows[0].j).includes(A), 'sabe los nombres de la gente de ese chat');
  await new Promise((res) => setTimeout(res, 1100));
  await say(A, TC, 'después de que se fue');
  r = await as(FU.id, 'select body from public.messages where chat_id = $1', [TC]);
  ok(!r.rows.some((x) => x.body === 'después de que se fue'), 'lo nuevo no lo ve');
  r = await as(FU.id, 'insert into public.chat_archive (user_id, team_id) values ($1, $2)', [FU.id, OT]);
  ok(!!r.error, 'nadie se pone un chat viejo solo');
  await db.query('delete from public.chat_archive where user_id = $1', [FU.id]);
  await db.query('update public.profiles set team_id = $2, chat_since = now() where id = $1', [FU.id, FU.team_id]);
  await db.query("delete from public.teams where id = $1", [OT]);
}
r = await say(B, TC, '   ');
ok(!!r.error, 'no se mandan mensajes vacíos');
r = await as(B, 'insert into public.messages (chat_id, user_id, body) values ($1, $2, $3)', [TC, A, 'soy A']);
ok(!!r.error, 'B no escribe a nombre de A');
// editar el propio mensaje hasta 1 minuto después; quién leyó
r = await say(A, TC, 'mensage con error');
const EM = r.rows[0].id;
r = await as(A, 'update public.messages set body = $2 where id = $1 returning body, edited_at is not null ed', [EM, 'mensaje sin error']);
ok(!r.error && r.rows[0].body === 'mensaje sin error' && r.rows[0].ed, `A edita su mensaje recién mandado (queda marcado como editado) (${JSON.stringify(r.error || r.rows)})`);
r = await as(B, 'update public.messages set body = $2 where id = $1 returning body', [EM, 'B lo cambia']);
ok(r.error || r.rows.length === 0, 'B no edita el mensaje de A');
r = await as(A, 'update public.messages set user_id = $2 where id = $1', [EM, B]);
ok(!!r.error, 'solo se cambia el texto');
await db.query("update public.messages set created_at = now() - interval '2 minutes' where id = $1", [EM]);
r = await as(A, 'update public.messages set body = $2 where id = $1 returning body', [EM, 'tarde']);
ok(r.error || r.rows.length === 0, 'pasado el minuto ya no se edita');
r = await as(A, "update public.chat_reads set read_at = now() where user_id = $1 and chat_id = $2", [A, TC]);
await as(B, 'insert into public.chat_reads (chat_id, read_at) values ($1, now()) on conflict (user_id, chat_id) do update set read_at = now()', [TC]);
r = await as(A, 'select public.chat_reads_of($1) j', [TC]);
ok(!r.error && r.rows.some((x) => String(x.j).includes(B)), 'A ve hasta dónde leyó B (quién leyó)');
r = await as(null, 'select public.chat_reads_of($1) j', [TC]);
ok(r.error || r.rows.length === 0, 'sin sesión no se ven las lecturas');
R = await rid(A, 'select public.chat_create($1, $2::uuid[])::text j', ['Los del fondo', [B, M, '00000000-0000-0000-0000-000000000000']]);
ok(!R.error && typeof R === 'string', 'A crea un grupo con B y Matias');
const G = R;
r = await as(A, 'select user_id from public.chat_members where chat_id = $1', [G]);
ok(r.rows.length === 3, 'el grupo tiene a A, B y Matias (nadie de afuera)');
r = await say(B, G, 'hola grupo');
ok(!r.error, 'B escribe en el grupo');
r = await as(C, 'select id from public.messages where chat_id = $1', [G]);
ok(r.rows.length === 0, 'C (fuera del grupo) no lo lee');
r = await say(C, G, 'me meto');
ok(!!r.error, 'C no escribe en el grupo');
r = await as(C, "select id from public.chats where kind <> 'floor'");
ok(r.rows.length === 1, 'C solo ve el chat de la mesa (y el de todo el piso)');
r = await as(B, 'insert into public.chats (kind, name) values ($1, $2)', ['group', 'trucho']);
ok(!!r.error, 'los grupos no se crean a mano (solo con la función)');
r = await as(B, 'insert into public.chat_members (chat_id, user_id) values ($1, $2)', [G, C]);
ok(!!r.error, 'no se suma gente a mano');
R = await rpc(C, 'select public.chat_add($1, $2::uuid[]) j', [G, [C]]);
ok(!!R.error, 'C no se puede sumar solo a un grupo');
R = await rpc(B, 'select public.chat_add($1, $2::uuid[]) j', [G, [C]]);
ok(R.ok && R.added === 1, 'B (que está adentro) suma a C');
r = await as(C, 'select body from public.messages where chat_id = $1', [G]);
ok(r.rows.length === 1, 'ahora C lee el grupo');
R = await rpc(B, 'select public.chat_rename($1, $2) j', [G, 'Fondo ☕']);
ok(R.ok && (await db.query('select name from public.chats where id = $1', [G])).rows[0].name === 'Fondo ☕', 'B le cambia el nombre');
R = await rpc(B, 'select public.chat_leave($1, $2) j', [G, C]);
ok(!!R.error, 'B no puede sacar a C (no creó el grupo)');
R = await rpc(A, 'select public.chat_leave($1, $2) j', [G, C]);
ok(R.ok, 'A (que lo creó) saca a C');
R = await rpc(B, 'select public.chat_leave($1) j', [G]);
ok(R.ok, 'B sale del grupo');
r = await as(B, 'select id from public.messages where chat_id = $1', [G]);
ok(r.rows.length === 0, 'B ya no lo lee');
// desvinculados desde el CRM
{
  let R2 = await rpc(B, 'select public.add_former($1) j', ['Gonzalo Perez']);
  ok(!!R2.error, 'un agente no crea desvinculados');
  R2 = await rpc(M, 'select public.add_former($1) j', ['  Gonzalo   Perez ']);
  ok(!!R2.error && /OTRA_MESA/.test(R2.error.message || R2.error), 'ya no se crean desvinculados: el que no es de la mesa es de otra mesa (1/12/2026)');
  R2 = await rpc(M, 'select public.add_former($1) j', ['Matias Me']);
  ok(R2.ok && !R2.new && R2.id === M, 'si es alguien de la mesa, devuelve a esa persona');
  R2 = await rpc(M, "select public.add_formers(array['Matias Me','Lucia Diaz','x']) j");
  ok(Array.isArray(R2) && R2[0].id === M && !R2[1].id && R2[1].error && R2[2].error, 'de a varios: devuelve a los de la mesa y no crea a nadie');
  R2 = await rpc(B, "select public.add_formers(array['Otro Mas']) j");
  ok(!!R2.error, 'un agente no lo usa');
  // los desvinculados que ya existían (de antes) siguen: uno a mano para probar
  let q;
  const GP = (await db.query("select public._new_seat((select team_id from public.profiles where id = $1), 'Gonzalo Perez', 'agent') id", [M])).rows[0].id;
  await db.query("update public.profiles set active = false, former = true, crm_name = 'Gonzalo Perez' where id = $1", [GP]);
  R2 = await rpc(M, 'select public.add_former($1) j', ['gonzalo perez']);
  ok(R2.ok && !R2.new && R2.id === GP, 'un desvinculado de antes se encuentra');
  R2 = await rpc(null, "select public.roster('matias') j");
  ok(!R2.people.some((p) => p.id === GP), 'no aparece en la lista para entrar');
  R2 = await rpc(null, `select public.pin_login('${GP}', '0000') j`);
  ok(!!R2.error || !R2.ok, 'y no puede entrar');
  // solo la mesa cuenta para la mesa: una venta nueva a nombre de un desvinculado va al piso
  q = await as(M, 'insert into public.sales (user_id, n, date, client_id, amount, brand, country) values ($1, 1, $2, $3, 100, $4, $5) returning id', [GP, '2026-12-01', 'F-9', 'Novara Markets', 'Chile']);
  ok(!q.error && q.rows.length === 0, 'una venta nueva de un desvinculado no entra a la mesa');
  q = await as(B, 'insert into public.sales (user_id, n, date, client_id, amount, brand) values ($1, 1, $2, $3, 100, $4) returning id', [GP, '2026-12-01', 'F-8', 'Novara Markets']);
  ok(!!q.error && !(await db.query("select 1 from public.floor_sales where client_id = 'F-8'")).rows.length, 'un agente no carga a nombre de un desvinculado (ni llena el piso así)');
  q = await db.query("select rep, country from public.floor_sales where client_id = 'F-9'");
  ok(q.rows.length === 1 && q.rows[0].rep === 'Gonzalo Perez' && q.rows[0].country === 'Chile', 'va al piso con su nombre del CRM');
  q = await as(M, 'insert into public.sales (user_id, n, date, client_id, amount, brand) values ($1, 1, $2, $3, 100, $4), ($1, 2, $2, $5, 120, $4) returning id', [B, '2025-03-10', 'F-1', 'Trade24Seven', 'F-2']);
  ok(!q.error && q.rows.length === 2, 'las de alguien activo de la mesa sí entran');
  await db.query("update public.sales set user_id = $1 where client_id in ('F-1','F-2')", [GP]); // como si fueran ventas viejas del desvinculado
  await db.query("delete from public.floor_sales where client_id = 'F-9'");
  q = await as(B, 'update public.profiles set former = true where id = $1', [B]);
  ok(!!q.error, 'nadie se cambia la marca de desvinculado');
  R2 = await rpc(B, `select public.merge_former('${GP}', '${B}') j`);
  ok(!!R2.error, 'un agente no une desvinculados');
  R2 = await rpc(M, `select public.merge_former('${A}', '${B}') j`);
  ok(!!R2.error, 'solo se unen desvinculados del CRM (no a alguien de la mesa)');
  const nB = (await db.query('select coalesce(max(n),0)::int m from public.sales where user_id = $1', [B])).rows[0].m;
  R2 = await rpc(M, `select public.merge_former('${GP}', '${B}') j`);
  ok(R2.ok && R2.moved === 2, 'era B: el team leader los une');
  q = await db.query("select user_id, n from public.sales where client_id in ('F-1','F-2') order by n");
  ok(q.rows.every((r) => r.user_id === B) && q.rows[0].n === nB + 1 && q.rows[1].n === nB + 2, 'las ventas pasan a B con números nuevos');
  q = await db.query('select count(*)::int c from public.profiles where id = $1', [GP]);
  ok(q.rows[0].c === 0 && (await db.query('select crm_name from public.profiles where id = $1', [B])).rows[0].crm_name, 'el desvinculado se borra y B queda con ese nombre en el CRM');
}
// el piso: depósitos de otras mesas (30/11/2026)
{
  R = await rpc(B, `select public.floor_add($1::jsonb) j`, [JSON.stringify([{ date: '2026-11-30', id: 'P-1', amount: 100, rep: 'Ajena Uno' }])]);
  ok(!!R.error, 'un agente no carga ventas del piso');
  R = await rpc(M, `select public.floor_add($1::jsonb) j`, [JSON.stringify([
    { date: '2026-11-30', time: '10:00', id: 'P-1', amount: 100, rep: 'Ajena Uno', desk: 'Mesa 2', country: 'Chile', aff: '1', camp: 'C' },
    { date: '2026-11-30', id: 'P-1', amount: 100, rep: 'Ajena Uno' }, { date: 'x', id: 'P-2', amount: 100, rep: 'Ajena Dos' },
    { date: '2026-11-30', id: 'P-3', amount: 50, rep: 'Sofia Ar' }])]);
  ok(R.ok && R.added === 1, `el team leader carga las del piso: una entra, la repetida y la rota no, y la de alguien de la mesa tampoco (${JSON.stringify(R)})`);
  let q = await as(B, 'select client_id, rep, "desk" from public.floor_sales order by client_id');
  ok(q.rows.length === 1 && q.rows[0].rep === 'Ajena Uno' && q.rows[0].desk === 'Mesa 2', 'cualquiera de la mesa las lee (compartidas)');
  q = await as(B, "insert into public.floor_sales (date, client_id) values ('2026-11-30', 'P-9')");
  ok(!!q.error, 'nadie escribe directo en el piso');
}
// target individual
{
  const Ag = (await db.query("select id from public.profiles where name='Melany Go'")).rows[0].id;
  let q = await as(M, "insert into public.user_targets (user_id, ym, ftds) values ($1, '2026-11', 20), ($2, '2026-11', 15) returning 1", [Ag, B]);
  ok(!q.error && q.rows.length === 2, 'el team leader fija el target de dos agentes');
  q = await as(Ag, "select user_id::text u, ftds from public.user_targets where ym = '2026-11'");
  ok(q.rows.length === 1 && q.rows[0].u === Ag && q.rows[0].ftds === 20, 'cada agente ve solo el suyo');
  q = await as(Ag, "update public.user_targets set ftds = 5 where user_id = $1 returning 1", [Ag]);
  ok(!!q.error || q.rows.length === 0, 'y no se lo cambia');
  q = await as(Ag, "insert into public.user_targets (user_id, ym, ftds) values ($1, '2026-12', 3)", [Ag]);
  ok(!!q.error, 'ni se pone uno');
  q = await as(M, "select count(*)::int c from public.user_targets where ym = '2026-11'");
  ok(q.rows[0].c === 2, 'el team leader ve los de todos');
  q = await as(M, "update public.user_targets set ftds = 22 where user_id = $1 and ym = '2026-11' returning ftds", [Ag]);
  ok(!q.error && q.rows[0].ftds === 22, 'y los cambia');
  q = await as(null, 'select * from public.user_targets');
  ok(!!q.error || q.rows.length === 0, 'sin sesión no se ven');
}
// foto de perfil
{
  const PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  let q = await as(A, 'insert into public.avatars (mime, data) values ($1, $2) returning user_id::text', ['image/png', PX]);
  ok(!q.error && q.rows[0].user_id === A, 'A sube su foto');
  q = await as(B, 'select data from public.avatars where user_id = $1', [A]);
  ok(q.rows.length === 1 && q.rows[0].data === PX, 'B la ve');
  q = await as(B, 'update public.avatars set data = $1 where user_id = $2 returning 1', [PX, A]);
  ok(!q.error && q.rows.length === 0, 'B no le cambia la foto a A');
  q = await as(B, 'insert into public.avatars (user_id, mime, data) values ($1, $2, $3)', [A, 'image/png', PX]);
  ok(!!q.error, 'ni sube una a su nombre');
  q = await as(A, 'insert into public.avatars (mime, data) values ($1, $2) on conflict (user_id) do update set data = excluded.data returning 1', ['image/png', '<svg onload=x>']);
  ok(!!q.error, 'la foto tiene que ser una imagen');
  q = await as(null, 'select * from public.avatars');
  ok(!!q.error || q.rows.length === 0, 'sin sesión no se ven las fotos');
  q = await as(A, 'delete from public.avatars where user_id = $1 returning 1', [A]);
  ok(!q.error && q.rows.length === 1, 'A saca su foto');
}
// responder y reaccionar
{
  let q = await say(A, G, 'para responder');
  const M1 = q.rows[0].id;
  q = await as(M, 'insert into public.messages (chat_id, body, reply_to) values ($1, $2, $3) returning reply_to::text', [G, 'te respondo', M1]);
  ok(!q.error && q.rows[0].reply_to === M1, 'Matias responde a un mensaje de A');
  q = await as(A, 'insert into public.messages (chat_id, body, reply_to) values ($1, $2, $3) returning reply_to', [TC, 'otro chat', M1]);
  ok(!q.error && q.rows[0].reply_to === null, 'no se responde a un mensaje de otro chat');
  q = await as(M, 'insert into public.message_reactions (message_id, emoji) values ($1, $2) returning chat_id::text', [M1, '👍']);
  ok(!q.error && q.rows[0].chat_id === G, 'Matias reacciona 👍 (el chat sale del mensaje)');
  q = await as(M, 'insert into public.message_reactions (message_id, emoji) values ($1, $2)', [M1, '👍']);
  ok(!!q.error, 'la misma reacción no se repite');
  q = await as(M, 'insert into public.message_reactions (message_id, emoji) values ($1, $2)', [M1, '💩']);
  ok(!!q.error, 'solo los emojis de la lista');
  q = await as(B, 'insert into public.message_reactions (message_id, emoji) values ($1, $2)', [M1, '🔥']);
  ok(!!q.error, 'B (que no está en el grupo) no reacciona');
  q = await as(B, 'select * from public.message_reactions where message_id = $1', [M1]);
  ok(q.rows.length === 0, 'ni las ve');
  q = await as(A, 'select emoji from public.message_reactions where message_id = $1', [M1]);
  ok(q.rows.length === 1, 'A la ve');
  q = await as(A, 'delete from public.message_reactions where message_id = $1 returning 1', [M1]);
  ok(!q.error && q.rows.length === 0, 'A no borra la reacción de Matias');
  q = await as(M, 'delete from public.message_reactions where message_id = $1 returning 1', [M1]);
  ok(!q.error && q.rows.length === 1, 'Matias la saca');
}
// imágenes del chat
const B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
r = await as(A, 'insert into public.chat_files (chat_id, mime, w, h, data) values ($1, $2, 1, 1, $3) returning id::text', [G, 'image/png', B64]);
ok(!r.error, 'A sube una imagen al grupo');
const F1 = r.rows && r.rows[0].id;
r = await as(M, 'select data from public.chat_files where id = $1', [F1]);
ok(r.rows.length === 1 && r.rows[0].data === B64, 'Matias (del grupo) la ve');
r = await as(B, 'select data from public.chat_files where id = $1', [F1]);
ok(r.rows.length === 0, 'B (que salió del grupo) no la ve');
r = await as(B, 'insert into public.chat_files (chat_id, mime, data) values ($1, $2, $3)', [G, 'image/png', B64]);
ok(!!r.error, 'B no sube imágenes al grupo');
r = await as(A, 'insert into public.chat_files (chat_id, mime, data) values ($1, $2, $3)', [G, 'image/png', '<script>alert(1)</script>']);
ok(!!r.error, 'solo se guarda base64');
r = await as(A, 'insert into public.chat_files (chat_id, mime, data) values ($1, $2, $3)', [G, 'text/html', B64]);
ok(!!r.error, 'solo imágenes');
r = await say(M, G, `[img:${F1}:1x1] es mía`);
ok(!!r.error, 'no se manda la imagen de otro');
r = await say(A, TC, `[img:${F1}:1x1]`);
ok(!!r.error, 'ni en otro chat');
r = await say(A, G, `[img:${F1}:1x1] mirá esto`);
ok(!r.error, 'A manda la imagen con texto');
r = await as(M, 'delete from public.chat_files where id = $1 returning id', [F1]);
ok(!r.error && r.rows.length === 0, 'Matias no borra la imagen de A');
r = await as(A, 'delete from public.messages where id = $1', [r.error ? null : (await db.query("select id from public.messages where body like '[img:%'")).rows[0].id]);
ok((await db.query('select count(*)::int c from public.chat_files where id = $1', [F1])).rows[0].c === 0, 'al borrar el mensaje se borra la imagen');
// GIFs (solo de Tenor, GIPHY o Klipy) y audios (para siempre o de una vez), 3/12/2026
r = await say(A, G, '[gif:220x165:https://media.tenor.com/8QP4JDPp85UAAAAM/kido.gif] jaja');
ok(!r.error, 'A manda un GIF de Tenor' + (r.error ? ' ' + r.error : ''));
r = await say(A, G, '[gif:200x200:https://static.klipy.com/ii/c3a19a0b747a76e98651f2b9a3cca5ff/15/a3/E10wQjEC.gif]');
ok(!r.error, 'y uno de Klipy');
r = await say(A, G, '[gif:220x165:https://evil.example.com/x.gif]');
ok(!!r.error, 'un GIF de otro lado no se manda');
r = await say(A, G, '[gif:220x165:https://media.tenor.com/x" onerror="alert(1)]');
ok(!!r.error, 'ni un link con comillas');
const AUD = 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////FUmpZpkq17GDD0JATYCGQ2hyb21lV0GGQ2hyb21lFlSua7+uvdeBAXPFh1sl8b/Ox4E=';
r = await as(A, "select public.audio_put($1, 'audio/webm;codecs=opus', 4, false, $2)::text id", [G, AUD]);
ok(!r.error, 'A sube un audio al grupo');
const AU1 = r.rows && r.rows[0].id;
r = await as(B, "select public.audio_put($1, 'audio/webm', 4, false, $2)::text id", [G, AUD]);
ok(!!r.error, 'B (que salió del grupo) no sube audios');
r = await as(A, "select public.audio_put($1, 'audio/webm', 4, false, '<script>')::text id", [G]);
ok(!!r.error, 'solo base64');
r = await as(A, 'select data from public.chat_audio_data');
ok(!!r.error || r.rows.length === 0, 'el sonido no se lee directo de la tabla');
r = await say(A, G, `[aud1:${AU1}:4]`);
ok(!!r.error, 'un audio normal no se manda como de una vez');
r = await say(M, G, `[aud:${AU1}:4]`);
ok(!!r.error, 'ni se manda el audio de otro');
r = await say(A, G, `[aud:${AU1}:4]`);
ok(!r.error, 'A manda el audio');
r = await as(M, 'select public.audio_get($1) j', [AU1]);
ok(!r.error && J(r.rows[0].j).data === AUD, 'Matias lo escucha');
r = await as(M, 'select public.audio_get($1) j', [AU1]);
ok(!r.error, 'y lo vuelve a escuchar (es para siempre)');
r = await as(B, 'select public.audio_get($1) j', [AU1]);
ok(!!r.error, 'B (que salió del grupo) no');
r = await as(A, 'select user_id::text u from public.chat_audio_plays where audio_id = $1', [AU1]);
ok(!r.error && r.rows.length === 1 && r.rows[0].u === M, 'A ve que lo escuchó Matias');
r = await as(A, "select public.audio_put($1, 'audio/webm;codecs=opus', 3, true, $2)::text id", [G, AUD]);
const AU2 = r.rows && r.rows[0].id;
r = await say(A, G, `[aud:${AU2}:3]`);
ok(!!r.error, 'uno de una vez no se manda como normal');
r = await say(A, G, `[aud1:${AU2}:3]`);
ok(!r.error, 'A manda un audio de una vez');
r = await as(A, 'select public.audio_get($1) j', [AU2]);
ok(!!r.error && /ONCE_MINE/.test(r.error), 'el que lo manda no lo escucha');
r = await as(M, 'select public.audio_get($1) j', [AU2]);
ok(!r.error && J(r.rows[0].j).data === AUD, 'Matias lo escucha una vez');
r = await as(M, 'select public.audio_get($1) j', [AU2]);
ok(!!r.error && /ONCE_USED/.test(r.error), 'y no dos');
{
  const left = (await db.query(`select count(*)::int c from public.profiles p where p.active and not p.bot and p.role <> 'director' and p.id <> $1
    and exists (select 1 from public.chat_members m where m.chat_id = $2 and m.user_id = p.id)
    and not exists (select 1 from public.chat_audio_plays y where y.audio_id = $3 and y.user_id = p.id)`, [A, G, AU2])).rows[0].c;
  const n = (await db.query('select count(*)::int c from public.chat_audio_data where id = $1', [AU2])).rows[0].c;
  ok(left > 0 ? n === 1 : n === 0, `cuando lo escucharon todos, el sonido se borra (faltan ${left}, sonido ${n})`);
}
r = await as(A, "delete from public.messages where body like '[aud:%'");
ok(!r.error && (await db.query('select count(*)::int c from public.chat_audios where id = $1', [AU1])).rows[0].c === 0, 'al borrar el mensaje se borra el audio');
await db.query("delete from public.messages where body like '[gif:%' or body like '[aud1:%'");
// datos compartidos (una foto de una tarjeta) y avisos del team leader o un administrador
r = await as(A, 'insert into public.chat_cards (chat_id, title, html) values ($1, $2, $3) returning id::text', [G, 'Campaña caliente', '<section class="card"><h3>Campaña caliente</h3></section>']);
ok(!r.error, 'A comparte una tarjeta en el grupo');
const K1 = r.rows && r.rows[0].id;
r = await as(M, 'select title, html from public.chat_cards where id = $1', [K1]);
ok(r.rows.length === 1 && r.rows[0].title === 'Campaña caliente', 'Matias (del grupo) la ve');
r = await as(B, 'select 1 from public.chat_cards where id = $1', [K1]);
ok(r.rows.length === 0, 'B (que no está en el grupo) no la ve');
r = await as(B, 'insert into public.chat_cards (chat_id, title, html) values ($1, $2, $3)', [G, 'x', 'x']);
ok(!!r.error, 'B no comparte en un grupo donde no está');
r = await say(M, G, `[card:${K1}] Campaña caliente`);
ok(!!r.error, 'no se manda la tarjeta de otro');
r = await say(A, TC, `[card:${K1}] Campaña caliente`);
ok(!!r.error, 'ni en otro chat');
r = await say(A, G, `[card:${K1}] Campaña caliente\nmiren esto`);
ok(!r.error, 'A manda la tarjeta con un comentario');
const roleB = (await db.query('select role from public.profiles where id = $1', [B])).rows[0].role;
r = await as(B, 'insert into public.messages (chat_id, body, aviso) values ($1, $2, true) returning id', [TC, 'Aviso de prueba']);
ok(roleB === 'agent' && !!r.error && /AVISO/.test(r.error), `un agente no manda avisos (${roleB}: ${r.error})`);
r = await as(M, 'insert into public.messages (chat_id, body, aviso) values ($1, $2, true) returning aviso', [TC, 'Hoy cierra temprano']);
ok(!r.error && r.rows[0].aviso === true, 'el team leader manda un aviso a toda la mesa');
r = await as(B, "select aviso from public.messages where body = 'Hoy cierra temprano'");
ok(r.rows.length === 1 && r.rows[0].aviso === true, 'y a los de la mesa les llega como aviso');
r = await as(M, "update public.messages set aviso = false where body = 'Hoy cierra temprano' returning 1");
ok(!!r.error || r.rows.length === 0, 'un aviso no se cambia después');
r = await as(A, 'delete from public.messages where id = $1', [(await db.query("select id from public.messages where body like '[card:%'")).rows[0].id]);
ok((await db.query('select count(*)::int c from public.chat_cards where id = $1', [K1])).rows[0].c === 0, 'al borrar el mensaje se borra la tarjeta');
R = await rpc(B, 'select public.chat_leave($1) j', [TC]);
ok(!!R.error, 'del chat de la mesa no se sale');
// privados
R = await rid(A, 'select public.chat_dm($1)::text j', [C]);
const D1 = R;
R = await rid(C, 'select public.chat_dm($1)::text j', [A]);
ok(typeof D1 === 'string' && R === D1, 'el privado entre A y C es uno solo, lo abra quien lo abra');
R = await rid(A, 'select public.chat_dm($1)::text j', [A]);
ok(!!R.error, 'no hay privado con uno mismo');
r = await say(C, D1, 'che, ¿salís a los 10?');
ok(!r.error, 'C escribe por privado');
r = await as(B, 'select id from public.messages where chat_id = $1', [D1]);
ok(r.rows.length === 0, 'B no lee el privado de A y C');
r = await as(A, 'delete from public.messages where chat_id = $1 returning id', [D1]);
ok(!r.error && r.rows.length === 0, 'A no borra mensajes de C');
r = await as(C, 'delete from public.messages where chat_id = $1 returning id', [D1]);
ok(!r.error && r.rows.length === 1, 'C borra su mensaje');
r = await as(A, 'update public.messages set body = $2 where chat_id = $1 and user_id <> $3 returning id', [TC, 'editado', A]);
ok(!r.error && r.rows.length === 0, 'los mensajes de otros no se editan');
// leídos y silenciar
r = await as(B, 'insert into public.chat_reads (chat_id, read_at, muted) values ($1, now(), true) on conflict (user_id, chat_id) do update set muted = true returning muted', [TC]);
ok(!r.error && r.rows[0].muted === true, 'B marca leído y silencia el chat de la mesa');
r = await as(A, 'select * from public.chat_reads');
ok(r.rows.length === 0, 'A no ve lo que leyó B');
r = await as(B, 'insert into public.chat_reads (chat_id) values ($1)', [D1]);
ok(!!r.error, 'no se marca un chat ajeno');
// otra mesa
const t2 = (await db.query("insert into public.teams (name, invite_code) values ('Otra', 'OTRA-1') returning id")).rows[0].id;
const X = (await db.query("select public._new_seat($1, 'Xavier Ot', 'agent') id", [t2])).rows[0].id;
await db.query("insert into public.chats (team_id, kind, name) values ($1, 'team', 'Otra mesa')", [t2]);
r = await as(X, 'select id from public.messages');
ok(r.rows.length === 0, 'alguien de otra mesa no lee nada');
r = await say(X, TC, 'hola');
ok(!!r.error, 'ni escribe en el chat de Team Matías');
R = await rid(A, 'select public.chat_create($1, $2::uuid[])::text j', ['Con X', [X]]);
ok((await db.query('select count(*)::int c from public.chat_members where chat_id = $1', [R])).rows[0].c === 1, 'no se puede meter a alguien de otra mesa en un grupo');
// todo el piso (18/12/2026): un chat de todas las mesas activas; mesa contra mesa y quién es quién
{
  ok(!!FL && (await db.query("select count(*)::int c from public.chats where kind = 'floor'")).rows[0].c === 1, 'hay un solo chat de todo el piso (aunque el SQL se corra dos veces)');
  r = await as(X, 'select id, kind from public.chats');
  ok(r.rows.length === 2 && r.rows.some((c) => c.id === FL), 'alguien de otra mesa ve su chat y el de todo el piso');
  let m1 = await say(A, FL, 'hola piso'), m2 = await say(X, FL, 'hola desde la otra mesa');
  ok(!m1.error && !m2.error, 'los de las dos mesas escriben en todo el piso');
  r = await as(X, 'select body from public.messages order by created_at');
  ok(r.rows.length === 2 && r.rows[0].body === 'hola piso', `y se leen entre sí, sin ver nada más de la otra mesa (${JSON.stringify(r.rows)})`);
  r = await as(X, "insert into public.message_reactions (message_id, chat_id, emoji) values ($1, $2, '🔥') returning emoji", [m1.rows[0].id, FL]);
  ok(!r.error && r.rows.length === 1, 'y reaccionan');
  r = await as(M, 'insert into public.messages (chat_id, body, aviso) values ($1, $2, true)', [FL, 'aviso a todo el piso']);
  ok(!!r.error && /PISO/.test(r.error), 'en todo el piso no hay avisos');
  R = await rpc(A, 'select public.poll_create($1, $2, $3::text[]) j', [FL, '¿mate?', ['sí', 'no']]);
  ok(!!R.error && /PISO/.test(R.error), `ni encuestas (${R.error})`);
  ok((await db.query('select count(*)::int c from public.polls where chat_id = $1', [FL])).rows[0].c === 0, 'y no queda la encuesta suelta');
  r = await as(A, 'insert into public.chat_files (chat_id, mime, w, h, data) values ($1, $2, 1, 1, $3)', [FL, 'image/png', B64]);
  ok(!!r.error && /PISO/.test(r.error), `ni se guarda una foto ahí (${r.error})`);
  r = await as(A, "select public.audio_put($1, 'audio/webm', 4, false, $2)::text id", [FL, AUD]);
  ok(!!r.error && /PISO/.test(r.error) && (await db.query('select count(*)::int c from public.chat_audios where chat_id = $1', [FL])).rows[0].c === 0, `ni un audio (${r.error})`);
  await as(X, 'insert into public.chat_reads (chat_id, read_at) values ($1, now()) on conflict (user_id, chat_id) do update set read_at = excluded.read_at', [FL]);
  r = await as(A, 'select * from public.chat_reads_of($1)', [FL]);
  ok(!r.error && r.rows.length === 0, 'y no se mira quién de las otras mesas lo leyó');
  R = await rpc(X, 'select public.piso_people() j');
  ok(R.teams.length === 2 && R.people.some((p) => p.id === A) && R.people.some((p) => p.id === X) && Object.keys(R.people[0]).sort().join() === 'bot,id,name,role,team_id', `quién es quién: el nombre, la mesa y el rol, nada más (${Object.keys(R.people[0])})`);
  R = await rpc(null, 'select public.piso_people() j');
  ok(!!R.error || R == null, 'sin sesión no');
  const d = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  await db.query("insert into public.sales (team_id, user_id, date, client_id, amount, tx, reg) values ($1, $2, '2026-01-07', 'P1', 100, 'P1', '2026-01-07 10:00'), ($1, $2, '2026-01-08', 'P2', 100, 'P2', '2026-01-02 10:00')", [t2, X]);
  await db.query(`insert into public.crm_clients (team_id, brand, client_id, reg, status_group, ftd_at, gone_at) values
    ($1, 'Novara Markets', 'P1', '2026-01-07 09:00', 'new', null, null), ($1, 'Novara Markets', 'P7', '2026-01-08 23:50', 'ftd', null, null), ($1, 'Novara Markets', 'P8', '2026-01-08 11:00', 'new', null, null),
    ($1, 'Novara Markets', 'P9', '2026-01-08 11:00', 'new', null, now()), ($1, 'Novara Markets', 'P10', '2026-01-09 00:05', 'ftd', null, null), ($1, 'Trade24Seven', 'P11', '2026-01-08 11:00', 'ftd', null, null)`, [t2]);
  await db.query("insert into public.rmo_days (team_id, user_id, date, n) values ($1, $2, '2026-01-07', 100), ($1, $2, '2026-01-08', 200)", [t2, X]);
  await db.query("insert into public.targets (team_id, ym, ftds) values ($1, '2026-01', 40) on conflict (team_id, ym) do update set ftds = excluded.ftds", [t2]);
  R = await rpc(B, "select public.piso_mesas('2026-01-07', '2026-01-08') j");
  const o = R.teams && R.teams.find((t) => t.id === t2);
  ok(!!o && o.ftd === 2 && o.late === 1 && R.people.some((p) => p.id === X && p.ftd === 2 && p.late === 1 && p.name === 'Xavier Ot') && R.days.filter((x) => x.t === t2).length === 2, `un agente ve mesa contra mesa: los FTDs y los lates de la otra mesa, quién vende y por día (${JSON.stringify(o)})`);
  ok(!JSON.stringify(R).includes('P1') && !/amount|client|tx/.test(JSON.stringify(R)), 'sin leads ni montos');
  ok(o.reg === 3 && o.dep === 2 && o.calls === 300 && o.call_days === 2 && o.target === 40, `y de los news del período (los que siguen siendo de la mesa, sin Trade24Seven) cuántos depositaron, las llamadas y el target (${JSON.stringify(o)})`);
  R = await rpc(B, "select public.piso_mesas('2026-01-07', '2026-01-08', true) j");
  ok(R.teams.find((t) => t.id === t2).ftd === 2 && !R.people, 'la versión corta trae solo los FTDs por mesa');
  R = await rpc(null, "select public.piso_mesas('2026-01-07', '2026-01-08') j");
  ok(!!R.error, 'sin sesión no');
  R = await rpc(B, "select public.piso_mesas('2025-01-01', '2026-01-08') j");
  ok(!!R.error && /BAD/.test(R.error), 'ni un período de más de tres meses');
  // el perfil de alguien de otra mesa (18/12/2026: "cada mención a un nombre es un perfil"): sus FTDs por día y su puesto, nada más
  R = await rpc(B, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [X]);
  ok(!R.error && R.name === 'Xavier Ot' && R.team_id === t2 && R.days.length === 2 && R.days[1].late === 1 && R.total === 2 && R.last === '2026-01-08' && R.mes === 2 && R.pos_mesa === 1 && R.de_mesa === 1 && R.pos_piso >= 1 && R.mesa_mes === 2,
    `un agente abre el perfil de alguien de otra mesa: sus FTDs por día, el total, el último y su puesto (${JSON.stringify(R)})`);
  ok(!/amount|client|tx|active|"P1"|"P2"/.test(JSON.stringify(R)), 'sin leads ni montos (ni si está de baja)');
  R = await rpc(B, "select public.piso_perfil($1, '2025-10-01', '2026-01-08') j", [X]);
  ok(!!R.error && /BAD/.test(R.error), 'no más de 45 días');
  R = await rpc(null, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [X]);
  ok(!!R.error, 'sin sesión no');
  R = await rpc(B, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", ['00000000-0000-0000-0000-00000000dead']);
  ok(R == null, 'alguien que no existe: nada');
  await db.query('update public.profiles set bot = true where id = $1', [X]);
  R = await rpc(B, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [X]);
  await db.query('update public.profiles set bot = false where id = $1', [X]);
  ok(R == null, `ni un bot (${JSON.stringify(R)})`);
  await db.query("delete from public.sales where client_id in ('P1', 'P2')");
  await db.query("delete from public.crm_clients where team_id = $1 and client_id in ('P1','P7','P8','P9','P10','P11')", [t2]);
  await db.query("delete from public.rmo_days where team_id = $1 and date in ('2026-01-07', '2026-01-08')", [t2]);
  await db.query("delete from public.targets where team_id = $1 and ym = '2026-01'", [t2]);
  // privados entre mesas (18/12/2026: "Necesito poder enviar mensage cross-mesa"): uno por pareja, con lo mismo que va en todo el piso
  const tA = (await db.query('select team_id from public.profiles where id = $1', [A])).rows[0].team_id;
  const XD = await rid(X, 'select public.chat_dm($1)::text j', [A]);
  r = await db.query('select kind, piso, team_id from public.chats where id = $1', [XD.error ? null : XD]);
  ok(!XD.error && r.rows.length === 1 && r.rows[0].kind === 'dm' && r.rows[0].piso === true && r.rows[0].team_id === t2, `alguien de otra mesa abre un privado con alguien de la mía (${JSON.stringify(XD)})`);
  ok((await rid(A, 'select public.chat_dm($1)::text j', [X])) === XD && (await db.query("select count(*)::int c from public.chats where kind = 'dm' and piso")).rows[0].c === 1, 'y desde la otra punta es el mismo: uno solo por pareja');
  r = await as(A, 'select id from public.chats where id = $1', [XD]); R = await as(A, 'select user_id from public.chat_members where chat_id = $1', [XD]);
  ok(r.rows.length === 1 && R.rows.length === 2, 'los dos lo ven, con quién es');
  m1 = await say(A, XD, 'hola Xavier'); m2 = await say(X, XD, 'hola, ¿todo bien?');
  r = await as(X, 'select body from public.messages where chat_id = $1 order by created_at', [XD]);
  ok(!m1.error && !m2.error && r.rows.length === 2 && r.rows[0].body === 'hola Xavier', `y se escriben y se leen (${m1.error || m2.error || r.rows.length})`);
  r = await as(B, 'select id from public.chats where id = $1', [XD]); R = await as(B, 'select id from public.messages where chat_id = $1', [XD]);
  ok(r.rows.length === 0 && R.rows.length === 0 && !!(await say(B, XD, 'me meto')).error && !!(await say(M, XD, 'yo también')).error, 'nadie más lo ve ni escribe ahí (ni el team leader)');
  r = await as(X, 'select id from public.chats'); R = await as(X, 'select id from public.messages where chat_id <> $1 and chat_id <> $2', [XD, FL]);
  ok(r.rows.length === 3 && R.rows.length === 0, `y el de la otra mesa sigue sin ver nada más de la mía (${r.rows.length} chats)`);
  r = await as(X, "insert into public.message_reactions (message_id, chat_id, emoji) values ($1, $2, '🧉') returning emoji", [m1.rows[0].id, XD]);
  ok(!r.error && r.rows.length === 1 && !(await say(A, XD, '[gif:200x150:https://media.tenor.com/abc/mate.gif]')).error, 'van reacciones y GIFs');
  r = await as(M, 'insert into public.messages (chat_id, body, aviso) values ($1, $2, true)', [XD, 'aviso']);
  R = await rpc(A, 'select public.poll_create($1, $2, $3::text[]) j', [XD, '¿mate?', ['sí', 'no']]);
  ok(!!r.error && !!R.error && /PISO/.test(R.error) && !!(await say(A, XD, '/horario')).error, `sin avisos, encuestas ni comandos (${R.error})`);
  r = await as(A, 'insert into public.chat_files (chat_id, mime, w, h, data) values ($1, $2, 1, 1, $3)', [XD, 'image/png', B64]);
  R = await as(A, "select public.audio_put($1, 'audio/webm', 4, false, $2)::text id", [XD, AUD]);
  ok(!!r.error && /PISO/.test(r.error) && !!R.error && /PISO/.test(R.error), `ni fotos ni audios (${r.error} · ${R.error})`);
  await as(X, 'insert into public.chat_reads (chat_id, read_at) values ($1, now()) on conflict (user_id, chat_id) do update set read_at = excluded.read_at', [XD]);
  r = await as(A, 'select * from public.chat_reads_of($1)', [XD]);
  ok(!r.error && r.rows.some((x) => x.user_id === X), 'en un privado sí se ve si lo leyó');
  R = await rpc(A, 'select public.chat_clear($1) j', [XD]);
  ok(!R.error && R.ok === true, `y cada uno lo puede borrar para sí (${JSON.stringify(R)})`);
  R = await rid(A, 'select public.chat_dm($1)::text j', [B]);
  r = await db.query('select piso, team_id from public.chats where id = $1', [R]);
  ok(r.rows[0].piso === false && r.rows[0].team_id === tA, 'el privado con alguien de mi mesa sigue siendo el de siempre');
  { // ni con bots, directores, gente dada de baja, ni uno mismo
    await db.query('update public.profiles set bot = true where id = $1', [X]);
    const e1 = await rid(B, 'select public.chat_dm($1)::text j', [X]);
    await db.query("update public.profiles set bot = false, role = 'director' where id = $1", [X]);
    const e2 = await rid(B, 'select public.chat_dm($1)::text j', [X]), e3 = await rid(X, 'select public.chat_dm($1)::text j', [B]);
    await db.query("update public.profiles set role = 'agent', active = false where id = $1", [X]);
    const e4 = await rid(B, 'select public.chat_dm($1)::text j', [X]);
    await db.query('update public.profiles set active = true where id = $1', [X]);
    const e5 = await rid(B, 'select public.chat_dm($1)::text j', [B]), e6 = await rid(null, 'select public.chat_dm($1)::text j', [X]);
    ok([e1, e2, e3, e4, e5, e6].every((e) => !!e.error) && (await db.query("select count(*)::int c from public.chats where kind = 'dm' and piso")).rows[0].c === 1, `no se abre con un bot, con un director (ni él con nadie), con alguien dado de baja, con uno mismo ni sin sesión (${[e1, e2, e3, e4, e5, e6].map((e) => (e.error ? 1 : 0)).join('')})`);
  }
  { // Vitalis no escribe en un privado entre mesas, ni por pedido del team leader que lo abrió
    const MD = await rid(M, 'select public.chat_dm($1)::text j', [X]);
    const n0 = (await db.query('select count(*)::int c from public.messages')).rows[0].c;
    r = await as(M, 'select public.vitalis_say($1, $2)::text j', ['hola desde Vitalis', MD]);
    ok(!!r.error && /PISO/.test(r.error) && (await db.query('select count(*)::int c from public.messages')).rows[0].c === n0, `Vitalis no escribe en un privado entre mesas (${r.error})`);
    await db.query('delete from public.chats where id = $1', [MD]);
  }
  { // quien entra a varias mesas con la misma cuenta (el dueño): su privado entre mesas es el mismo esté en la mesa que esté
    await db.query('update public.profiles set global = true where id = $1', [A]);
    await db.query('update public.profiles set team_id = $1 where id = $2', [t2, A]);
    const g1 = await rid(A, 'select public.chat_dm($1)::text j', [X]);
    r = await db.query('select piso, team_id from public.chats where id = $1', [XD]);
    const lee = await as(A, 'select id from public.messages where chat_id = $1', [XD]);
    await db.query('update public.profiles set team_id = $1 where id = $2', [tA, A]);
    const lee2 = await as(A, 'select id from public.messages where chat_id = $1', [XD]);
    await db.query('update public.profiles set global = false where id = $1', [A]);
    ok(g1 === XD && r.rows[0].piso === true && r.rows[0].team_id === t2 && lee.rows.length === lee2.rows.length && (await rid(A, 'select public.chat_dm($1)::text j', [X])) === XD, `el privado entre mesas de quien entra a varias mesas no se convierte: lo sigue viendo al volver a la suya (${g1 === XD} ${JSON.stringify(r.rows[0])})`);
  }
  { // el freno: 20 privados entre mesas nuevos por hora
    const ids = (await db.query("select public._new_seat($1, 'Tope ' || g, 'agent') id from generate_series(1, 21) g", [t2])).rows.map((x) => x.id);
    let e = null, n = 0;
    for (const u of ids) { const q = await rid(B, 'select public.chat_dm($1)::text j', [u]); if (q.error) { e = q.error; break; } n++; }
    ok(n === 20 && /SLOW/.test(e || ''), `no se abren más de 20 privados entre mesas nuevos por hora (${n} · ${e})`);
    await db.query("delete from public.chats where piso and created_by = $1", [B]);
    await db.query('update public.profiles set active = false where id = any($1::uuid[])', [ids]);
  }
  { // alguien que cambia de mesa: el privado entre mesas pasa a ser el de la mesa (y al revés se abre uno nuevo)
    const Y = (await db.query("select public._new_seat($1, 'Yara Ot', 'agent') id", [t2])).rows[0].id;
    const YD = await rid(A, 'select public.chat_dm($1)::text j', [Y]);
    await say(A, YD, 'hola Yara');
    await db.query('update public.profiles set team_id = $1 where id = $2', [tA, Y]);
    const YD2 = await rid(Y, 'select public.chat_dm($1)::text j', [A]);
    r = await db.query('select piso, team_id from public.chats where id = $1', [YD2]);
    R = await as(Y, 'select body from public.messages where chat_id = $1', [YD2]);
    ok(YD2 === YD && r.rows[0].piso === false && r.rows[0].team_id === tA && R.rows.length === 1, `si pasa a mi mesa, el privado que teníamos sigue y ya es el de la mesa (${JSON.stringify(r.rows[0])})`);
    await db.query('update public.profiles set team_id = $1 where id = $2', [t2, Y]);
    const YD3 = await rid(A, 'select public.chat_dm($1)::text j', [Y]);
    r = await db.query('select piso from public.chats where id = $1', [YD3.error ? null : YD3]);
    R = await as(Y, 'select body from public.messages where chat_id = $1', [YD]);
    ok(!YD3.error && YD3 !== YD && r.rows[0].piso === true && R.rows.length === 0, `y si se va a otra mesa, se abre uno nuevo entre mesas: el de la mesa queda en la mesa (${JSON.stringify(YD3)})`);
    await db.query('delete from public.chats where id = any($1::uuid[])', [[YD, YD3]]);
    await db.query('update public.profiles set active = false where id = $1', [Y]);
  }
  // una mesa dada de baja sale del piso
  await db.query('update public.teams set active = false where id = $1', [t2]);
  r = await as(X, 'select id from public.messages where chat_id = $1', [FL]);
  m2 = await say(X, FL, 'sigo acá');
  ok(r.rows.length === 0 && !!m2.error, 'una mesa dada de baja ya no lee ni escribe en todo el piso');
  r = await as(X, 'select id from public.messages where chat_id = $1', [XD]);
  ok(r.rows.length === 0 && !!(await say(X, XD, 'sigo acá')).error && !!(await rid(A, 'select public.chat_dm($1)::text j', [X])).error && !!(await rid(X, 'select public.chat_dm($1)::text j', [B])).error, 'ni lee ni escribe sus privados entre mesas, ni se le abren nuevos');
  await db.query('delete from public.chats where id = $1', [XD]);
  R = await rpc(A, 'select public.piso_people() j');
  ok(R.teams.length === 1 && !R.people.some((p) => p.id === X), 'ni figura');
  R = await rpc(X, 'select public.piso_people() j');
  const R2 = await rpc(X, "select public.piso_mesas('2026-01-07', '2026-01-08') j");
  ok((R == null || !!R.error) && !!R2.error && /FORBIDDEN/.test(R2.error), 'ni ve los números del piso');
  R = await rpc(A, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [X]);
  const R3 = await rpc(X, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [A]);
  ok(R == null && !!R3.error && /FORBIDDEN/.test(R3.error), 'ni se le abre el perfil, ni abre el de nadie');
  await db.query('update public.teams set active = true where id = $1', [t2]);
  await db.query('delete from public.messages where chat_id = $1', [FL]);
}
// sin inundar
for (let i = 0; i < 15; i++) await say(M, TC, 'spam ' + i);
r = await say(M, TC, 'uno más');
ok(!!r.error && /SLOW/.test(r.error), 'más de 15 mensajes en 30 s: frena');

// ---------- snippets globales ----------
r = await as(B, "insert into public.snippets (shortcut, body, global) values ('glob', 'x', true)");
ok(!!r.error, 'un agente no crea snippets globales');
r = await as(M, "insert into public.snippets (shortcut, body, global) values ('glob', 'x', true)");
ok(!!r.error, 'el team leader tampoco');
r = await as(A, "insert into public.snippets (shortcut, body, global) values ('bienvenida', 'Hola {yo}', true) returning id");
ok(!r.error, 'el admin crea un snippet global');
const GS = r.rows[0].id;
r = await as(C, 'select shortcut from public.snippets where id = $1', [GS]);
ok(r.rows.length === 1, 'todos lo ven (sin marcarlo como compartido)');
r = await as(M, "update public.snippets set body = 'cambiado' where id = $1 returning id", [GS]);
ok(!r.error && r.rows.length === 0, 'el team leader no edita un global');
r = await as(M, 'delete from public.snippets where id = $1 returning id', [GS]);
ok(!r.error && r.rows.length === 0, 'ni lo borra');
r = await as(B, "insert into public.snippets (shortcut, body) values ('mio', 'x') returning id");
r = await as(B, 'update public.snippets set global = true where id = $1', [r.rows[0].id]);
ok(!!r.error, 'un agente no convierte su snippet en global');
r = await as(A, "update public.snippets set body = 'Hola, soy {yo}' where id = $1 returning id", [GS]);
ok(!r.error && r.rows.length === 1, 'el admin lo edita');
r = await as(X, 'select id from public.snippets where id = $1', [GS]);
ok(r.rows.length === 1, 'alguien de otra mesa también lo ve (los globales son de la empresa)');

// ---------- tareas ----------
const task = (uid, args) => rid(uid, 'select public.task_create($1, $2::text[], $3::text[], $4::date, $5::date, $6, $7, $8::date, $9::uuid[], coalesce($10::text[], \'{}\'))::text j', args.length > 9 ? args : [...args, null]);
R = await task(B, ['Repasar', [], [], null, null, null, null, null, null]);
ok(!!R.error, 'un agente no manda tareas');
R = await task(M, ['  Repasar  ', ['Camp A', ' camp a ', '', 'Camp B'], ['Aff 1'], '2026-11-01', '2026-11-15', 'No answer', 'Ojo con los de Perú', '2026-11-20', null]);
ok(typeof R === 'string', 'el team leader manda una tarea a toda la mesa');
const T1 = R;
r = (await db.query('select what, campaigns, affiliates, status from public.tasks where id = $1', [T1])).rows[0];
ok(r.what === 'Repasar' && JSON.stringify(r.campaigns) === '["Camp A","Camp B"]' && r.status === 'No answer', 'limpia el texto y las listas (sin repetidos ni vacíos)');
const nPeople = (await db.query("select count(*)::int c from public.profiles where team_id = (select team_id from public.profiles where id = $1) and active and login is not null and id <> $1", [M])).rows[0].c;
ok((await db.query('select count(*)::int c from public.task_people where task_id = $1', [T1])).rows[0].c === nPeople, 'le llega a toda la mesa menos a quien la manda');
r = await as(B, 'select id from public.tasks where id = $1', [T1]);
ok(r.rows.length === 1, 'B la ve');
R = await task(M, ['Llamar', [], [], null, null, null, null, null, [B]]);
const T2 = R;
const Dh = P['Dahiana Le'].id;
r = await as(Dh, 'select id from public.tasks where id = $1', [T2]);
ok(r.rows.length === 0, 'una tarea solo para B: otra agente no la ve');
r = await as(C, 'select id from public.tasks where id = $1', [T2]);
ok(r.rows.length === 1, 'otro team leader sí');
r = await as(A, 'select id from public.tasks where id = $1', [T2]);
ok(r.rows.length === 1, 'el admin ve todas');
R = await rpc(B, 'select public.task_done($1) j', [T2]);
ok(R.ok && (await db.query('select done_at from public.task_people where task_id = $1 and user_id = $2', [T2, B])).rows[0].done_at, 'B la marca como hecha');
R = await rpc(Dh, 'select public.task_done($1) j', [T2]);
ok(!!R.error, 'nadie marca una tarea que no es suya');
R = await rpc(B, 'select public.task_done($1, false) j', [T2]);
ok(R.ok && !(await db.query('select done_at from public.task_people where task_id = $1 and user_id = $2', [T2, B])).rows[0].done_at, 'y la puede desmarcar');
r = await as(B, 'update public.task_people set done_at = now() where task_id = $1', [T1]);
ok(!!r.error, 'no se marca a mano (solo con la función)');
r = await as(B, "update public.tasks set what = 'nada' where id = $1", [T1]);
ok(!!r.error, 'un agente no edita la tarea');
r = await as(B, 'delete from public.tasks where id = $1 returning id', [T1]);
ok(!r.error && r.rows.length === 0, 'ni la borra');
R = await task(M, ['Repasar', [], [], null, null, null, null, null, [B], ['Chile', ' chile ', '', 'Perú']]);
ok(typeof R === 'string' && JSON.stringify((await db.query('select countries from public.tasks where id = $1', [R])).rows[0].countries) === '["Chile","Perú"]', 'una tarea para un país (limpia los repetidos)');
R = await task(M, ['Repasar', [], [], null, null, null, null, null, [B], Array.from({ length: 13 }, (_, i) => 'País ' + i)]);
ok(!!R.error, 'hasta 12 países');
R = await task(M, ['Repasar', [], [], '2026-11-15', '2026-11-01', null, null, null, null]);
ok(!!R.error, 'fechas al revés: avisa');
R = await task(M, ['Repasar', [], [], null, null, null, null, null, [X]]);
ok(!!R.error, 'no se manda a alguien de otra mesa');
r = await as(X, 'select id from public.tasks');
ok(r.rows.length === 0, 'alguien de otra mesa no ve las tareas');
r = await as(M, 'delete from public.tasks where id = $1 returning id', [T2]);
ok(!r.error && r.rows.length === 1 && (await db.query('select count(*)::int c from public.task_people where task_id = $1', [T2])).rows[0].c === 0, 'quien la mandó la borra (y se va de todos)');

// ---------- el team leader ve todo de la mesa menos el sueldo ----------
await as(B, "insert into public.agenda (client_id, kw, due) values ('70001', 'kyc', '2026-11-18T10:00')");
await as(B, "insert into public.shifts (date, data) values ('2026-11-18', '{\"in\": 1, \"breaks\": []}')");
await as(B, "insert into public.adjustments (ym, n) values ('2026-11', 2)");
await as(B, `insert into public.settings (cfg) values ('{"base": 40000, "hijos": 2, "faltas": [{"d": "2026-11-10", "j": false}], "laborables": [1,2,3,4,5]}') on conflict (user_id) do update set cfg = excluded.cfg`);
r = await as(M, 'select client_id from public.agenda where user_id = $1', [B]);
ok(r.rows.length === 1, 'el team leader ve la agenda de un agente');
r = await as(M, 'select date from public.shifts where user_id = $1', [B]);
ok(r.rows.length === 1, 'y sus turnos');
r = await as(M, 'select n from public.adjustments where user_id = $1', [B]);
ok(r.rows.length === 1 && r.rows[0].n === 2, 'y sus "sin detalle"');
r = await as(M, 'select cfg from public.settings where user_id = $1', [B]);
ok(r.rows.length === 0, 'pero no sus datos de sueldo');
R = await as(M, 'select user_id, faltas, laborables from public.team_days() where user_id = $1', [B]);
ok(R.rows.length === 1 && R.rows[0].faltas.length === 1 && !('base' in R.rows[0]), 've sus faltas y días laborables (sin el sueldo)');
r = await as(B, 'select * from public.team_days()');
ok(r.rows.length === 0, 'un agente no ve los días de los demás');
r = await as(Dh, 'select client_id from public.agenda where user_id = $1', [B]);
ok(r.rows.length === 0, 'un agente no ve la agenda de otro');
r = await as(Dh, 'select date from public.shifts where user_id = $1', [B]);
ok(r.rows.length === 0, 'ni sus turnos');
r = await as(M, "update public.agenda set kw = 'tocado' where user_id = $1 returning id", [B]);
ok(!r.error && r.rows.length === 0, 'el team leader no le cambia la agenda (solo mira)');
r = await as(M, 'delete from public.shifts where user_id = $1 returning date', [B]);
ok(!r.error && r.rows.length === 0, 'ni le borra turnos');
r = await as(X, 'select client_id from public.agenda');
ok(r.rows.length === 0, 'alguien de otra mesa no ve agendas');
// target del mes
r = await as(B, "insert into public.targets (ym, ftds) values ('2026-11', 400)");
ok(!!r.error, 'un agente no fija el target');
r = await as(M, "insert into public.targets (ym, ftds) values ('2026-11', 400) on conflict (team_id, ym) do update set ftds = excluded.ftds returning ftds");
ok(!r.error && r.rows[0].ftds === 400, 'el team leader fija el target del mes');
r = await as(M, "insert into public.targets (ym, ftds) values ('2026-11', 450) on conflict (team_id, ym) do update set ftds = excluded.ftds returning ftds");
ok(!r.error && r.rows[0].ftds === 450, 'y lo cambia');
r = await as(B, "select ftds from public.targets where ym = '2026-11'");
ok(r.rows.length === 1 && r.rows[0].ftds === 450, 'todos lo ven');
r = await as(X, 'select * from public.targets');
ok(r.rows.length === 0, 'otra mesa no');
r = await as(M, "insert into public.targets (ym, ftds) values ('nov', 10)");
ok(!!r.error, 'el mes va como AAAA-MM');

// ---------- clientes del CRM: solo news (New y Talking) y FTDs ----------
{
  const rows = [
    { id: '900001', brand: 'Novara Markets', name: 'Ana Uno', country: 'Peru', status: 'New', reg: '2026-11-19 10:02', agent: 'Arlette Ga', camp: 'Google ES', aff: '88843' },
    { id: '900002', brand: 'Novara Markets', name: 'Beto Dos', status: 'Talking', reg: '19/11/2026' },
    { id: '900003', status: 'Do Not Call' },
    { id: '900004', status: 'call again' },
    { id: '900005', status: 'Raro raro' },
    { id: '900007', status: 'FTD' },
    { id: '900008', ftd: '2026-11-19 10:15' },
    { id: ' ', status: 'New' },
  ];
  R = await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify(rows)]);
  ok(R && R.ok && R.new === 4 && R.changed === 0 && R.fresh.length === 2 && R.fresh[0] === '900001', `crm_seen guarda los New, los Talking y los FTD; cualquier otro status no entra (${JSON.stringify(R)})`);
  r = await as(B, 'select client_id, brand, status, status_group g, reg, crm_agent, camp, ftd_at, (first_seen_by = $1) mio from public.crm_clients order by client_id', [B]);
  const G = Object.fromEntries(r.rows.map((x) => [x.client_id, x]));
  ok(r.rows.length === 4 && G['900001'].g === 'new' && G['900002'].g === 'new' && G['900007'].g === 'ftd' && G['900008'].g === 'ftd' && G['900008'].status === 'FTD' && G['900008'].ftd_at === '2026-11-19 10:15', 'New y Talking son new; FTD (por status o por la hora del depósito) es ftd');
  ok(G['900001'].reg === '2026-11-19 10:02' && G['900002'].reg === null && G['900003'] == null && G['900001'].crm_agent === 'Arlette Ga' && G['900001'].camp === 'Google ES' && G['900001'].mio, 'guarda registro, agente, campaña y quién lo vio; un registro con otro formato queda vacío; un Do Not Call no entra');
  r = await as(B, 'select count(*)::int c from public.crm_status_log');
  ok(r.rows[0].c === 4, 'el historial arranca con el primer status de cada uno');
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify(rows)]);
  ok(R.new === 0 && R.changed === 0, 'ver lo mismo otra vez no cambia nada');
  // otro status para un new: dejó de ser new (no se guarda cuál)
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900001', brand: 'Novara Markets', status: 'No Answer', agent: 'Arlette Ga' }])]);
  r = await as(Dh, "select status, status_group g, left_new_at is not null salio, camp, (last_seen_by = $1) d, (select count(*)::int from public.crm_status_log where client_id = '900001') l from public.crm_clients where client_id = '900001'", [Dh]);
  ok(R.changed === 1 && r.rows[0].status === 'New' && r.rows[0].g === 'new' && r.rows[0].salio && r.rows[0].camp === 'Google ES' && r.rows[0].d && r.rows[0].l === 1, `un new visto con otro status deja de ser new (left_new_at) sin guardar el status ni anotarlo (${JSON.stringify(r.rows[0])})`);
  // "los new solo son new una vez": el que dejó New no vuelve, aunque el CRM lo ponga otra vez en New o en Talking
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900001', brand: 'Novara Markets', status: 'New', agent: 'Otro Rep', note: 'volvió' }])]);
  r = await as(Dh, "select status, left_new_at is not null salio, crm_agent, note, (select count(*)::int from public.crm_status_log where client_id = '900001') l from public.crm_clients where client_id = '900001'");
  ok(R.bad === 0 && R.changed === 0 && r.rows[0].salio && r.rows[0].crm_agent === 'Otro Rep' && r.rows[0].note === 'volvió' && r.rows[0].l === 1, `vuelto a New: sigue fuera de los new (la fila sí se toma: agente, nota) (${JSON.stringify(r.rows[0])})`);
  // un new de un agente de otra mesa no entra; uno de la mesa rotado a otra mesa deja de ser new (27/11/2026)
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900031', brand: 'Novara Markets', status: 'New', agent: 'Lorena Lo', desk: 'Latam MVD Conversion' }, { id: '900032', brand: 'Novara Markets', status: 'Talking', agent: 'Arlette Ga' }])]);
  r = await as(Dh, "select client_id from public.crm_clients where client_id in ('900031', '900032') order by 1");
  ok(R.new === 1 && R.ajenos === 1 && r.rows.length === 1 && r.rows[0].client_id === '900032', `el new de un agente ajeno a la mesa no se guarda (${JSON.stringify(R)})`);
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900032', brand: 'Novara Markets', status: 'Talking', agent: 'Lorena Lo' }])]);
  r = await as(Dh, "select left_new_at is not null salio, crm_agent, (select count(*)::int from public.crm_agent_log where client_id = '900032') rot from public.crm_clients where client_id = '900032'");
  ok(R.changed === 1 && r.rows[0].salio && r.rows[0].crm_agent === 'Lorena Lo' && r.rows[0].rot === 1, `rotado a otra mesa: deja de ser new y queda la rotación (${JSON.stringify(r.rows[0])})`);
  // la lista completa de la estación de news: lo que no está dejó de ser new (solo team leader/admin; los de menos de 2 min se perdonan)
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900033', brand: 'Novara Markets', status: 'New', agent: 'Arlette Ga' }, { id: '900034', brand: 'Novara Markets', status: 'New', agent: 'Dahiana Le' }])]);
  await db.query("update public.crm_clients set first_seen = now() - interval '5 minutes' where client_id = '900033'");
  R = await rpc(M, 'select public.crm_full($1::jsonb) j', [JSON.stringify([{ id: '900032', brand: 'Novara Markets' }])]);
  r = await as(B, "select client_id, left_new_at is not null salio from public.crm_clients where client_id in ('900033', '900034') order by 1");
  ok(R.ok && R.gone === 1 && r.rows[0].salio && !r.rows[1].salio, `la lista completa: el que no está dejó de ser new; el recién visto se perdona (${JSON.stringify(R)})`);
  R = await rpc(Dh, 'select public.crm_full($1::jsonb) j', [JSON.stringify([{ id: '900032' }])]);
  ok(R && /team leader/.test(String(R.error || '')), 'un agente no manda la lista completa');
  // la columna "Status" de registro o de una transacción (Full Registration, Success…) no es su status
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900002', brand: 'Novara Markets', status: 'Full Registration', camp: 'Google ES' }, { id: '900050', brand: 'Novara Markets', status: 'Success' }])]);
  r = await as(Dh, "select (select status from public.crm_clients where client_id = '900002') s, (select count(*)::int from public.crm_clients where client_id = '900050') n, (select camp from public.crm_clients where client_id = '900002') c");
  ok(R.changed === 0 && R.new === 0 && r.rows[0].s === 'Talking' && r.rows[0].n === 0 && r.rows[0].c === 'Google ES', `"Full Registration" o "Success" no son su status: no cambia, y uno nuevo así no entra (${JSON.stringify(R)})`);
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900002', brand: 'Novara Markets', status: 'Hablando' }])]);
  ok(R.changed === 0, 'el CRM en español ("Hablando") es el mismo status que en inglés');
  // desaparecer de la lista de news: dejó de ser new (New o Talking)
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900009', brand: 'Novara Markets', status: 'Talking' }, { id: '900010', brand: 'Novara Markets', status: 'New' }])]);
  R = await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900009', brand: 'Novara Markets', gone: 1 }, { id: '900010', brand: 'Novara Markets', gone: 1 }, { id: '900007', brand: 'Novara Markets', gone: 1 }])]);
  r = await as(B, "select client_id, status, left_new_at is not null salio from public.crm_clients where client_id in ('900009','900010','900007') order by client_id");
  ok(R.changed === 2 && !r.rows[0].salio && r.rows[1].salio && r.rows[2].salio && r.rows[1].status === 'Talking', 'un New o un Talking que desapareció de la lista de news queda como que salió (un FTD no se toca)');
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900009', brand: 'Novara Markets', status: 'Talking' }])]);
  r = await as(B, "select left_new_at is not null salio from public.crm_clients where client_id = '900009'");
  ok(R.changed === 0 && r.rows[0].salio, 'y si vuelve a aparecer como Talking, sigue fuera (new una sola vez)');
  R = await rpc(Dh, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '900010', brand: 'Novara Markets', status: 'FTD', ftd: '2026-11-20 09:00' }])]);
  r = await as(B, "select status, status_group g, ftd_at from public.crm_clients where client_id = '900010'");
  ok(R.changed === 1 && r.rows[0].g === 'ftd' && r.rows[0].ftd_at === '2026-11-20 09:00', 'un new que depositó pasa a FTD');
  r = await as(B, "insert into public.crm_clients (brand, client_id) values ('Novara Markets', '1')");
  ok(!!r.error, 'nadie escribe directo en crm_clients');
  r = await as(B, "update public.crm_clients set status = 'x' returning 1");
  ok(!!r.error || r.rows.length === 0, 'ni lo cambia a mano');
  r = await as(B, 'delete from public.crm_status_log returning 1');
  ok(!!r.error || r.rows.length === 0, 'ni borra el historial');
  r = await as(X, 'select * from public.crm_clients');
  ok(!r.error && r.rows.length === 0, 'otra mesa no ve los clientes');
  R = await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify(Array.from({ length: 501 }, (_, i) => ({ id: 'z' + i, status: 'New' })))]);
  ok(!!R.error, 'de a 500 filas como máximo');
  R = await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '70936', status: 'New', call: '2026-11-19 09:45', note: 'NA 3.1' }, { id: '70759', status: 'New', call: '19/11/2026 09:46' }, { id: '70604', status: 'Talking', note: 'x'.repeat(300) }])]);
  r = await as(B, "select client_id, last_call, note from public.crm_clients where client_id in ('70936','70759','70604') order by client_id");
  const N = Object.fromEntries(r.rows.map((x) => [x.client_id, x]));
  ok(N['70936'].last_call === '2026-11-19 09:45' && N['70936'].note === 'NA 3.1' && N['70759'].last_call === null && N['70604'].note.length === 200, 'guarda el último contacto y la última nota (otro formato de fecha queda vacío; la nota, hasta 200)');
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '70936', status: 'New', call: '2026-11-19 11:02' }])]);
  r = await as(B, "select last_call, note from public.crm_clients where client_id = '70936'");
  ok(r.rows[0].last_call === '2026-11-19 11:02' && r.rows[0].note === 'NA 3.1', 'un contacto nuevo actualiza la hora y no borra la nota');
  // FTD, desk y rotaciones
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: 'R1', status: 'New', agent: 'Dahiana Le', desk: 'Team Matías' }])]);
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: 'R1', status: 'New', agent: 'Joaquín Or' }])]);
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: 'R1', agent: 'joaquín or', ftd: '2026-11-19 10:15' }])]);
  r = await as(B, "select crm_agent, ftd_at, desk, status_group g from public.crm_clients where client_id = 'R1'");
  ok(r.rows[0].crm_agent === 'joaquín or' && r.rows[0].ftd_at === '2026-11-19 10:15' && r.rows[0].desk === 'Team Matías' && r.rows[0].g === 'ftd', 'guarda el agente actual, la hora del FTD (y pasa a ftd) y el desk');
  r = await as(B, "select old_agent, new_agent, status from public.crm_agent_log where client_id = 'R1'");
  ok(r.rows.length === 1 && r.rows[0].old_agent === 'Dahiana Le' && r.rows[0].new_agent === 'Joaquín Or' && r.rows[0].status === 'New', 'una rotación queda anotada una vez (mayúsculas no cuentan)');
  // la conversión del new es del primero que lo llamó: si lo rotan antes de llamarlo, del que lo llama
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: 'F1', status: 'New', agent: 'Dahiana Le' }, { id: 'F2', status: 'New', agent: 'Dahiana Le' }])]);
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: 'F1', status: 'New', agent: 'Joaquín Or' }, { id: 'F2', status: 'Talking', agent: 'Dahiana Le' }])]);
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: 'F1', status: 'No Answer', agent: 'Joaquín Or' }, { id: 'F2', status: 'No Answer', agent: 'Joaquín Or' }])]);
  r = await as(B, "select client_id, first_agent, first_call_at is not null t, left_new_at is not null salio from public.crm_clients where client_id in ('F1','F2') order by client_id");
  ok(r.rows[0].first_agent === 'Joaquín Or' && r.rows[1].first_agent === 'Dahiana Le' && r.rows[0].t && r.rows[1].t && r.rows[0].salio && r.rows[1].salio, `primer agente: rotado antes de llamarlo → el que llamó; llamado y después rotado → el primero (${JSON.stringify(r.rows)})`);
  r = await as(B, "insert into public.crm_agent_log (team_id, brand, client_id) values (public.my_team(), 'x', 'y')");
  ok(!!r.error, 'nadie escribe las rotaciones a mano');
  // "sigue en la lista" (last_seen) y "cambió" (changed_at): crm_cambios_20261218
  {
    const seen = (rows) => rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify(rows)]);
    const row = async () => (await db.query("select changed_at, last_seen, status, ros_at, left_new_at from public.crm_clients where client_id = 'CH1'")).rows[0];
    const back = async (set) => { await db.exec('alter table public.crm_clients disable trigger crm_clients_zchg'); await db.exec(`update public.crm_clients set ${set} where client_id = 'CH1'`); await db.exec('alter table public.crm_clients enable trigger crm_clients_zchg'); };
    await seen([{ id: 'CH1', status: 'New', agent: 'Dahiana Le' }]);
    let c = await row();
    ok(!!c && !!c.changed_at, 'un lead nuevo entra con su hora de "cambió"');
    await back("changed_at = now() - interval '1 hour', last_seen = now() - interval '1 minute'");
    const c1 = await row();
    await seen([{ id: 'CH1', status: 'New', agent: 'Dahiana Le' }]);
    c = await row();
    ok(+c.changed_at === +c1.changed_at && +c.last_seen === +c1.last_seen, 'el mismo lead sin cambios, visto hace menos de 5 min: no se escribe nada');
    await back("last_seen = now() - interval '10 minutes'");
    await seen([{ id: 'CH1', status: 'New', agent: 'Dahiana Le' }]);
    c = await row();
    ok(+c.changed_at === +c1.changed_at && Date.now() - c.last_seen < 60e3, 'sin cambios pero visto hace más de 5 min: se renueva "sigue en la lista", no "cambió"');
    await seen([{ id: 'CH1', status: 'Talking', agent: 'Dahiana Le' }]);
    c = await row();
    ok(c.status === 'Talking' && +c.changed_at > +c1.changed_at, 'un cambio de status mueve "cambió"');
    await back("changed_at = now() - interval '1 hour'");
    const c2 = await row();
    await db.query("update public.crm_clients set ros_at = now(), ros_miss = 0 where client_id = 'CH1'");
    c = await row();
    ok(+c.changed_at === +c2.changed_at && !!c.ros_at, 'la cuenta interna de la lista de leads se guarda sin contar como cambio');
    await back("status = 'New', status_group = 'new', left_new_at = null, changed_at = now() - interval '1 hour'");
    await seen([{ id: 'CH1', brand: 'Novara Markets', gone: 1 }]);
    c = await row();
    ok(!!c.left_new_at && +c.changed_at > +c2.changed_at, 'dejar de ser new mueve "cambió" (antes no le llegaba a la mesa hasta la vuelta de 9 min)');
    await back("left_new_at = null, first_seen = now() - interval '1 hour', changed_at = now() - interval '1 hour'");
    await rpc(M, 'select public.crm_full($1::jsonb) j', [JSON.stringify([{ id: 'OTRO1', brand: 'Novara Markets' }])]);
    c = await row();
    ok(!!c.left_new_at && Date.now() - c.changed_at < 60e3, 'si la lista completa de la estación ya no lo tiene, también mueve "cambió"');
    await db.query("delete from public.crm_clients where client_id = 'CH1'");
    r = await db.query("select indexname from pg_indexes where indexname in ('crm_clients_chg','crm_clients_aff','crm_status_log_day') order by 1");
    ok(r.rows.map((x) => x.indexname).join() === 'crm_clients_aff,crm_clients_chg,crm_status_log_day', 'índices de "cambió", del afiliador y de los status del día');
  }
  // registro de accesos
  r = await as(B, "insert into public.sales (date, client_id, amount, tx) values ('2026-11-19', '900009', 100, 'TXAUD1') returning id");
  const sid = r.rows[0].id;
  await as(M, 'update public.sales set amount = 120 where id = $1', [sid]);
  r = await as(M, "select action, detail->>'client_id' c, detail->'campos' campos from public.audit_log where action = 'venta ajena editada' and detail->>'client_id' = '900009'");
  ok(r.rows.length === 1 && JSON.stringify(r.rows[0].campos) === '["amount"]', 'editar una venta ajena queda registrado, con qué campo cambió');
  await as(B, 'update public.sales set amount = 130 where id = $1', [sid]);
  r = await as(M, "select count(*)::int c from public.audit_log where detail->>'client_id' = '900009'");
  ok(r.rows[0].c === 1, 'editar la propia no');
  r = await as(B, 'select * from public.audit_log');
  ok(!r.error && r.rows.length === 0, 'un agente no ve el registro de accesos');
  R = await rpc(B, "select public.audit_note('exportó ventas', '{\"filas\": 3}'::jsonb) j");
  ok(R.ok, 'exportar queda registrado');
  R = await rpc(B, "select public.audit_note('cualquier cosa') j");
  ok(!!R.error, 'solo acciones conocidas');
  r = await as(A, "select count(*)::int c from public.audit_log where action = 'exportó ventas'");
  ok(r.rows[0].c === 1, 'el admin lo ve');
  await as(B, 'delete from public.sales where id = $1', [sid]);
}

// ---------- banking ----------
{
  let q = await as(B, "insert into public.processors (name) values ('Proc agente') returning id");
  ok(!!q.error, 'un agente no carga procesadores');
  q = await as(C, "insert into public.processors (name, countries) values ('Kushki', '{Chile,Colombia}') returning id");
  ok(!q.error, 'el team leader carga un procesador');
  const pid = q.rows[0].id;
  q = await as(A, "insert into public.methods (processor_id, name, kind, country) values ($1, 'Efectivo raro', 'cheque', 'Chile') returning id", [pid]);
  ok(!!q.error, 'el tipo de pago es efectivo, transferencia o tarjeta');
  // Banking 3: el método es un renglón del procesador con su país; el mismo nombre en otro país convive
  q = await as(A, "insert into public.methods (processor_id, name, kind, country) values ($1, 'Transferencia', 'transferencia', 'Chile'), ($1, 'Tarjeta', 'tarjeta', 'Chile'), ($1, 'Tarjeta', 'tarjeta', 'Colombia') returning id, name, country", [pid]);
  ok(!q.error && q.rows.length === 3, 'el admin carga métodos adentro del procesador, uno por país');
  const M = Object.fromEntries(q.rows.map((x) => [x.name + ':' + x.country, x.id]));
  q = await as(A, "insert into public.methods (processor_id, name, kind, country) values ($1, 'tarjeta', 'tarjeta', 'Chile') returning id", [pid]);
  ok(!!q.error, 'pero no dos veces el mismo método en el mismo país');
  q = await as(A, "insert into public.methods (processor_id, name, kind, country) values ($1, 'Banco Popular', 'efectivo', 'Costa Rica'), ($1, 'Banco Popular', 'transferencia', 'Costa Rica') returning id", [pid]);
  ok(!q.error && q.rows.length === 2, 'el mismo nombre con otro tipo sí (Banco Popular efectivo y digital)');
  await as(A, 'delete from public.methods where id = any($1)', [q.rows.map((x) => x.id)]);
  q = await as(B, "insert into public.methods (processor_id, name, kind, country) values ($1, 'Nequi', 'transferencia', 'Colombia') returning id", [pid]);
  ok(!!q.error, 'un agente no carga métodos');
  q = await as(C, "insert into public.processors (name, parent_id) values ('Cash', $1) returning id", [pid]);
  ok(!q.error, 'un sub-procesador adentro de un procesador (parent_id)');
  const rid = q.rows[0].id;
  q = await as(A, "insert into public.methods (processor_id, name, kind, country) values ($1, 'OXXO', 'efectivo', 'México') returning id", [rid]);
  ok(!q.error, 'con sus propios métodos');
  const oxxo = q.rows[0].id;
  // el orden, arrastrando: pay_order
  q = await as(A, 'select public.pay_order($1, $2::uuid[], $3) j', ['method', [M['Tarjeta:Chile'], M['Transferencia:Chile']], pid]);
  ok(!q.error, 'el admin ordena los métodos de una caja');
  q = await as(B, 'select name from public.methods where processor_id = $1 and country = $2 order by sort', [pid, 'Chile']);
  ok(q.rows.map((x) => x.name).join(',') === 'Tarjeta,Transferencia', 'y quedan en ese orden');
  q = await as(A, 'select public.pay_order($1, $2::uuid[], $3) j', ['method', [oxxo], pid]);
  q = await as(B, 'select processor_id from public.methods where id = $1', [oxxo]);
  ok(q.rows[0].processor_id === pid, 'un método arrastrado a otra caja cambia de caja');
  await as(A, 'select public.pay_order($1, $2::uuid[], $3) j', ['method', [oxxo], rid]);
  q = await as(B, 'select public.pay_order($1, $2::uuid[]) j', ['proc', [pid]]);
  ok(!!q.error, 'un agente no ordena');
  q = await as(A, 'select public.pay_report_many($1, array[$2, $3]::uuid[], true, $4) j', [pid, M['Tarjeta:Chile'], M['Transferencia:Chile'], 'los dos caídos']);
  ok(!q.error && q.rows[0].j.ok, 'se reportan dos métodos a la vez');
  q = await as(B, "select (select count(*)::int from public.methods where processor_id = $1 and status = 'falla') f, (select cardinality(method_ids) from public.pay_incidents order by created_at desc limit 1) n", [pid]);
  ok(q.rows[0].f === 2 && q.rows[0].n === 2, 'los dos quedan en falla y hay un solo aviso con los dos');
  await as(A, 'select public.pay_report_many($1, array[$2, $3]::uuid[], false, null) j', [pid, M['Tarjeta:Chile'], M['Transferencia:Chile']]);
  await as(C, 'delete from public.processors where id = $1', [rid]);
  await db.query('delete from public.pay_incidents');
  q = await as(B, 'select public.pay_report($1, null, true, $2) j', [pid, 'caído']);
  ok(!!q.error, 'un agente no reporta fallas');
  q = await as(A, 'select public.pay_report($1, $2, true, $3) j', [pid, '00000000-0000-0000-0000-000000000001', 'no']);
  ok(!!q.error && /METODO/.test(q.error), 'no se reporta un método que el procesador no tiene');
  q = await as(A, 'select public.pay_report($1, $2, true, $3) j', [pid, M['Tarjeta:Chile'], 'rechaza todas']);
  ok(!q.error && q.rows[0].j.ok, 'el admin reporta que falla un método');
  q = await as(C, 'select public.pay_report($1, null, true, null) j', [pid]);
  q = await as(B, "select status, (select status from public.methods where id = $2) ms, (select status from public.methods where id = $3) ms2, (select count(*)::int from public.pay_incidents) n from public.processors p where id = $1", [pid, M['Tarjeta:Chile'], M['Tarjeta:Colombia']]);
  ok(q.rows[0].status === 'falla' && q.rows[0].ms === 'falla' && q.rows[0].ms2 === 'ok' && q.rows[0].n === 2, 'el agente ve el procesador y el método con falla (la Tarjeta de Colombia sigue bien), y las dos fallas en el historial');
  await as(A, 'select public.pay_report($1, null, false, null) j', [pid]);
  q = await as(B, 'select status, status_note from public.processors where id = $1', [pid]);
  ok(q.rows[0].status === 'ok' && q.rows[0].status_note === null, 'volvió a andar');
  // fallas por país
  const fst = async () => (await as(B, 'select status, fail_countries, status_note from public.processors where id = $1', [pid])).rows[0];
  await as(A, "select public.pay_report($1, null, true, 'caído en Chile', array['Chile']) j", [pid]);
  let f = await fst();
  ok(f.status === 'falla' && JSON.stringify(f.fail_countries) === '["Chile"]', 'una falla puede ser solo en un país');
  await as(A, "select public.pay_report($1, null, true, null, array['Perú']) j", [pid]);
  f = await fst();
  ok(JSON.stringify(f.fail_countries) === '["Chile","Perú"]', 'otra falla en otro país se suma');
  await as(A, "select public.pay_report($1, null, false, null, array['Chile']) j", [pid]);
  f = await fst();
  ok(f.status === 'falla' && JSON.stringify(f.fail_countries) === '["Perú"]' && f.status_note === 'caído en Chile', 'vuelve en un país y sigue fallando en el otro');
  q = await as(B, 'select countries from public.pay_incidents order by created_at desc limit 1');
  ok(JSON.stringify(q.rows[0].countries) === '["Chile"]', 'el historial guarda en qué país');
  await as(A, "select public.pay_report($1, null, false, null, array['Perú']) j", [pid]);
  f = await fst();
  ok(f.status === 'ok' && f.fail_countries.length === 0 && f.status_note === null, 'cuando vuelve en todos, anda');
  await as(A, 'select public.pay_report($1, null, true, null) j', [pid]);
  await as(A, "select public.pay_report($1, null, false, null, array['Chile']) j", [pid]);
  f = await fst();
  ok(f.status === 'falla' && f.fail_countries.length > 0 && !f.fail_countries.includes('Chile'), `si fallaba en todos y vuelve en uno, sigue fallando en los demás (${f.fail_countries})`);
  await as(A, 'select public.pay_report($1, null, false, null) j', [pid]);
  // métodos en varios países y "¿dónde falla?": en uno, en varios, en todos o en ninguno (el dueño, 2/12/2026)
  q = await as(A, "insert into public.methods (processor_id, name, kind, countries) values ($1, 'Nequi', 'transferencia', array['Colombia', 'Panamá', ' Colombia ']) returning id, countries", [pid]);
  ok(!q.error && JSON.stringify(q.rows[0].countries) === '["Colombia","Panamá"]', 'un método en varios países (limpia los repetidos)');
  const nq = q.rows[0].id;
  q = await as(A, "insert into public.methods (processor_id, name, kind, countries) values ($1, 'nequi', 'transferencia', array['Panamá', 'Perú']) returning id", [pid]);
  ok(!!q.error, 'no se pisa con otro igual en un país que ya tiene');
  q = await as(A, "insert into public.methods (processor_id, name, kind, countries) values ($1, 'Nequi', 'transferencia', array['Perú']) returning id", [pid]);
  ok(!q.error, 'en otro país sí');
  await as(A, 'delete from public.methods where id = $1', [q.rows[0].id]);
  q = await as(B, "select public.pay_fail_set($1, array[$2]::uuid[], array['Panamá']) j", [pid, nq]);
  ok(!!q.error, 'un agente no marca dónde falla');
  const fm = async () => (await as(B, 'select status, fail_countries, status_note from public.methods where id = $1', [nq])).rows[0];
  q = await as(A, "select public.pay_fail_set($1, array[$2]::uuid[], array['Panamá'], 'no anda en Panamá') j", [pid, nq]);
  let g = await fm();
  ok(!q.error && g.status === 'falla' && JSON.stringify(g.fail_countries) === '["Panamá"]' && g.status_note === 'no anda en Panamá', 'un método falla en uno de sus países');
  q = await as(B, 'select kind, countries, method_ids from public.pay_incidents order by created_at desc limit 1');
  ok(q.rows[0].kind === 'falla' && JSON.stringify(q.rows[0].countries) === '["Panamá"]' && q.rows[0].method_ids[0] === nq, 'el aviso dice en qué país');
  await as(A, "select public.pay_fail_set($1, array[$2]::uuid[], array['Colombia', 'Panamá']) j", [pid, nq]);
  g = await fm();
  ok(g.status === 'falla' && g.fail_countries.length === 0, 'en todos sus países');
  await as(A, "select public.pay_fail_set($1, array[$2]::uuid[], array['Colombia']) j", [pid, nq]);
  g = await fm();
  q = await as(B, 'select kind, countries from public.pay_incidents order by created_at desc limit 1');
  ok(g.status === 'falla' && JSON.stringify(g.fail_countries) === '["Colombia"]' && q.rows[0].kind === 'vuelve' && JSON.stringify(q.rows[0].countries) === '["Panamá"]', 'vuelve en Panamá y sigue fallando en Colombia (y avisa que volvió en Panamá)');
  await as(A, "select public.pay_fail_set($1, array[$2]::uuid[], array[]::text[]) j", [pid, nq]);
  g = await fm();
  ok(g.status === 'ok' && g.status_note === null, 'en ninguno: anda');
  await as(A, "select public.pay_fail_set($1, array[]::uuid[], array['Chile', 'Perú'], 'caído') j", [pid]);
  f = await fst();
  ok(f.status === 'falla' && JSON.stringify(f.fail_countries) === '["Chile","Perú"]', 'todo el procesador, en dos países');
  await as(A, "select public.pay_fail_set($1, array[]::uuid[], array[]::text[]) j", [pid]);
  f = await fst();
  ok(f.status === 'ok' && f.status_note === null, 'y en ninguno, anda');
  await as(A, "select public.pay_fail_set($1, array[$2]::uuid[], array['Panamá']) j", [pid, nq]);
  await as(A, "update public.methods set countries = array['Colombia'] where id = $1", [nq]);
  g = await fm();
  ok(g.status === 'ok', 'si le sacan al método el país donde fallaba, anda');
  await as(A, 'delete from public.methods where id = $1', [nq]);
  await db.query('delete from public.pay_incidents');
  q = await as(B, "insert into public.pay_incidents (team_id, processor_id, kind) values (public.my_team(), $1, 'falla')", [pid]);
  ok(!!q.error, 'nadie escribe el historial a mano');
  q = await as(C, `insert into public.banks (name, country, steps, use_pm, avoid_pm) values ('Falabella', 'Chile', '["Pagar con tarjeta"]', $1::jsonb, $2::jsonb) returning id`, [JSON.stringify([{ m: M['Tarjeta:Chile'] }]), JSON.stringify([{ m: M['Transferencia:Chile'] }])]);
  ok(!q.error, 'el team leader arma el flujo recomendado de un banco');
  q = await as(B, "update public.banks set notes = 'x' returning 1");
  ok(!!q.error || q.rows.length === 0, 'un agente no lo cambia');
  // el orden del efectivo de cada país (el dueño, 3/12/2026)
  q = await as(C, "insert into public.cash_orders (country, use_pm) values ('Chile', $1::jsonb) returning 1", [JSON.stringify([{ m: M['Tarjeta:Chile'] }])]);
  ok(!q.error, 'el team leader arma el orden del efectivo de un país');
  q = await as(B, "update public.cash_orders set use_pm = '[]' returning 1");
  ok(!!q.error || q.rows.length === 0, 'un agente no cambia el orden del efectivo');
  q = await as(B, 'select count(*)::int c from public.cash_orders');
  ok(!q.error && q.rows[0].c === 1, 'y todos lo leen');
  await db.query('delete from public.cash_orders');
  // carpetas en el orden de un banco o del efectivo, con nombre y logo (el dueño, 3/12/2026)
  q = await as(C, "insert into public.pay_folders (name) values ('Billeteras') returning id");
  ok(!q.error, 'el team leader arma una carpeta');
  const fo = q.rows[0].id;
  q = await as(B, "insert into public.pay_folders (name) values ('Otra') returning id");
  ok(!!q.error, 'un agente no arma carpetas');
  q = await as(B, 'select count(*)::int c from public.pay_folders');
  ok(!q.error && q.rows[0].c === 1, 'todos las leen');
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('folder', $1, 'image/webp', 'AAAA') returning id", [fo]);
  ok(!q.error, 'el team leader le pone el logo');
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('folder', $1, 'image/webp', 'BBBB') returning id", [fo]);
  ok(!!q.error, 'un logo por carpeta');
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('folder', gen_random_uuid(), 'image/webp', repeat('A', 130000)) returning id");
  ok(!!q.error, 'el logo es chico');
  q = await as(B, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('folder', gen_random_uuid(), 'image/webp', 'AAAA') returning id");
  ok(!!q.error, 'un agente no sube logos');
  q = await as(C, "update public.banks set use_pm = $1::jsonb where name = 'Falabella' returning 1", [JSON.stringify([{ f: fo, ms: [M['Tarjeta:Chile']] }, { m: M['Transferencia:Chile'] }])]);
  ok(!q.error && q.rows.length === 1, 'el orden de un banco lleva carpetas');
  q = await as(A, 'delete from public.pay_folders where id = $1 returning 1', [fo]);
  ok(!q.error && q.rows.length === 1, 'el admin borra una carpeta');
  q = await db.query("select count(*)::int c from public.pay_files where ref_kind = 'folder' and ref_id = $1", [fo]);
  ok(q.rows[0].c === 0, 'y se va su logo');
  // el logo de cada banco (el dueño, 4/12/2026): uno por banco, chico; lo suben admin y team leader; se va con el banco
  q = await as(C, "insert into public.banks (name, country) values ('Banco Logo', 'Chile') returning id");
  ok(!q.error, 'el team leader carga un banco');
  const blg = q.rows[0].id;
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('banklogo', $1, 'image/webp', 'AAAA') returning id", [blg]);
  ok(!q.error, 'el team leader le pone el logo al banco');
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('banklogo', $1, 'image/webp', 'BBBB') returning id", [blg]);
  ok(!!q.error, 'un logo por banco');
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('banklogo', gen_random_uuid(), 'image/webp', repeat('A', 130000)) returning id");
  ok(!!q.error, 'el logo del banco es chico');
  q = await as(B, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('banklogo', gen_random_uuid(), 'image/webp', 'AAAA') returning id");
  ok(!!q.error, 'un agente no sube el logo de un banco');
  q = await as(B, "select count(*)::int c from public.pay_files where ref_kind = 'banklogo'");
  ok(!q.error && q.rows[0].c === 1, 'todos ven el logo');
  q = await as(C, "update public.banks set name = 'Banco Logo 2' where id = $1 returning 1", [blg]);
  ok(!q.error && q.rows.length === 1, 'el team leader le cambia el nombre');
  q = await as(B, 'delete from public.banks where id = $1 returning 1', [blg]);
  ok(!!q.error || q.rows.length === 0, 'un agente no borra bancos');
  q = await as(C, 'delete from public.banks where id = $1 returning 1', [blg]);
  ok(!q.error && q.rows.length === 1, 'el team leader borra el banco');
  q = await db.query('select count(*)::int c from public.pay_files where ref_id = $1', [blg]);
  ok(q.rows[0].c === 0, 'y se va su logo');
  q = await as(A, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('bank', $1, 'image/webp', 'AAAA') returning 1", [pid]);
  ok(!q.error, 'fotos: el admin sube una');
  q = await as(B, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('bank', $1, 'image/webp', 'AAAA') returning 1", [pid]);
  ok(!!q.error, 'un agente no sube fotos');
  // íconos de los procesadores: solo el administrador (el dueño, 2/12/2026)
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('icon', $1, 'image/webp', 'AAAA') returning 1", [pid]);
  ok(!!q.error, 'el team leader no sube el ícono de un procesador');
  q = await as(C, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('processor', $1, 'image/webp', 'AAAA') returning 1", [pid]);
  ok(!q.error, 'pero sigue subiendo fotos del procesador');
  q = await as(A, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('icon', $1, 'image/webp', 'AAAA') returning id", [pid]);
  ok(!q.error, 'el administrador sí');
  const ic = q.rows[0].id;
  q = await as(A, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('icon', $1, 'image/webp', 'BBBB') returning id", [pid]);
  ok(!!q.error, 'un solo ícono por procesador');
  q = await as(A, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('icon', $1, 'image/webp', repeat('A', 130000)) returning id", [rid]);
  ok(!!q.error, 'el ícono es chico');
  q = await as(C, 'delete from public.pay_files where id = $1 returning 1', [ic]);
  ok(!q.error && q.rows.length === 0, 'el team leader no lo borra');
  q = await as(C, "update public.pay_files set data = 'CCCC' where id = $1 returning 1", [ic]);
  ok(!q.error && q.rows.length === 0, 'ni lo cambia');
  q = await as(B, 'select id from public.pay_files where id = $1', [ic]);
  ok(q.rows.length === 1, 'todos lo ven');
  q = await as(C, "insert into public.processors (name) values ('Para borrar') returning id");
  const gp = q.rows[0].id;
  await as(A, "insert into public.pay_files (ref_kind, ref_id, mime, data) values ('icon', $1, 'image/webp', 'AAAA'), ('processor', $1, 'image/webp', 'AAAA')", [gp]);
  q = await as(C, 'delete from public.processors where id = $1 returning 1', [gp]);
  ok(!q.error && q.rows.length === 1 && (await db.query('select count(*)::int c from public.pay_files where ref_id = $1', [gp])).rows[0].c === 0, 'al borrar un procesador se van su ícono y sus fotos');
}

// ---------- ficha: campañas y comentarios ----------
{
  let q = await as(B, "insert into public.campaign_info (aff, camp, country, min_amount, ad_text) values ('108887', 'Nitivalori', 'Colombia', '250 USD', 'Ganá con IA') returning 1");
  ok(!q.error, 'un agente carga la campaña que falta');
  q = await as(B, "insert into public.campaign_info (aff, camp, country, min_amount) values ('108887', 'Nitivalori', 'Colombia', '1 USD') returning 1");
  ok(!!q.error, 'si ya está cargada no se pisa');
  q = await as(B, "update public.campaign_info set min_amount = '1 USD' where camp = 'Nitivalori' returning 1");
  ok(!!q.error || q.rows.length === 0, 'el agente no la cambia: pide el cambio');
  q = await as(B, "insert into public.campaign_requests (aff, camp, country, body) values ('108887', 'Nitivalori', 'Colombia', 'Ahora el mínimo es 300') returning id");
  ok(!q.error, 'y el pedido de cambio queda');
  const rid = q.rows[0].id;
  q = await as(Dh, 'select count(*)::int c from public.campaign_requests');
  ok(q.rows[0].c === 0, 'otro agente no ve el pedido');
  q = await as(C, "update public.campaign_info set min_amount = '300 USD', updated_by = auth.uid() where camp = 'Nitivalori' returning 1");
  ok(!q.error && q.rows.length === 1, 'el team leader la cambia');
  q = await as(C, 'update public.campaign_requests set done = true, done_by = auth.uid(), done_at = now() where id = $1 returning 1', [rid]);
  ok(!q.error && q.rows.length === 1, 'y marca el pedido como hecho');
  q = await as(B, "insert into public.client_comments (client_id, body) values ('70370', 'Paga el viernes') returning id");
  ok(!q.error, 'un agente comenta un cliente');
  const cid = q.rows[0].id;
  q = await as(Dh, "select body from public.client_comments where client_id = '70370'");
  ok(q.rows.length === 1, 'la mesa ve el comentario');
  q = await as(Dh, 'delete from public.client_comments where id = $1 returning 1', [cid]);
  ok(!!q.error || q.rows.length === 0, 'otro agente no lo borra');
  q = await as(B, "update public.client_comments set body = 'x' where id = $1 returning 1", [cid]);
  ok(!!q.error, 'los comentarios no se editan');
  q = await as(B, 'delete from public.client_comments where id = $1 returning 1', [cid]);
  ok(!q.error && q.rows.length === 1, 'el autor lo borra');
}

// ---------- llamadas (toques en Omega, Gizat, Voiso, VoiceSpin) ----------
{
  const now = new Date(), iso = (ms) => new Date(now.getTime() + ms).toISOString();
  let q = await as(B, "insert into public.calls (client_id, line) values ('70370', 'omega') returning 1");
  ok(!!q.error, 'nadie escribe directo en calls');
  let R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([
    { id: '70370', line: 'omega', at: iso(0) }, { id: '70370', line: 'omega', at: iso(5000) }, { id: '70370', line: 'gizat', at: iso(12000) },
    { id: '70370', line: 'Voiso', at: iso(15000) }, { id: '70370', line: 'skype' }, { id: '', line: 'omega' }, { id: '70371', line: 'omega', at: '2001-01-01T00:00:00Z' }])]);
  ok(R.ok && R.added === 4, `calls_add guarda cada línea; el mismo toque a la misma línea en menos de 7 s cuenta uno; otra línea sí cuenta (${JSON.stringify(R)})`);
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([{ id: '70370', line: 'omega', at: iso(15000) }])]);
  ok(R.added === 1, 'pasados los 7 s, volver a marcar la misma línea cuenta otra llamada (como en el CRM)');
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([{ id: '70370', line: 'omega', at: iso(17) }])]);
  ok(R.ok && R.added === 0, 'el mismo toque mandado otra vez aparte (otra pestaña, un reintento) no se guarda dos veces');
  // lo que dice el CRM de la llamada (duración real y resultado) se pega al toque más cercano; sin toque, entra sola
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([
    { id: '70370', line: 'gizat', at: iso(50000), dur: 25, res: 'Hang Up' }, { id: '70370', line: 'voiso', at: iso(-400000), dur: 0, res: 'No Answer' }, { id: '70370', line: 'omega', at: iso(3000), dur: 'x' }])]);
  ok(R.ok && R.added === 1 && R.updated === 1, `la duración del CRM se pega al toque (±3 min); sin toque entra como llamada propia; una duración rara se ignora (${JSON.stringify(R)})`);
  q = await as(B, "select line, dur, res from public.calls where client_id = '70370' and dur is not null order by at");
  ok(q.rows.length === 2 && q.rows[0].line === 'voiso' && q.rows[0].dur === 0 && q.rows[1].line === 'gizat' && q.rows[1].dur === 25 && q.rows[1].res === 'Hang Up', `queda dur y res (${JSON.stringify(q.rows)})`);
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([{ id: '70370', line: 'gizat', at: iso(50000), dur: 25, res: 'Hang Up' }])]);
  ok(R.added === 0 && R.updated === 0, 'la misma fila del CRM otra vez no cambia nada');
  q = await as(B, "select at > now() - interval '1 minute' reciente from public.calls where client_id = '70371'");
  ok(q.rows.length === 1 && q.rows[0].reciente, 'una hora imposible queda como ahora');
  q = await as(Dh, "select user_id = $1 mio, line from public.calls where client_id = '70370'", [B]);
  ok(q.rows.length === 5 && q.rows.every((x) => x.mio), 'la mesa ve las llamadas de cada uno');
  // VoiceSpin, la cuarta línea (17/12/2026): cuenta igual que las otras, con su duración del CRM
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([
    { id: '70372', line: 'VoiceSpin', at: iso(20000) }, { id: '70372', line: 'voicespin', at: iso(22000) }, { id: '70372', line: 'voicespin', at: iso(40000), dur: 12, res: 'Hang Up' }, { id: '70372', line: 'voice spin', at: iso(60000) }])]);
  q = await as(Dh, "select line, dur, res from public.calls where client_id = '70372'");
  ok(R.ok && R.added === 1 && R.updated === 1 && q.rows.length === 1 && q.rows[0].line === 'voicespin' && q.rows[0].dur === 12, `un toque en VoiceSpin es una llamada y toma su duración (${JSON.stringify(R)} ${JSON.stringify(q.rows)})`);
  q = await as(B, "insert into public.calls (client_id, line) values ('70372', 'voicespin') returning 1");
  ok(!!q.error, 'tampoco con VoiceSpin se escribe directo en calls');
  q = await as(X, 'select * from public.calls');
  ok(q.rows.length === 0, 'otra mesa no las ve');
  q = await as(B, 'delete from public.calls returning 1');
  ok(!!q.error || q.rows.length === 0, 'no se borran');
  R = await rpc(B, 'select public.set_min_calls(200) j');
  ok(!!R.error, 'un agente no cambia el mínimo de llamadas');
  R = await rpc(M, 'select public.set_min_calls(200) j');
  q = await as(B, 'select min_calls from public.teams');
  ok(R.ok && q.rows[0].min_calls === 200, 'el team leader fija el mínimo de llamadas');
  await rpc(M, 'select public.set_min_calls(250) j');
  // el orden de las líneas (14/12/2026): lo elige solo el admin, la mesa lo lee
  q = await as(B, 'select call_order from public.teams');
  ok(q.rows[0].call_order.join() === 'omega,omega,voiso,gizat', 'el orden de las líneas arranca en Omega, Omega, Voiso, Gizat');
  R = await rpc(M, "select public.set_call_order(array['voiso','omega']) j");
  ok(!!R.error, 'el team leader no cambia el orden de las líneas');
  R = await rpc(A, "select public.set_call_order(array['voiso','pepe']) j");
  ok(!!R.error, 'solo Omega, Gizat, Voiso o VoiceSpin');
  R = await rpc(A, "select public.set_call_order(array['omega','omega','voicespin','voiso','gizat']) j");
  q = await as(B, 'select call_order from public.teams');
  ok(R.ok && q.rows[0].call_order.join() === 'omega,omega,voicespin,voiso,gizat', 'el admin puede poner VoiceSpin en el orden');
  R = await rpc(A, "select public.set_call_order(array['voiso','omega','gizat']) j");
  q = await as(B, 'select call_order from public.teams');
  ok(R.ok && q.rows[0].call_order.join() === 'voiso,omega,gizat', 'el admin cambia el orden y la mesa lo ve');
  await rpc(A, "select public.set_call_order(array['omega','omega','voiso','gizat']) j");
  // la migración suelta sobre una base que todavía tiene la regla vieja (como la real): la cambia, una sola vez, y no toca filas
  const mig = fs.readFileSync(new URL('../supabase/voicespin_20261217.sql', import.meta.url), 'utf8'), n0 = (await db.query('select count(*)::int c from public.calls')).rows[0].c;
  for (const t of ['calls', 'trial_calls']) await db.exec(`alter table public.${t} drop constraint ${t}_line_check; alter table public.${t} add constraint ${t}_line_check check (line in ('omega', 'gizat', 'voiso')) not valid`);
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([{ id: '70373', line: 'voicespin', at: iso(0) }])]);
  ok(!!R.error, 'con la regla vieja VoiceSpin no entra (así está la base antes de migrar)');
  await db.exec(mig); await db.exec(mig);
  q = await db.query("select conrelid::regclass::text t, pg_get_constraintdef(oid) d from pg_constraint where conrelid in ('public.calls'::regclass, 'public.trial_calls'::regclass) and contype = 'c' and pg_get_constraintdef(oid) like '%omega%' order by 1");
  ok(q.rows.length === 2 && q.rows.every((x) => x.d.includes('voicespin')) && (await db.query('select count(*)::int c from public.calls')).rows[0].c === n0, `la migración deja una sola regla por tabla, con VoiceSpin, y las mismas filas (${JSON.stringify(q.rows.map((x) => x.t))})`);
  R = await rpc(B, 'select public.calls_add($1::jsonb) j', [JSON.stringify([{ id: '70373', line: 'voicespin', at: iso(0) }])]);
  ok(R.ok && R.added === 1, 'y después de migrar, VoiceSpin entra');
}

// ---------- palabra clave de confidencialidad del cliente ----------
{
  let q = await as(B, "insert into public.client_keywords (client_id, kw) values ('70390','azul') returning 1");
  ok(!!q.error, 'nadie escribe directo en client_keywords');
  let R = await rpc(B, "select public.client_kw_set('70390','Novara Markets','  Montevideo  ') j");
  ok(!R.error && R.ok && R.kw === 'Montevideo', 'client_kw_set guarda la palabra clave (sin espacios de más)');
  q = await as(Dh, "select kw from public.client_keywords where client_id='70390'");
  ok(q.rows.length === 1 && q.rows[0].kw === 'Montevideo', 'la mesa la ve');
  R = await rpc(B, "select public.client_kw_set('70390','Novara Markets','Colonia') j");
  q = await as(B, "select count(*)::int n, max(kw) k from public.client_keywords where client_id='70390'");
  ok(q.rows[0].n === 1 && q.rows[0].k === 'Colonia', 'editar pisa la misma (una por cliente)');
  R = await rpc(B, "select public.client_kw_set('70390','Novara Markets','') j");
  q = await as(B, "select count(*)::int n from public.client_keywords where client_id='70390'");
  ok(!R.error && R.kw === null && q.rows[0].n === 0, 'vacía la borra');
  await rpc(B, "select public.client_kw_set('70390','Novara Markets','Rocha') j");
  q = await as(X, 'select * from public.client_keywords');
  ok(q.rows.length === 0, 'otra mesa no la ve');
  await db.query("delete from public.client_keywords where client_id='70390'");
}

// ---------- estación: el Chrome del team leader avisa cómo le fue con cada vista del CRM ----------
{
  const ts = new Date().toISOString();
  let q = await as(M, "insert into public.station_state (team_id, vista) values ((select team_id from public.profiles where id = auth.uid()), 'news') returning 1");
  ok(!!q.error, 'nadie escribe directo en station_state');
  let R = await rpc(B, "select public.station_beat('[]'::jsonb) j");
  ok(!!R.error, 'un agente no puede latir como estación');
  R = await rpc(M, 'select public.station_beat($1::jsonb) j', [JSON.stringify([
    { vista: 'news', ok: ts, try: ts, n: 3, statuses: { New: 2, Talking: 1 } },
    { vista: 'trx', try: ts, n: 0, problem: 'login' },
    { vista: 'cola', ok: ts, try: ts, n: 8 },
    { vista: 'nada', n: 1 },
  ])]);
  ok(!R.error && R.n === 2, 'el team leader late con sus dos vistas (news y trx; las demás ya no existen)');
  q = await as(B, 'select vista, n, total, off_pct, problem, last_ok is not null ok from public.station_state order by vista');
  const S = Object.fromEntries(q.rows.map((x) => [x.vista, x]));
  ok(q.rows.length === 2 && S.news.problem === '' && S.news.off_pct === 0, 'la mesa ve el estado de cada vista');
  ok(S.trx.problem === 'login' && !S.trx.ok, 'una vista sin sesión del CRM queda marcada, sin lectura buena');
  R = await rpc(M, 'select public.station_beat($1::jsonb) j', [JSON.stringify([{ vista: 'news', ok: ts, try: ts, n: 6, statuses: { New: 1, CallBack: 5 } }])]);
  q = await as(B, 'select vista, off_pct, problem, last_ok is not null ok from public.station_state');
  ok(!R.error && q.rows.length === 1 && q.rows[0].vista === 'news' && q.rows[0].off_pct === 83 && q.rows[0].problem === 'filtro', 'las vistas que ya no vienen salen; la de news llena de otros status perdió el filtro');
  R = await rpc(M, 'select public.station_beat($1::jsonb) j', [JSON.stringify([{ vista: 'news', try: ts, n: 0, ok: 'mañana' }])]);
  q = await as(B, 'select last_ok is not null ok from public.station_state');
  ok(!R.error && q.rows[0].ok, 'una hora rara no borra la última lectura buena');
  q = await as(X, 'select * from public.station_state');
  ok(q.rows.length === 0, 'otra mesa no ve la estación');
  await rpc(M, "select public.station_beat('[]'::jsonb) j");
  ok((await db.query('select count(*)::int c from public.station_state')).rows[0].c === 0, 'sin vistas, la estación queda vacía');
}

// ---------- la extensión de prueba: código de mesa + nombre, solo news y llamadas, la campaña compartida ----------
{
  R = await rpc(B, "select public.trial_desk_create('Mesa Prueba') j");
  ok(!!R.error, 'un agente no crea mesas de prueba');
  await db.query("update public.profiles set global = true where id = $1", [A]);
  R = await rpc(A, "select public.trial_desk_create('Mesa Prueba') j");
  ok(R.ok && /^[A-Z0-9]{6}$/.test(R.code), `el dueño crea una mesa de prueba y recibe el código (${R.code})`);
  const CODE = R.code;
  R = await rpc(null, "select public.trial_join('ZZZZZZ', 'Pepe Rep', 'agent', 'dev1') j");
  ok(R.ok === false && /no existe/.test(R.err), 'un código que no existe no entra');
  R = await rpc(null, `select public.trial_join('${CODE.toLowerCase()}', 'Pepe Rep', 'agent', 'dev1') j`);
  ok(R.ok && R.desk === 'Mesa Prueba' && R.role === 'agent', 'con el código (en minúscula también) y el nombre entra, sin cuenta');
  await rpc(null, `select public.trial_join('${CODE}', 'Lider Prueba', 'tl', 'dev2') j`);
  const te = (await db.query("select public._trial_now_mvd() d")).rows[0].d;
  // el registro, un rato antes de ahora (con horas fijas, antes de las 9 las llamadas quedaban antes del registro y no había velocidad)
  const hm = (await db.query("select to_char(greatest(date_trunc('day', now() at time zone 'America/Montevideo'), now() at time zone 'America/Montevideo' - interval '20 minutes'), 'HH24:MI') t")).rows[0].t;
  R = await rpc(null, `select public.trial_seen('${CODE}', 'Pepe Rep', $1::jsonb) j`, [JSON.stringify([
    { id: 'T1', name: 'Nuevo Uno', country: 'Peru', status: 'New', reg: te + ' ' + hm, agent: 'Pepe Rep', camp: 'Finvera AI', aff: '97275' },
    { id: 'T2', name: 'De Otro', status: 'New', reg: te + ' ' + hm, agent: 'Otro Rep' },
    { id: 'T3', name: 'Viejo', status: 'Call Again', reg: te + ' 00:00', agent: 'Pepe Rep' },
    { id: 'T4', status: 'Talking', reg: te + ' ' + hm, agent: 'Pepe Rep' }])]);
  ok(R.ok && R.new === 3 && R.fresh.length === 1 && R.fresh[0].id === 'T1', `guarda los news; un Call Again no entra; avisa solo de los míos en New (${JSON.stringify(R)})`);
  r = await db.query("select client_id, status, first_call_at is not null c from public.trial_news where desk = $1 order by client_id", [CODE]);
  ok(r.rows.map((x) => x.client_id).join() === 'T1,T2,T4' && r.rows[2].c && !r.rows[0].c, 'T4 en Talking ya cuenta como llamado; T1 todavía no');
  R = await rpc(null, `select public.trial_seen('${CODE}', 'Pepe Rep', $1::jsonb) j`, [JSON.stringify([{ id: 'T1', ln: 'omega', at: new Date(Date.now()).toISOString() }, { id: 'T1', ln: 'omega', at: new Date(Date.now() + 5000).toISOString() }, { id: 'T1', ln: 'gizat', at: new Date(Date.now() + 9000).toISOString() }, { id: 'T1', ln: 'voicespin', at: new Date(Date.now() + 12000).toISOString() }])]);
  r = await db.query("select (select count(*)::int from public.trial_calls where desk = $1) n, (select first_call_by from public.trial_news where desk = $1 and client_id = 'T1') by", [CODE]);
  ok(R.ok && r.rows[0].n === 3 && r.rows[0].by === 'Pepe Rep', `las llamadas se guardan (la misma línea en 30 s cuenta una; VoiceSpin también cuenta) y marcan la primera llamada al new (${JSON.stringify(r.rows[0])})`);
  R = await rpc(null, `select public.trial_seen('${CODE}', 'Pepe Rep', $1::jsonb) j`, [JSON.stringify([{ id: 'T2', status: 'No Answer', agent: 'Otro Rep' }, { id: 'T4', gone: 1 }])]);
  r = await db.query("select client_id, left_new_at is not null l from public.trial_news where desk = $1 order by client_id", [CODE]);
  ok(R.changed === 2 && r.rows.map((x) => x.l).join() === 'false,true,true', 'otro status o desaparecer de la lista: dejó de ser new');
  R = await rpc(null, `select public.trial_seen('${CODE}', 'Pepe Rep', $1::jsonb) j`, [JSON.stringify([{ id: 'T2', status: 'New', agent: 'Pepe Rep' }])]);
  ok(R.new === 0 && R.fresh.length === 0 && (await db.query("select left_new_at is not null l from public.trial_news where desk = $1 and client_id = 'T2'", [CODE])).rows[0].l, 'new una sola vez: vuelto a New no vuelve ni avisa');
  R = await rpc(null, `select public.trial_board('${CODE}') j`);
  const pepe = (R.agents || []).find((a) => a.name === 'Pepe Rep');
  ok(R.ok && R.desk === 'Mesa Prueba' && R.news.length === 1 && R.news[0].id === 'T1' && R.news[0].called && typeof R.news[0].min === 'number', `el tablero: los que siguen en New, llamados o no, y hace cuánto (${JSON.stringify(R.news)})`);
  ok(R.hours && R.hours.from === 540 && R.hours.to === 1050, `el tablero trae el horario de la mesa (${JSON.stringify(R.hours)})`);
  await db.query('update public.trial_desks set hours_to = 1440 where code = $1', [CODE]);
  R = await rpc(null, `select public.trial_board('${CODE}') j`);
  ok(R.hours && R.hours.to === 1440, 'y si la mesa trabaja hasta las 00:00, lo dice');
  await db.query('update public.trial_desks set hours_to = 1050 where code = $1', [CODE]);
  R = await rpc(null, `select public.trial_board('${CODE}') j`);
  ok(pepe && pepe.news === 3 && pepe.called === 3 && pepe.calls === 3 && pepe.med != null, `y por agente: news de hoy, llamados, llamadas y la velocidad al new (${JSON.stringify(pepe)})`);
  // la info de la campaña: compartida entre todas las mesas (Team Matías la ve, y lo que cargan las de prueba también)
  await as(A, "insert into public.campaign_info (aff, camp, country, min_amount, ad_text) values ('97275', 'Banamex', 'México', '250 USD', 'Invertí con el banco')");
  R = await rpc(null, `select public.trial_camp_set('${CODE}', 'Pepe Rep', '97275', 'Finvera AI', 'México', '300 USD', 'Gana con IA') j`);
  ok(R.ok, 'una mesa de prueba carga el anuncio de una campaña');
  R = await rpc(null, `select public.trial_camp('${CODE}', '97275', 'Finvera AI', 'México') j`);
  ok(R.ok && R.camps.length === 2 && R.camps[0].camp === 'Finvera AI' && R.camps[0].mine && R.camps[0].min === '300 USD' && R.camps[1].camp === 'Banamex' && R.camps[1].min === '250 USD', `la ficha ve la del cliente primero y las otras del afiliador en su país, de cualquier mesa (${JSON.stringify(R.camps)})`);
  R = await rpc(null, `select public.trial_camp('${CODE}', null, null, null, 'T1') j`);
  ok(R.ok && R.aff === '97275' && R.cl && R.cl.name === null && R.country === 'Peru' && R.camps.length === 0, `con solo el ID del cliente: lo que la mesa sabe de él (y en Perú no hay anuncios cargados) (${JSON.stringify(R)})`);
  r = await db.query("select count(*)::int c from public.trial_news where desk = $1 and name is not null", [CODE]);
  ok(r.rows[0].c === 0, 'la base no guarda nombres de clientes (news de prueba)');
  r = await as(B, "select camp from public.campaign_info where aff = '97275' order by camp");
  ok(r.rows.length === 2, 'y Team Matías ve también lo que cargó la mesa de prueba (la info del anuncio se comparte)');
  R = await rpc(null, 'select public.trial_invite() j');
  ok(R && R.name === 'Joaquín Or', `la invitación dice quién invita (${R && R.name})`);
  R = await rpc(A, 'select public.trial_desks_list() j');
  ok(R.length === 1 && R[0].code === CODE && R[0].people === 2 && R[0].news_today === 3 && R[0].in_new === 1, `el dueño ve las mesas de prueba con su gente y sus news (${JSON.stringify(R)})`);
  R = await rpc(B, 'select public.trial_desks_list() j');
  ok(Array.isArray(R) && R.length === 0, 'un agente no las ve');
  r = await as(null, 'select * from public.trial_news');
  ok(!!r.error || r.rows.length === 0, 'anon no lee las tablas de prueba directo');
  r = await as(B, 'select * from public.trial_calls');
  ok(!!r.error || r.rows.length === 0, 'ni un agente');
  // las transacciones del team leader de prueba (15/12/2026): solo él las sube; el FTD saca al lead de New; sin repetir
  const fx = JSON.stringify([{ id: 'T1', tx: 'TX9', date: te, time: '11:00', amount: 250, country: 'Peru', aff: '97275', camp: 'Finvera AI', agent: 'Pepe Rep' }]);
  R = await rpc(null, `select public.trial_ftds('${CODE}', 'Pepe Rep', $1::jsonb) j`, [fx]);
  ok(R.ok === false, 'un agente de prueba no sube transacciones');
  R = await rpc(null, `select public.trial_ftds('${CODE}', 'Lider Prueba', $1::jsonb) j`, [fx]);
  const R2 = await rpc(null, `select public.trial_ftds('${CODE}', 'Lider Prueba', $1::jsonb) j`, [fx]);
  r = await db.query("select (select count(*)::int from public.trial_ftds where desk = $1) n, (select status from public.trial_news where desk = $1 and client_id = 'T1') st, (select left_new_at is not null from public.trial_news where desk = $1 and client_id = 'T1') l", [CODE]);
  ok(R.ok && R.new === 1 && R2.new === 0 && r.rows[0].n === 1 && r.rows[0].st === 'FTD' && r.rows[0].l, `el team leader de prueba sube el FTD una vez y saca al lead de New (${JSON.stringify(r.rows[0])})`);
  r = await as(null, 'select * from public.trial_ftds');
  ok(!!r.error || r.rows.length === 0, 'y nadie lee las transacciones de prueba directo');
  await db.query("update public.profiles set global = false where id = $1", [A]);
  await db.query("delete from public.trial_desks where code = $1", [CODE]);
  await db.query("delete from public.campaign_info where aff = '97275'");
}

// ---------- RMO por día ----------
{
  R = await rpc(B, 'select public.rmo_save($1::jsonb) j', [JSON.stringify([{ n: 120, talk: 600000, dead: 1800000, req: 240, q: 2, open: true }, { uid: A, n: 5, talk: 0, dead: 0, q: 3 }])]);
  ok(R && R.ok && R.n === 1, `un agente guarda su RMO del día, no el de otro (${JSON.stringify(R)})`);
  R = await rpc(M, 'select public.rmo_save($1::jsonb) j', [JSON.stringify([{ uid: A, n: 50, talk: 60000, dead: 3600000, req: 250, q: 3, open: false }, { uid: B, n: 130, talk: 600000, dead: 1700000, req: 240, q: 2, open: true }])]);
  ok(R && R.ok && R.n === 2, 'el team leader guarda el de todos');
  const qr = await as(A, 'select user_id, n, q, open from public.rmo_days order by n');
  ok(qr.rows.length === 2 && qr.rows[0].user_id === A && qr.rows[0].q === 3 && qr.rows[1].n === 130 && qr.rows[1].open === true, `la mesa lo lee; el último guardado pisa al anterior (${JSON.stringify(qr.rows)})`);
  R = await rpc(B, 'select public.rmo_save($1::jsonb) j', [JSON.stringify([{ date: '2020-01-01', n: 1 }])]);
  ok(R && R.n === 0, 'un día viejo no se guarda');
  r = await as(B, 'insert into public.rmo_days (user_id, date) values ($1, current_date)', [B]);
  ok(!!r.error, 'nadie escribe directo en rmo_days');
}

// ---------- Vitalis felicita las ventas de hoy ----------
{
  const hoy = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const n0 = (await db.query("select count(*)::int c from public.messages m join public.profiles p on p.id = m.user_id where p.bot and m.chat_id <> $1", [FL])).rows[0].c;
  const f0 = (await db.query("select count(*)::int c from public.messages where chat_id = $1", [FL])).rows[0].c;
  r = await as(C, "insert into public.sales (date, client_id, amount, tx) values ('2026-01-05','88001',100,'88001') returning id");
  ok(!r.error && (await db.query("select count(*)::int c from public.messages m join public.profiles p on p.id = m.user_id where p.bot and m.chat_id <> $1", [FL])).rows[0].c === n0, 'una venta vieja no manda felicitación');
  ok((await db.query("select count(*)::int c from public.messages where chat_id = $1", [FL])).rows[0].c === f0, 'ni cae en todo el piso');
  r = await as(C, "insert into public.sales (date, client_id, amount, tx) values ($1,'88002',100,'88002') returning id", [hoy]);
  const bm = (await db.query("select m.body, m.chat_id, p.name, p.active, p.login from public.messages m join public.profiles p on p.id = m.user_id where p.bot and m.chat_id <> $1 order by m.created_at desc", [FL])).rows;
  { const fm = (await db.query("select m.body, p.name, p.bot from public.messages m join public.profiles p on p.id = m.user_id where m.chat_id = $1 order by m.created_at desc", [FL])).rows;
    ok(fm.length === f0 + 1 && fm[0].bot && /^🔥 Arlette .* hizo un FTD/.test(fm[0].body) && !/88002/.test(fm[0].body), `y cae sola en todo el piso, sin el lead (${fm[0] && fm[0].body})`); }
  ok(!r.error && bm.length === n0 + 1 && bm[0].name === 'Vitalis' && bm[0].chat_id === TC && bm[0].body.includes('Arlette'), `una venta de hoy: Vitalis felicita en el chat de la mesa (${bm[0] && bm[0].body})`);
  ok(bm[0] && bm[0].active === false && bm[0].login === null && !(await rpc(null, "select public.roster('matias') j")).people.some((p) => p.name === 'Vitalis'), 'Vitalis no entra ni aparece en la lista de nombres');
  r = await as(C, "insert into public.sales (date, client_id, amount, tx) values ($1,'88003',100,'88003') returning id", [hoy]);
  ok((await db.query("select count(*)::int c from public.profiles where bot")).rows[0].c === 1, 'es uno solo aunque haya más ventas');
  r = await as(A, 'select body from public.messages where chat_id = $1 order by created_at desc limit 1', [TC]);
  ok(!r.error && /Va \d+ este mes|Primera del mes/.test(r.rows[0].body), `la mesa lo lee, con cuántas va en el mes (${r.rows[0] && r.rows[0].body})`);
  // los festejos nuevos (el dueño, 4/12/2026: "más variados, menos formales y que incluyan gifs"): un GIF de Tenor y el texto abajo
  ok(/^\[gif:\d{2,3}x\d{2,3}:https:\/\/media\.tenor\.com\/[A-Za-z0-9_-]{11}AAAAM\/[a-z0-9-]+\.gif\] (?=\S).*Arlette/.test(bm[0].body), `el festejo va con un GIF y el texto (${bm[0] && bm[0].body})`);
  ok(/Doblete|segunda de hoy|Dos de dos/.test(r.rows[0].body) && r.rows[0].body.startsWith('[gif:'), `la segunda venta del día de la misma persona es un doblete (${r.rows[0] && r.rows[0].body})`);
  ok(r.rows[0].body.split(' ')[0] !== bm[0].body.split(' ')[0], 'y no repite el GIF del festejo anterior');
  // una de ayer que la estación carga a la mañana también se festeja, y dice cuántas hizo la mesa ese día
  const ayer = new Date(Date.now() - 27 * 3600e3).toISOString().slice(0, 10);
  r = await as(C, "insert into public.sales (date, time, client_id, amount, tx) values ($1,'18:35','88004',100,'88004') returning id", [ayer]);
  const lm = (await db.query("select m.body from public.messages m join public.profiles p on p.id = m.user_id where p.bot order by m.created_at desc limit 1")).rows[0];
  ok(!r.error && lm && /^\[gif:[^\]]+\] ¡Llegó una de ayer, Arlette! .*de las 18:35.*Con esta, ayer la mesa hizo \d+\.$/.test(lm.body), `una de ayer cargada tarde: Vitalis la festeja igual (${lm && lm.body})`);
  await db.query("delete from public.sales where client_id in ('88001','88002','88003','88004')");
}

// ---------- /vitalis: admin o team leader mandan un mensaje por Vitalis ----------
{
  R = await rpc(C, "select public.vitalis_say('Mensaje de un agente') j"); // C es team leader ahora
  const bot = (await db.query('select id from public.profiles where bot limit 1')).rows[0].id;
  let m = (await db.query('select body, chat_id, user_id from public.messages where user_id = $1 order by created_at desc limit 1', [bot])).rows[0];
  ok(!R.error && R.ok && m.body === 'Mensaje de un agente' && m.chat_id === TC, 'el team leader manda un mensaje por Vitalis, y va al chat de la mesa');
  R = await rpc(A, "select public.vitalis_say('Hola desde el admin') j");
  ok(!R.error && R.ok, 'el admin también');
  r = await as(B, "select public.vitalis_say('No deberían') j"); // B es agente
  ok(!!r.error && /administrador o el team leader/.test(r.error), `un agente no puede (${r.error})`);
  ok((await db.query("select count(*)::int c from public.messages where body = 'No deberían'")).rows[0].c === 0, 'y no quedó nada');
  R = await rpc(A, "select public.vitalis_say('   ') j");
  ok(!!R.error, 'un mensaje vacío no va');
  R = await rpc(A, "select public.vitalis_say('[img:x] trucho') j");
  ok(!!R.error && /solo texto/.test(R.error), 'Vitalis manda solo texto (no imágenes ni tarjetas)');
  R = await rpc(A, `select public.vitalis_say('A un grupo', '${G}') j`); // A está en el grupo G
  m = (await db.query('select chat_id from public.messages where body = $1', ['A un grupo'])).rows[0];
  ok(!R.error && m && m.chat_id === G, 'puede mandarlo a un chat puntual donde esté');
  await db.query("delete from public.messages where user_id = (select id from public.profiles where bot limit 1) and body in ('Mensaje de un agente','Hola desde el admin','A un grupo')");
}

// ---------- comandos de Vitalis (10/12/2026): los configura solo el admin; cualquiera escribe /tests y Vitalis contesta ahí ----------
{
  let r = await as(B, "select public.bot_cmd_set('tests', 'x', 'hola') j"); // B es agente
  ok(!!r.error && /Solo el administrador/.test(r.error), `un agente no crea comandos (${r.error})`);
  r = await as(C, "select public.bot_cmd_set('tests', 'x', 'hola') j"); // C es team leader
  ok(!!r.error && /Solo el administrador/.test(r.error), 'el team leader tampoco');
  r = await as(B, "insert into public.bot_commands (team_id, cmd, body) values (public.my_team(), 'x1', 'hola')");
  ok(!!r.error, 'ni escribiendo directo en la tabla');
  let R = await rpc(A, "select public.bot_cmd_set('/Tests', 'las cuentas de prueba', 'Cuenta 1: demo') j");
  ok(!R.error && R.cmd === 'tests', `el admin lo crea, y queda en minúscula sin la barra (${JSON.stringify(R)})`);
  R = await rpc(A, "select public.bot_cmd_set('vitalis', '', 'x') j"); ok(!!R.error && /ya existe/.test(R.error), '/vitalis está reservado');
  R = await rpc(A, "select public.bot_cmd_set('dos palabras', '', 'x') j"); ok(!!R.error, 'el comando es una sola palabra');
  R = await rpc(A, "select public.bot_cmd_set('otro', '', '/tests') j"); ok(!!R.error, 'la respuesta no puede ser otro comando');
  r = await as(B, 'select cmd, about from public.bot_commands'); ok(!r.error && r.rows.length === 1 && r.rows[0].cmd === 'tests', 'la mesa lo lee');
  r = await as(null, 'select cmd from public.bot_commands'); ok(!!r.error, 'sin sesión no se lee');
  const bot = (await db.query('select id from public.profiles where bot limit 1')).rows[0].id;
  r = await as(B, `insert into public.messages (chat_id, body) values ('${TC}', '/TESTS') returning id`);
  let m = (await db.query('select body, reply_to, chat_id, created_at > (select created_at from public.messages where id = $2) later from public.messages where user_id = $1 order by created_at desc limit 1', [bot, r.rows[0].id])).rows[0];
  ok(!r.error && m.body === 'Cuenta 1: demo' && m.reply_to === r.rows[0].id && m.chat_id === TC && m.later, `un agente escribe /TESTS y Vitalis le contesta ahí, después de su mensaje (${JSON.stringify(m)})`);
  const n0 = (await db.query('select count(*)::int c from public.messages where user_id = $1', [bot])).rows[0].c;
  await as(B, `insert into public.messages (chat_id, body) values ('${TC}', '/noexiste')`); await as(B, `insert into public.messages (chat_id, body) values ('${TC}', 'hola /tests')`);
  ok((await db.query('select count(*)::int c from public.messages where user_id = $1', [bot])).rows[0].c === n0, 'un comando que no existe o un mensaje común no hacen nada');
  for (let i = 0; i < 8; i++) await as(A, `insert into public.messages (chat_id, body) values ('${TC}', '/tests')`);
  ok((await db.query('select count(*)::int c from public.messages where user_id = $1 and reply_to is not null', [bot])).rows[0].c === 6, 'no llena el chat: hasta 6 respuestas en 30 segundos');
  R = await rpc(A, "select public.bot_cmd_set('pruebas', 'otro nombre', 'Cuenta 1: demo', 'tests') j");
  ok(!R.error && (await db.query('select cmd from public.bot_commands')).rows.map((x) => x.cmd).join() === 'pruebas', 'cambiarle el nombre no deja el viejo');
  r = await as(B, "select public.bot_cmd_del('pruebas') j"); ok(!!r.error, 'un agente no borra');
  R = await rpc(A, "select public.bot_cmd_del('pruebas') j"); ok(!R.error && (await db.query('select count(*)::int c from public.bot_commands')).rows[0].c === 0, 'el admin lo borra');
  await db.query("delete from public.messages where body ~* '^/(tests|noexiste)$' or body in ('hola /tests', 'Cuenta 1: demo')");
}

// ---------- el cierre del día: day_close lo manda Vitalis al privado de cada team leader y admin, una vez por día ----------
{
  const bot = (await db.query('select id from public.profiles where bot limit 1')).rows[0].id;
  R = await rpc(C, "select public.day_close(current_date, 'Cierre del lunes\nFTDs de hoy: 3') j"); // C es team leader
  ok(!R.error && R.ok && !R.dup && R.n >= 2, `el team leader manda el cierre y Vitalis se lo escribe al team leader y al admin (${JSON.stringify(R)})`);
  let q = await db.query("select c.id, c.kind, c.dm_key from public.chats c join public.chat_members m on m.chat_id = c.id where m.user_id = $1 and c.kind = 'dm'", [bot]);
  ok(q.rows.length >= 2 && q.rows.every(x => x.dm_key && x.dm_key.includes(bot)), 'quedan privados con Vitalis');
  r = await as(C, "select body from public.messages where user_id = $1 and body like 'Cierre del lunes%'", [bot]);
  ok(!r.error && r.rows.length === 1, 'el team leader lo lee en su privado con Vitalis (uno solo)');
  r = await as(A, "select body from public.messages where user_id = $1 and body like 'Cierre del lunes%'", [bot]);
  ok(!r.error && r.rows.length === 1, 'el admin también');
  r = await as(B, "select body from public.messages where user_id = $1 and body like 'Cierre del lunes%'", [bot]);
  ok(!r.error && r.rows.length === 0, 'un agente no lo ve');
  R = await rpc(A, "select public.day_close(current_date, 'Otro cierre') j");
  ok(!R.error && R.ok && R.dup, 'el segundo del mismo día no se manda (dup)');
  ok((await db.query("select count(*)::int c from public.messages where body = 'Otro cierre'")).rows[0].c === 0, 'y no quedó nada');
  r = await as(B, "select public.day_close(current_date, 'De un agente') j");
  ok(!!r.error && /team leader o el administrador/.test(r.error), `un agente no puede (${r.error})`);
  R = await rpc(A, "select public.day_close(current_date - 10, 'Viejo') j");
  ok(!!R.error && /fuera de rango/i.test(R.error), 'una fecha vieja no va');
  r = await as(B, 'select date from public.day_closes');
  ok(!r.error && r.rows.length === 1, 'la mesa ve que el cierre de hoy ya se mandó');
  await db.query("delete from public.messages where user_id = $1 and body like 'Cierre del lunes%'", [bot]);
}

// ---------- el rol director: entra, ve los números de la mesa y nada más ----------
{
  R = await rpc(A, "select public.add_member('Dir Ector', 'director') j");
  ok(!R.error && R.ok, `el admin suma un director (${JSON.stringify(R)})`);
  const DR = R.id;
  r = await as(DR, 'select count(*)::int c from public.sales'); ok(!r.error && r.rows[0].c > 0, 'el director lee las ventas de la mesa');
  r = await as(DR, "select count(*)::int c from public.chats where kind = 'floor'");
  R = await rpc(DR, "select public.piso_mesas('2026-01-07', '2026-01-08') j");
  ok(r.rows[0].c === 0 && !!R.error && (await say(DR, FL, 'hola')).error, 'el director no entra a todo el piso (ni al chat ni a mesa contra mesa)');
  R = await rpc(DR, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [A]);
  const Rd = await rpc(A, "select public.piso_perfil($1, '2025-12-26', '2026-01-08') j", [DR]);
  ok(!!R.error && Rd == null, 'ni abre perfiles del piso, ni se abre el suyo');
  r = await as(DR, 'select count(*)::int c from public.crm_clients'); ok(!r.error, 'y los clientes del CRM');
  r = await as(DR, 'select count(*)::int c from public.rmo_days'); ok(!r.error, 'y el RMO guardado');
  // la ficha completa (el dueño, 17/12/2026: "El director tiene que ver todo"): turnos, agenda, ajustes y faltas de su mesa, solo leer
  const ag1 = (await db.query("select id from public.profiles where team_id = (select team_id from public.profiles where id = $1) and role = 'agent' and active limit 1", [DR])).rows[0].id;
  await db.query("insert into public.shifts (user_id, date, data) values ($1, '2026-12-01', '{\"in\": 1}') on conflict do nothing", [ag1]);
  await db.query("insert into public.agenda (user_id, client_id, due) values ($1, '990077', '2026-12-01T10:00')", [ag1]);
  r = await as(DR, 'select count(*)::int c from public.shifts where user_id = $1', [ag1]); ok(!r.error && r.rows[0].c > 0, 'el director lee los turnos de la mesa (para la ficha)');
  r = await as(DR, 'select count(*)::int c from public.agenda where user_id = $1', [ag1]); ok(!r.error && r.rows[0].c > 0, 'y la agenda');
  r = await as(DR, 'select count(*)::int c from public.team_days()'); ok(!r.error && r.rows[0].c > 0, 'y las faltas (team_days)');
  r = await as(DR, 'select count(*)::int c from public.shifts s join public.profiles p on p.id = s.user_id where p.team_id <> public.my_team()'); ok(!r.error && r.rows[0].c === 0, 'pero no los turnos de otra mesa');
  r = await as(DR, "update public.shifts set data = '{}' where user_id = $1 returning 1", [ag1]); ok(r.error || r.rows.length === 0, 'ni cambia los turnos de nadie');
  r = await as(DR, "delete from public.agenda where user_id = $1 returning 1", [ag1]); ok(r.error || r.rows.length === 0, 'ni borra la agenda de nadie');
  await db.query("delete from public.agenda where client_id = '990077'");
  r = await as(DR, 'select public.in_chat($1) ic', [TC]); ok(!r.error && r.rows[0].ic === false, 'no tiene chat, ni el de la mesa');
  r = await as(DR, 'select count(*)::int c from public.messages'); ok(!r.error && r.rows[0].c === 0, 'y no lee ningún mensaje');
  r = await as(DR, "select public.set_min_calls(100) j"); ok(!!r.error, 'no cambia nada de la mesa');
  r = await as(DR, "select public.day_close(current_date, 'x') j"); ok(!!r.error, 'ni cierres');
  r = await as(DR, "select public.vitalis_say('hola') j"); ok(!!r.error, 'ni habla por Vitalis');
  r = await as(DR, "update public.profiles set role = 'admin' where id = $1 returning role", [DR]); ok(r.error || r.rows.length === 0 || r.rows[0].role !== 'admin', 'no se hace admin solo');
  r = await as(A, "update public.profiles set role = 'gerente' where id = $1 returning role", [DR]); ok(!!r.error, 'un rol inventado no entra');
  await db.query("update public.profiles set active = false where id = $1", [DR]);
}

// ---------- varias mesas: slug, globales, crear mesa, cambiar de mesa, Gerencia de la empresa, lo compartido ----------
{
  ok((await db.query("select slug from public.teams where name = 'Team Matías'")).rows[0].slug === 'matias', 'la mesa de siempre tiene su slug: matias');
  await db.query("update public.teams set slug = 'otra' where id = $1", [t2]);
  R = await rpc(null, 'select public.roster(null) j');
  ok(R && R.teams && R.teams.length === 2 && !R.people, `sin slug y con dos mesas, la lista de mesas para elegir (${JSON.stringify(R)})`);
  R = await rpc(null, "select public.roster('otra') j");
  ok(R && R.slug === 'otra' && R.people.some((p) => p.name === 'Xavier Ot') && !R.people.some((p) => p.name === 'Joaquín Or'), 'por slug, la lista de esa mesa');
  R = await rpc(null, "select public.roster('nada') j");
  ok(R && R.teams, 'un slug que no existe: a elegir');
  r = await as(A, "select public.team_create('Mesa Dos', 'dos', 'Lider Dos', array['Ag Uno', 'Ag Dos']) j");
  ok(!!r.error && /dueño/.test(r.error), `un admin común no crea mesas (${r.error})`);
  await db.query("update public.profiles set global = true where id = $1", [A]); // el dueño
  R = await rpc(null, "select public.roster('otra') j");
  ok(R.people.some((p) => p.name === 'Joaquín Or' && p.global), 'el dueño figura en todas las mesas');
  R = await rpc(A, "select public.team_create('Mesa Dos', 'Mesa Dós!', 'Lider Dos', array['Ag Uno', ' Ag  Dos ', 'Ag Uno']) j");
  ok(!R.error && R.ok && R.slug === 'mesa-dos' && R.people === 3, `el dueño crea una mesa con su team leader y sus agentes (${JSON.stringify(R)})`);
  const T2 = R.id;
  ok((await db.query("select count(*)::int c from public.chats where team_id = $1 and kind = 'team'", [T2])).rows[0].c === 1, 'con su chat de toda la mesa');
  ok((await db.query("select role from public.profiles where team_id = $1 and name = 'Lider Dos'", [T2])).rows[0].role === 'leader', 'el team leader con su rol');
  R = await rpc(A, "select public.team_create('Mesa Dos bis', 'mesa-dos') j");
  ok(!!R.error && /SLUG_TAKEN/.test(R.error), 'no se repite el nombre corto');
  R = await rpc(A, 'select public.teams_list() j');
  ok(R.length === 3 && R.find((t) => t.slug === 'mesa-dos').people === 3 && R.find((t) => t.slug === 'mesa-dos').leader === 'Lider Dos' && R.find((t) => t.slug === 'matias').mine, `el dueño ve las mesas (${R.length})`);
  r = await as(B, 'select public.teams_list() j'); ok(!r.error && J(r.rows[0].j).length === 0, 'un agente no');
  // entrar por otra mesa: el dueño pasa a esa mesa; un agente de otra mesa no entra
  R = await rpc(null, "select public.pin_login($1, '1111', 'mesa-dos') j", [A]);
  ok(R.ok && (await db.query('select team_id from public.profiles where id = $1', [A])).rows[0].team_id === T2, `el dueño entra por el dominio de otra mesa y pasa a esa mesa (${JSON.stringify(R)})`);
  r = await as(A, 'select count(*)::int c from public.sales'); ok(r.rows[0].c === 0, 'y ahí ve solo lo de esa mesa');
  r = await as(A, "select public.add_member('Ag Tres', 'agent') j"); ok(!r.error && (await db.query("select team_id from public.profiles where name = 'Ag Tres'")).rows[0].team_id === T2, 'y la administra (suma gente)');
  R = await rpc(null, "select public.pin_login($1, '0000', 'mesa-dos') j", [B]);
  ok(R.ok === false && R.error === 'nouser', 'alguien de otra mesa no entra por un dominio ajeno');
  R = await rpc(A, "select public.switch_team('matias') j");
  ok(R.ok && (await db.query('select team_id from public.profiles where id = $1', [A])).rows[0].team_id === (await db.query("select id from public.teams where slug = 'matias'")).rows[0].id, 'vuelve a su mesa con switch_team');
  r = await as(B, "select public.switch_team('mesa-dos') j"); ok(!!r.error, 'un agente no cambia de mesa');
  // Gerencia de la empresa
  R = await rpc(A, 'select public.ger_company(current_date - 60, current_date) j');
  ok(!R.error && R.teams.length === 3 && R.teams.find((t) => t.slug === 'matias').ftd > 0 && R.teams.every((t) => 'reg' in t && 'affs' in t), `ger_company: cada mesa con sus números (${R.teams.map((t) => t.slug + ':' + t.ftd).join(', ')})`);
  r = await as(B, 'select public.ger_company(current_date - 60, current_date) j'); ok(!!r.error, 'un agente no la ve');
  // lo compartido: Banking lo ven todas las mesas
  r = await as(X, "select name from public.processors where name = 'Kushki'"); ok(!r.error && r.rows.length === 1, 'Banking es de la empresa: otra mesa ve los procesadores');
  r = await as(X, "insert into public.processors (name) values ('De otra mesa') returning id"); ok(!!r.error || r.rows.length === 0, 'pero un agente de otra mesa no los edita');
  await db.query("update public.profiles set active = false where team_id = $1", [T2]);
  await db.query("update public.teams set active = false where id = $1", [T2]);
}

// ---------- encuestas en el chat ----------
{
  const bot = (await db.query('select id from public.profiles where bot limit 1')).rows[0].id;
  R = await rpc(B, "select public.poll_create($1, '¿Pizza o empanadas?', array['Pizza', ' Empanadas ', 'Pizza', ''], false, false, null, false, false) j", [TC]);
  ok(!R.error && R.ok && R.id, `cualquiera arma una encuesta en el chat de la mesa (${JSON.stringify(R)})`);
  const P1 = R.id;
  r = await db.query('select body, user_id from public.messages where id = $1', [R.message]);
  ok(r.rows[0].body === `[poll:${P1}] ¿Pizza o empanadas?` && r.rows[0].user_id === B, 'queda como mensaje [poll:id] del que la armó');
  ok((await db.query('select options from public.polls where id = $1', [P1])).rows[0].options.length === 2, 'las opciones repetidas o vacías no cuentan');
  r = await as(B, "select public.poll_create($1, 'Una sola', array['Sí'], false, false, null, false, false) j", [TC]); ok(!!r.error && /OPTS/.test(r.error), 'con una sola opción no va');
  r = await as(B, "select public.poll_create($1, 'Vieja', array['a','b'], false, false, now() - interval '1 hour', false, false) j", [TC]); ok(!!r.error && /CLOSE/.test(r.error), 'una hora de cierre pasada no va');
  r = await as(X, "select public.poll_create($1, 'De otra mesa', array['a','b']) j", [TC]); ok(!!r.error, 'alguien de otra mesa no arma encuestas acá');
  R = await rpc(A, 'select public.poll_vote($1, array[0]) j', [P1]); ok(!R.error && R.ok, 'A vota Pizza');
  R = await rpc(C, 'select public.poll_vote($1, array[1]) j', [P1]); ok(!R.error && R.ok, 'Matias vota Empanadas');
  r = await as(A, 'select public.poll_vote($1, array[0, 1]) j', [P1]); ok(!!r.error && /una sola/.test(r.error), 'con una opción por persona, dos no van');
  R = await rpc(A, 'select public.poll_vote($1, array[1]) j', [P1]); ok(!R.error, 'A cambia su voto a Empanadas');
  R = await rpc(B, 'select public.polls_of($1) j', [TC]);
  let p = R.find((x) => x.id === P1);
  ok(p && p.counts.join() === '0,2' && p.voted === 2 && p.voters >= 13 && !p.closed && p.who.length === 2 && p.who.every((w) => w.opt === 1) && p.mine.length === 0, `los resultados: 0 y 2, con nombres, y lo mío (${JSON.stringify(p)})`);
  r = await as(X, 'select public.polls_of($1) j', [TC]); ok(!r.error && J(r.rows[0].j).length === 0, 'desde otra mesa no se ven');
  r = await as(B, 'select count(*)::int c from public.poll_votes where poll_id = $1', [P1]); ok(r.rows[0].c === 0, 'los votos ajenos no se leen de la tabla (solo por polls_of)');
  r = await as(A, 'select public.poll_close($1) j', [P1]); ok(!r.error, 'el admin la cierra');
  r = await as(C, 'select public.poll_vote($1, array[0]) j', [P1]); ok(!!r.error && /CLOSED/.test(r.error), 'cerrada, no se vota más');
  // anónima y de varias opciones; en un grupo, termina cuando votaron todos
  R = await rid(A, 'select public.chat_create($1, $2::uuid[])::text j', ['Encuestados', [B]]);
  const GP = R;
  R = await rpc(A, "select public.poll_create($1, '¿Qué días?', array['Lunes', 'Martes', 'Jueves'], true, true, null, true, false) j", [GP]);
  const P2 = R.id; ok(!R.error && R.ok, 'A arma una anónima, de varias opciones, que termina cuando votan todos');
  r = await as(M, 'select public.poll_vote($1, array[0]) j', [P2]); ok(!!r.error, 'alguien que no está en el grupo no vota');
  R = await rpc(A, 'select public.poll_vote($1, array[0, 2]) j', [P2]); ok(!R.error, 'A vota dos opciones');
  p = (await rpc(B, 'select public.polls_of($1) j', [GP])).find((x) => x.id === P2);
  ok(p.counts.join() === '1,0,1' && p.who === null && p.voters === 2 && p.voted === 1 && !p.closed, `anónima: números sin nombres, y todavía falta uno (${JSON.stringify(p)})`);
  R = await rpc(B, 'select public.poll_vote($1, array[1]) j', [P2]);
  p = (await rpc(B, 'select public.polls_of($1) j', [GP])).find((x) => x.id === P2);
  ok(p.closed && p.closed_at && p.counts.join() === '1,1,1' && p.mine.join() === '1', 'votó el último: termina sola');
  r = await as(B, 'select public.poll_close($1) j', [P2]); ok(!!r.error && /quien la arm/.test(r.error), 'un agente no cierra la de otro (solo quien la armó, el team leader o un admin)');
  // con /vitalis: el mensaje lo escribe Vitalis, la encuesta es del que la pidió
  R = await rpc(B, "select public.poll_create($1, '¿Mate?', array['Sí', 'No'], false, false, null, false, true) j", [TC]);
  r = await db.query('select user_id from public.messages where id = $1', [R.message]);
  ok(!R.error && r.rows[0].user_id === bot && (await db.query('select user_id from public.polls where id = $1', [R.id])).rows[0].user_id === B, 'por /vitalis, el mensaje es de Vitalis y la encuesta de quien la pidió');
  r = await as(B, "insert into public.messages (chat_id, body) values ($1, '[poll:' || $2 || '] trucha') returning id", [TC, P1]);
  ok(!!r.error && /POLL/.test(r.error), 'un [poll:] a mano no entra');
  await db.query('delete from public.polls where id in ($1, $2, $3)', [P1, P2, R.id]);
  await db.query("delete from public.messages where body like '[poll:%'");
}

// ---------- privacidad: cuándo se tapa Vitalis y cuándo el chat pide el PIN ----------
{
  let q = await as(B, 'select idle_min, chat_lock_min from public.teams');
  ok(q.rows[0].idle_min === 15 && q.rows[0].chat_lock_min === 10, 'arranca en 15 min sin uso y 10 min sin mirar el chat');
  let R = await rpc(B, 'select public.set_locks(20, 5) j');
  ok(!!R.error, 'un agente no lo cambia');
  R = await rpc(M, 'select public.set_locks(20, 5) j');
  ok(!!R.error, 'el team leader tampoco (solo el administrador)');
  R = await rpc(A, 'select public.set_locks(2, 5) j');
  ok(!!R.error, 'menos de 5 minutos no');
  R = await rpc(A, 'select public.set_locks(20, 5) j');
  q = await as(B, 'select idle_min, chat_lock_min from public.teams');
  ok(R.ok && q.rows[0].idle_min === 20 && q.rows[0].chat_lock_min === 5, 'el administrador lo cambia y la mesa lo ve');
  await rpc(A, 'select public.set_locks(15, 10) j');
}

// ---------- Knowledgebase: quién escribe, quién lee, la ruta del nuevo ----------
{
  let r = await as(B, "insert into public.kb_articles (topic, title, blocks, published) values ('crm', 'x', '[]', true) returning id");
  ok(!!r.error || r.rows.length === 0, 'un agente no escribe en el Knowledgebase');
  r = await as(M, "insert into public.kb_articles (topic, title, summary, blocks, published, ruta) values ('crm', 'Cómo abrir el CRM', 'Lo básico', '[{\"t\":\"text\",\"md\":\"Hola **mundo**\"}]', true, 1) returning id");
  ok(!r.error && r.rows.length === 1, 'el team leader publica un artículo');
  const K1 = r.rows[0].id;
  r = await as(M, "insert into public.kb_articles (topic, title, blocks, published) values ('crm', 'Borrador', '[]', false) returning id");
  const KD = r.rows[0].id;
  r = await as(B, 'select id, title from public.kb_articles order by title');
  ok(r.rows.length === 1 && r.rows[0].id === K1, 'el agente ve lo publicado de su mesa, no el borrador');
  r = await as(M, 'select id from public.kb_articles');
  ok(r.rows.length === 2, 'el que escribe ve también los borradores');
  r = await as(M, `update public.kb_articles set bk = '[{"t":"banco","n":"Bancolombia","c":"Colombia"},{"t":"metodo","n":"Nequi","c":""}]' where id = $1 returning bk`, [K1]);
  ok(!r.error && r.rows.length === 1 && r.rows[0].bk.length === 2, 'el team leader asocia la guía a un banco y a un método de pago');
  r = await as(M, `update public.kb_articles set bk = '{"t":"banco"}' where id = $1 returning id`, [K1]);
  ok(!!r.error, 'la lista de banking tiene que ser una lista');
  r = await as(B, `update public.kb_articles set bk = '[]' where id = $1 returning id`, [K1]);
  ok(!!r.error || r.rows.length === 0, 'un agente no cambia la asociación');
  r = await as(B, 'update public.profiles set kb_editor = true where id = $1 returning id', [B]);
  ok(!r.error && r.rows.length === 1, '(un perfil se edita a sí mismo…)');
  r = await as(B, 'select public.kb_editor() e');
  ok(r.rows[0].e === true, 'con kb_editor, el agente puede escribir');
  r = await as(B, "insert into public.kb_articles (topic, title, blocks, published) values ('vitalis', 'De un agente', '[]', true) returning id");
  ok(!r.error && r.rows.length === 1, 'y publica');
  await as(A, 'update public.profiles set kb_editor = false where id = $1', [B]);
  r = await as(B, "insert into public.kb_articles (topic, title, blocks, published) values ('vitalis', 'Otro', '[]', true) returning id");
  ok(!!r.error || r.rows.length === 0, 'el admin le saca el permiso y no escribe más');
  r = await as(B, 'insert into public.kb_files (article_id, mime, data) values ($1, $2, $3) returning id', [K1, 'image/webp', 'AAAA']);
  ok(!!r.error || r.rows.length === 0, 'tampoco sube fotos');
  r = await as(M, 'insert into public.kb_files (article_id, mime, data) values ($1, $2, $3) returning id', [K1, 'image/webp', 'AAAA']);
  ok(!r.error && r.rows.length === 1, 'el team leader sube una foto al artículo');
  r = await as(B, 'select id from public.kb_files');
  ok(r.rows.length === 1, 'la mesa la ve');
  r = await as(B, 'insert into public.kb_reads (user_id, article_id) values ($1, $2) returning read_at', [B, K1]);
  ok(!r.error && r.rows.length === 1, 'B marca "Lo leí"');
  r = await as(C, 'insert into public.kb_reads (user_id, article_id) values ($1, $2) returning read_at', [B, K1]);
  ok(!!r.error || r.rows.length === 0, 'nadie marca por otro');
  const AG2 = (await db.query("select id from public.profiles where role = 'agent' and active and team_id = (select team_id from public.profiles where id = $1) and id <> $1 limit 1", [B])).rows[0].id;
  r = await as(AG2, 'select * from public.kb_reads');
  ok(r.rows.length === 0, 'un agente no ve lo que leyeron los demás');
  r = await as(M, 'select user_id from public.kb_reads');
  ok(r.rows.length === 1 && r.rows[0].user_id === B, 'el team leader ve quién va por dónde');
  r = await as(B, 'insert into public.kb_votes (user_id, article_id, ok) values ($1, $2, false) returning ok', [B, K1]);
  ok(!r.error, 'B dice que no le quedó claro');
  const st = await rpc(M, 'select public.kb_stats() j');
  ok(Array.isArray(st) && st.find((x) => x.id === K1).no === 1 && st.find((x) => x.id === K1).reads === 1, 'el team leader ve las cuentas por artículo');
  ok((await rpc(B, 'select public.kb_stats() j')).length === 0, 'el agente no');
  // global: lo ven las otras mesas
  r = await as(A, "insert into public.kb_articles (topic, title, blocks, published, global) values ('reglas', 'Para todas las mesas', '[]', true, true) returning id");
  const KG = r.rows[0].id;
  const L2 = (await db.query("select id from public.profiles where name = 'Lider Dos'")).rows[0].id;
  r = await as(L2, 'select id from public.kb_articles');
  ok(r.rows.length === 1 && r.rows[0].id === KG, 'la otra mesa ve solo el artículo global');
  r = await as(L2, 'update public.kb_articles set title = $1 where id = $2 returning id', ['x', KG]);
  ok(!!r.error || r.rows.length === 0, 'pero no lo edita');
  await as(M, 'delete from public.kb_articles where id = $1', [KD]);
}

// ---------- legalizar editable (1/12/2026): lo leen todos, lo editan admin y team leader ----------
{
  let r = await as(B, "select public.legal_set('Chile', '{\"poi\":[],\"por\":[]}'::jsonb) j");
  ok(!!r.error && /admin o el team leader/.test(r.error), 'un agente no edita legalizar');
  r = await as(M, "select public.legal_set('Chile', '{\"poi\":[[\"ci\",\"Cédula\",\"ok\",\"\"]],\"por\":[]}'::jsonb) j");
  ok(!r.error, 'el team leader edita un país');
  r = await as(M, "select public.legal_set('Chile', '{\"poi\":[[\"ci\",\"Cédula chilena\",\"ok\",\"\"]],\"por\":[]}'::jsonb) j");
  r = await as(B, 'select pais, data from public.legal_info');
  ok(r.rows.length === 1 && r.rows[0].data.poi[0][1] === 'Cédula chilena', 'el agente lo lee (la última versión)');
  r = await as(B, "update public.legal_info set data = '{}'::jsonb returning pais");
  ok(!!r.error || r.rows.length === 0, 'nadie lo cambia sin la función');
  r = await as(B, 'select * from public.legal_info_log');
  ok(!!r.error || r.rows.length === 0, 'el historial no se lee desde la app');
  ok((await db.query("select count(*)::int c from public.legal_info_log where pais = 'Chile'")).rows[0].c === 1, 'la versión anterior queda en el historial');
  r = await as(M, "select public.legal_set('Chile', '[1,2]'::jsonb) j");
  ok(!!r.error, 'los datos tienen que ser un objeto');
  r = await as(M, "select public.legal_set('Chile', null) j");
  r = await as(B, 'select pais from public.legal_info');
  ok(!r.error && r.rows.length === 0, 'volver a lo original borra lo editado');
}

// ---------- permisos de funciones (1/12/2026) ----------
r = await as(null, 'select public.chat_since() t');
ok(!!r.error, 'sin sesión no se puede usar chat_since');
r = await as(B, 'select public.chat_since() t');
ok(!r.error, 'con sesión sí (la usan las reglas del chat)');
r = await as(A, 'select public.sales_mesa_guard()');
ok(!!r.error, 'nadie llama directo a sales_mesa_guard (es de un trigger)');

// ---------- el análisis de la semana (1/12/2026) ----------
{
  const W = "(date_trunc('week', current_date)::date - 7)";
  const X = (await db.query("select id from public.profiles where role = 'agent' and active and not bot and id <> $1 and team_id = (select team_id from public.profiles where id = $1) limit 1", [B])).rows[0].id;
  const items = JSON.stringify([{ uid: B, txt: 'tu semana: hola' }, { uid: M, txt: 'no soy agente' }, { lead: true, txt: 'Alfonso: hola' }]);
  r = await as(B, `select public.week_send(${W}, $1::jsonb) j`, [items]);
  ok(!!r.error, 'un agente no manda el análisis');
  r = await as(M, `select public.week_send(${W}, $1::jsonb) j`, [items]);
  ok(!r.error && r.rows[0].j.n >= 2, 'el team leader lo manda: al agente el suyo y a team leaders y admins el de todos');
  r = await as(M, `select public.week_send(${W}, $1::jsonb) j`, [items]);
  ok(!r.error && r.rows[0].j.dup === true, 'una sola vez por semana');
  r = await as(B, "select m.body from public.messages m join public.chats c on c.id = m.chat_id where c.kind = 'dm' and m.body like 'tu semana%'");
  ok(!r.error && r.rows.length === 1, 'al agente le llega por privado, de Vitalis');
  r = await as(B, "select m.body from public.messages m where m.body like 'Alfonso:%'");
  ok(!r.error && r.rows.length === 0, 'el agente no ve el de agente por agente');
  r = await as(X, "select m.body from public.messages m where m.body like 'tu semana%' or m.body like 'Alfonso:%'");
  ok(!r.error && r.rows.length === 0, 'otro agente no lo ve');
  r = await as(M, "select count(*)::int c from public.messages m where m.body like 'Alfonso:%'");
  ok(r.rows[0].c === 1, 'el team leader recibe el de agente por agente');
  ok((await db.query("select count(*)::int c from public.messages m where m.body = 'no soy agente'")).rows[0].c === 0, 'solo a agentes de la mesa');
  r = await as(M, `select public.week_send(current_date + 7, '[]'::jsonb) j`);
  ok(!!r.error, 'no se manda una semana que no empezó');
  r = await as(M, 'select * from public.week_reports');
  ok(!!r.error || r.rows.length === 0, 'el registro de envíos no se lee desde la app');
  const many = JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ lead: true, txt: 'agente ' + i + ': hola' })));
  r = await as(M, `select public.week_send(${W} - 7, $1::jsonb) j`, [many]);
  ok(!r.error && r.rows[0].j.n >= 20, `Vitalis no tiene freno: manda decenas de privados juntos (2/12/2026) ${r.error || ''}`);
  await db.query("delete from public.messages where body like 'agente %: hola'");
}

// ---------- la previa y el coaching (2/12/2026) ----------
{
  const X2 = (await db.query("select id from public.profiles where role = 'agent' and active and not bot and id <> $1 and team_id = (select team_id from public.profiles where id = $1) limit 1", [B])).rows[0].id;
  r = await as(B, "select public.previa_send(current_date, 'la previa · hoy') j");
  ok(!!r.error, 'un agente no manda la previa');
  r = await as(M, "select public.previa_send(current_date, 'la previa · hoy') j");
  ok(!r.error && !!r.rows[0].j.msg, `el team leader la manda ${r.error || ''}`);
  r = await as(M, "select public.previa_send(current_date, 'la previa · otra') j");
  ok(!r.error && r.rows[0].j.dup === true, 'una sola por día');
  r = await as(B, "select m.body, p.bot from public.messages m join public.chats c on c.id = m.chat_id join public.profiles p on p.id = m.user_id where c.kind = 'team' and m.body like 'la previa%'");
  ok(!r.error && r.rows.length === 1 && r.rows[0].bot, 'sale en Toda la mesa, de Vitalis');
  r = await as(M, `select public.previa_send(current_date + 1, 'la previa · mañana', '{"mes":{"n":5,"T":90}}'::jsonb) j`);
  r = await as(B, 'select date, body, data from public.previas order by date');
  ok(!r.error && r.rows.length === 2 && /la previa/.test(r.rows[0].body) && r.rows[1].data && r.rows[1].data.mes.T === 90, 'la mesa la lee, con los datos de la tarjeta');
  r = await as(X, 'select * from public.previas');
  ok(!r.error && r.rows.length === 0, 'otra mesa no');
  // el cierre de Almendra en Toda la mesa (14/12/2026)
  r = await as(B, "select public.almendra_cierre_send(current_date, 'almendra · cierre') j");
  ok(!!r.error, 'un agente no manda el cierre de Almendra');
  r = await as(M, "select public.almendra_cierre_send(current_date, 'almendra · cierre de hoy') j");
  ok(!r.error && !!r.rows[0].j.msg, `el team leader manda el cierre de Almendra ${r.error || ''}`);
  r = await as(M, "select public.almendra_cierre_send(current_date, 'almendra · otro') j");
  ok(!r.error && r.rows[0].j.dup === true, 'un cierre de Almendra por día');
  r = await as(B, "select m.body, p.bot from public.messages m join public.chats c on c.id = m.chat_id join public.profiles p on p.id = m.user_id where c.kind = 'team' and m.body like 'almendra ·%'");
  ok(!r.error && r.rows.length === 1 && r.rows[0].bot, 'el cierre sale en Toda la mesa, de Vitalis');
  r = await as(B, 'select date, body from public.almendra_cierres');
  ok(!r.error && r.rows.length === 1, 'la mesa lee los cierres de Almendra');
  r = await as(X, 'select * from public.almendra_cierres');
  ok(!r.error && r.rows.length === 0, 'otra mesa no lee los cierres de Almendra');
  const W = "(date_trunc('week', current_date)::date - 7)";
  r = await as(B, `select public.coaching_set(${W}, $1, 'speed', null, 'tardaste 9 min', 'pasarlo a Talking') j`, [B]);
  ok(!!r.error, 'un agente no anota coaching');
  r = await as(M, `select public.coaching_set(${W}, $1, 'speed', null, 'tardaste 9 min en gestionar el new', 'pasarlo a Talking apenas llega') j`, [B]);
  ok(!r.error && r.rows[0].j.new === true, `el team leader anota el coaching ${r.error || ''}`);
  r = await as(B, "select m.body from public.messages m join public.chats c on c.id = m.chat_id where c.kind = 'dm' and m.body like 'lo que charlaste con Matias%'");
  ok(!r.error && r.rows.length === 1 && /pasarlo a Talking/.test(r.rows[0].body), 'al agente le llega por privado lo que acordaron');
  r = await as(M, `select public.coaching_set(${W}, $1, 'speed', null, 'tardaste 9 min', 'otra cosa') j`, [B]);
  ok(!r.error && r.rows[0].j.new === false && (await db.query("select count(*)::int c from public.messages where body like 'lo que charlaste con Matias%'")).rows[0].c === 1, 'editarlo no le vuelve a escribir');
  r = await as(B, 'select user_id, acuerdo from public.coaching');
  ok(!r.error && r.rows.length === 1 && r.rows[0].acuerdo === 'otra cosa', 'el agente ve el suyo');
  r = await as(X2, 'select * from public.coaching');
  ok(!r.error && r.rows.length === 0, 'otro agente no');
  r = await as(M, `select public.coaching_set(${W}, $1, 'otro', null, 'x', null) j`, [M]);
  ok(!!r.error, 'solo con agentes de la mesa');
  r = await as(M, `select public.coaching_set(current_date + 7, $1, 'otro', null, 'x', null) j`, [B]);
  ok(!!r.error, 'no una semana que no empezó');
  r = await as(M, `select public.coaching_set(${W}, $1, 'speed', null, '', null) j`, [B]);
  ok(!r.error && r.rows[0].j.deleted === true && (await db.query('select count(*)::int c from public.coaching')).rows[0].c === 0, 'sin punto se borra');
  await db.query("delete from public.messages where body like 'la previa%' or body like 'lo que charlaste%'"); await db.query('delete from public.previas');
}

// ---------- descuentos de la jornada (el dueño, 4/12/2026) ----------
{
  const T0 = Date.parse((await db.query('select now() t')).rows[0].t), ts = (m) => `'${new Date(T0 - m * 6e4).toISOString()}'::timestamptz`;
  const IV = (a, b) => `${ts(a)}, ${ts(b)}`;
  const Y = (await db.query("select id from public.profiles where role = 'agent' and active and not bot and id <> $1 and team_id = (select team_id from public.profiles where id = $1) order by name limit 1", [B])).rows[0].id;
  r = await as(B, `select public.ded_add(array[$1]::uuid[], ${IV(40, 12)}, 'reunion', 'lo contestó al volver') j`, [B]);
  ok(!r.error && r.rows[0].j.n === 1, `el agente se anota una reunión al volver ${r.error || ''}`);
  r = await as(B, `select public.ded_add(array[$1]::uuid[], ${IV(40, 12)}, 'reunion') j`, [C]);
  ok(!!r.error && /FORBIDDEN/.test(r.error), 'pero no a otro');
  r = await as(B, `select public.ded_add(array[$1]::uuid[], ${IV(90, 60)}, 'permiso') j`, [B]);
  ok(!!r.error, 'ni un permiso (lo da el team leader)');
  r = await as(M, `select public.ded_add(array[$1, $2, $3]::uuid[], ${IV(150, 120)}, 'capacitacion', 'producto nuevo') j`, [B, Y, X]);
  ok(!r.error && r.rows[0].j.n === 2, `el team leader descuenta a varios de la mesa (el de otra mesa no) ${r.error || JSON.stringify(r.rows && r.rows[0].j)}`);
  r = await as(M, `select public.ded_add(array[$1]::uuid[], ${IV(150, 120)}, 'capacitacion') j`, [B]);
  ok(!r.error && r.rows[0].j.n === 0, 'el mismo tramo dos veces no se repite');
  r = await as(M, `select public.ded_add(array[$1]::uuid[], now() - interval '5 days', now() - interval '5 days' + interval '30 minutes', 'reunion') j`, [B]);
  ok(!!r.error, 'solo de hoy (y los días de antes que todavía se guardan)');
  r = await as(M, `select public.ded_add(array[$1]::uuid[], now(), now() + interval '11 hours', 'otro') j`, [B]);
  ok(!!r.error, 'no más de 10 horas');
  r = await as(M, `select public.ded_add(array[$1]::uuid[], now(), now() - interval '1 minute', 'otro') j`, [B]);
  ok(!!r.error, 'el horario tiene que cerrar');
  r = await as(B, 'select kind, added_by from public.jornada_ded order by s');
  ok(!r.error && r.rows.length === 2 && r.rows[0].kind === 'capacitacion' && r.rows[1].added_by === B, 'el agente ve lo suyo');
  r = await as(Y, 'select kind from public.jornada_ded');
  ok(!r.error && r.rows.length === 1, 'otro agente, solo lo suyo ' + (r.error || JSON.stringify(r.rows)));
  r = await as(M, 'select user_id from public.jornada_ded');
  ok(!r.error && r.rows.length === 3, 'el team leader, toda la mesa');
  r = await as(X, 'select * from public.jornada_ded');
  ok(!r.error && r.rows.length === 0, 'otra mesa, nada');
  r = await as(B, 'insert into public.jornada_ded (team_id, user_id, s, e, kind) select team_id, id, now() - interval \'1 hour\', now(), \'reunion\' from public.profiles where id = $1', [B]);
  ok(!!r.error, 'nadie escribe directo');
  const cap = (await db.query("select id from public.jornada_ded where user_id = $1 and kind = 'capacitacion'", [B])).rows[0].id;
  const reu = (await db.query("select id from public.jornada_ded where user_id = $1 and kind = 'reunion'", [B])).rows[0].id;
  r = await as(B, 'select public.ded_del($1) j', [cap]);
  ok(!!r.error && /FORBIDDEN/.test(r.error), 'el agente no quita lo que le puso el team leader ' + r.error);
  r = await as(B, 'select public.ded_del($1) j', [reu]);
  ok(!r.error, 'sí lo que marcó él');
  r = await as(M, 'select public.ded_del($1) j', [cap]);
  ok(!r.error && (await db.query('select count(*)::int c from public.jornada_ded where user_id = $1', [B])).rows[0].c === 0, 'el team leader quita cualquiera');
  R = await rpc(B, 'select public.rmo_save($1::jsonb) j', [JSON.stringify([{ n: 90, talk: 600000, dead: 600000, req: 233, q: 1, open: true, ded: 1800000 }])]);
  r = await as(B, 'select ded_ms, req from public.rmo_days where user_id = $1 and date = current_date', [B]);
  ok(R && R.n === 1 && r.rows[0].ded_ms === 1800000 && r.rows[0].req === 233, 'el RMO del día guarda lo descontado');
  await db.query('delete from public.jornada_ded');
}

// ---------- borrar grupos (el admin, para todos) y privados (cada uno para sí) (el dueño, 4/12/2026) ----------
{
  const Y = (await db.query("select id from public.profiles where role = 'agent' and active and not bot and id <> $1 and team_id = (select team_id from public.profiles where id = $1) order by name limit 1", [B])).rows[0].id;
  const g = await rid(B, 'select public.chat_create($1, $2::uuid[])::text j', ['Para borrar', [Y, A]]);
  ok(typeof g === 'string', 'B arma un grupo con Y y el admin');
  await say(B, g, 'mensaje del grupo que se va a borrar');
  r = await as(B, 'select public.chat_delete($1) j', [g]);
  ok(!!r.error && /FORBIDDEN/.test(r.error), 'un agente no borra un grupo (ni el que armó)');
  r = await as(M, 'select public.chat_delete($1) j', [g]);
  ok(!!r.error && /FORBIDDEN/.test(r.error), 'el team leader tampoco: los borra el admin');
  const tc = (await db.query("select id from public.chats where kind = 'team' and team_id = (select team_id from public.profiles where id = $1)", [A])).rows[0].id;
  r = await as(A, 'select public.chat_delete($1) j', [tc]);
  ok(!!r.error, '"Toda la mesa" no se borra');
  const d = await rid(B, 'select public.chat_dm($1)::text j', [Y]);
  r = await as(A, 'select public.chat_delete($1) j', [d]);
  ok(!!r.error, 'un privado no se borra para todos');
  r = await as(A, 'select public.chat_delete($1) j', [g]);
  ok(!r.error && (await db.query('select count(*)::int c from public.chats where id = $1', [g])).rows[0].c === 0
    && (await db.query('select count(*)::int c from public.messages where chat_id = $1', [g])).rows[0].c === 0, 'el admin borra el grupo para todos, con sus mensajes');
  await say(B, d, 'hola Y');
  r = await as(B, 'select public.chat_clear($1) j', [d]);
  ok(!r.error, 'B borra el privado con Y');
  r = await as(B, 'select user_id, cleared_at from public.chat_members where chat_id = $1', [d]);
  ok(!r.error && r.rows.find(x => x.user_id === B).cleared_at && !r.rows.find(x => x.user_id === Y).cleared_at && (await db.query('select count(*)::int c from public.messages where chat_id = $1', [d])).rows[0].c >= 1,
    'solo para B: a Y le queda igual y los mensajes siguen');
  r = await as(B, 'select public.chat_clear($1) j', [tc]);
  ok(!!r.error, '"Toda la mesa" no se borra para uno');
  r = await as(M, 'select public.chat_clear($1) j', [d]);
  ok(!!r.error, 'quien no está en el privado no lo borra');
}

// ---------- leads exactos: la lista completa de leads de la mesa (el dueño, 9/12/2026) ----------
{
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });
  const d1 = day(-1), d0 = day(0);
  const cl = async (id) => (await db.query('select crm_agent, first_agent, status_group, left_new_at is not null salio, gone_at is not null ido, ros_miss, ros_at is not null ros, reg, country from public.crm_clients where client_id = $1', [id])).rows[0];
  const put = (u, pass, part, rows) => rpc(u, 'select public.roster_put($1, $2, $3::jsonb) j', [pass, part, JSON.stringify(rows)]);
  const fin = (u, pass, info) => rpc(u, 'select public.roster_fin($1, $2::jsonb) j', [pass, JSON.stringify(info)]);
  const row = (id, agent, status, extra = {}) => ({ id, agent, status, reg: d1 + ' 10:00', country: 'Chile', camp: 'Google ES', aff: '108887', ...extra });
  // lo que Vitalis ya tenía: uno visto sin agente (la pestaña del agente no tiene Sales Rep), uno en Talking, uno en New ahora, uno con venta y uno que se fue de la mesa
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '970001', status: 'New', reg: d1 + ' 10:00' }, { id: '970002', status: 'Talking', agent: 'Arlette Ga', reg: d1 + ' 10:05' },
    { id: '970003', status: 'New', agent: 'Arlette Ga', reg: d0 + ' 09:10' }, { id: '970004', status: 'New', agent: 'Mateo He', reg: d1 + ' 11:00' }, { id: '970008', status: 'New', agent: 'Mateo He', reg: d1 + ' 12:00' }])]);
  await rpc(B, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '970001', gone: 1 }, { id: '970004', gone: 1 }, { id: '970008', gone: 1 }])]);
  await db.query("update public.crm_clients set first_seen = now() - interval '2 hours' where client_id like '9700__'");
  r = await as(B, "insert into public.sales (date, client_id, amount, brand) values ($1, '970004', 100, 'Novara Markets')", [d1]);
  ok(!r.error, `una venta de la mesa (${r.error || ''})`);
  R = await put(B, 'pase-0001', 0, []);
  ok(/team leader/.test(String(R.error || '')), 'un agente no manda la lista de leads');
  R = await put(M, 'x', 0, []);
  ok(!!R.error, 'una lectura mal armada no entra');
  // la primera lectura: 970001 ahora es de Alfonso, 970002 pasó a Matías y ya no está en Talking, 970005 nadie lo había visto, 970006 sigue en New (lo trae la pestaña de news), 970007 lo tiene alguien de afuera
  R = await put(M, 'pase-0001', 0, [row('970001', 'Mateo He', 'No Answer'), row('970002', 'Matias Me', 'Call Again'), row('970005', 'Sofia Ar', 'Not Interested', { reg: d1 + ' 11:30', country: 'Colombia' }),
    row('970006', 'Arlette Ga', 'New', { reg: d0 + ' 09:00' }), row('970007', 'Lorena Lo', 'NA - DAY2'), row('970009', 'Arlette Ga', '', { reg: d1 + ' 09:00' }), { id: '', agent: 'x' }, row('970010', 'Arlette Ga', 'No Answer', { reg: 'ayer' })]);
  ok(R.ok, 'el team leader manda una parte');
  R = await fin(M, 'pase-0001', { parts: 2, from: d1, full: true });
  ok(R.ok === false && R.why === 'incompleto', 'si falta una parte, la lectura no se toma');
  ok((await cl('970001')).crm_agent === null && (await db.query('select count(*)::int c from public.crm_roster_in')).rows[0].c === 0, 'y no cambia nada (ni queda guardada)');
  await put(M, 'pase-0002', 0, [row('970001', 'Mateo He', 'No Answer'), row('970002', 'Matias Me', 'Call Again')]);
  await put(M, 'pase-0002', 1, [row('970005', 'Sofia Ar', 'Not Interested', { reg: d1 + ' 11:30', country: 'Colombia' }), row('970006', 'Arlette Ga', 'New', { reg: d0 + ' 09:00' }), row('970007', 'Lorena Lo', 'NA - DAY2'),
    row('970009', 'Arlette Ga', '', { reg: d1 + ' 09:00' }), { id: '', agent: 'x' }, row('970010', 'Arlette Ga', 'No Answer', { reg: 'ayer' })]);
  R = await fin(M, 'pase-0002', { parts: 2, from: d1, full: true, total: 6, pages: 2, brand: 'Novara Markets' });
  ok(R.ok && R.n === 6 && R.new === 2 && R.ajenos === 1, `la lectura completa entra (${JSON.stringify(R)})`);
  let c = await cl('970001');
  ok(c.crm_agent === 'Mateo He' && c.first_agent === 'Mateo He' && c.ros && !c.ido, 'el que se vio sin agente ahora tiene el del CRM');
  c = await cl('970002');
  ok(c.crm_agent === 'Matias Me' && c.salio && c.first_agent === 'Arlette Ga', 'el agente es el que dice el CRM ahora (lo pasaron al team leader), y como ya tiene otro status dejó de ser new; el primero que lo llamó queda');
  c = await cl('970005');
  ok(c && c.crm_agent === 'Sofia Ar' && c.status_group === 'new' && c.salio && c.country === 'Colombia' && c.reg === d1 + ' 11:30', 'el lead que nadie vio en New entra como "dejó de ser new"');
  ok(!(await cl('970006')), 'el que sigue en New no entra por acá: lo trae la pestaña de news, con su aviso');
  ok(!(await cl('970009')) && !(await cl('970010')), 'sin status o sin fecha de registro, no entra');
  ok((await cl('970007')).crm_agent === 'Lorena Lo', 'uno de la lista con un agente que no conocemos cuenta para la mesa');
  c = await cl('970003');
  ok(!c.ido && c.ros_miss === 0, 'el que está en New ahora no se toca aunque no esté en la lista');
  ok((await cl('970008')).ros_miss === 1 && !(await cl('970008')).ido && (await cl('970004')).ros_miss === 0, 'el que falta queda marcado una vez (todavía cuenta); el que tiene una venta de la mesa, nunca');
  r = await as(B, 'select at is not null ok, from_day, since, n, total, pages, problem, full_at is not null full from public.crm_roster_state');
  ok(r.rows.length === 1 && r.rows[0].ok && r.rows[0].from_day === d1 && r.rows[0].total === 6 && r.rows[0].full && r.rows[0].problem === '' && r.rows[0].n >= 6, `la mesa ve cómo le fue a la lectura (${JSON.stringify(r.rows[0])})`);
  r = await as(B, 'select * from public.crm_roster_in'); ok(!!r.error || r.rows.length === 0, 'las partes no se leen directo');
  r = await as(X, 'select * from public.crm_roster_state'); ok(!r.error && r.rows.length === 0, 'otra mesa no ve la lectura');
  // la segunda lectura sin 970008: ya no es de la mesa. Verlo de nuevo en otra pestaña no lo trae de vuelta; la lista sí
  const base = [row('970001', 'Mateo He', 'No Answer'), row('970002', 'Matias Me', 'Call Again'), row('970005', 'Sofia Ar', 'Not Interested'), row('970007', 'Lorena Lo', 'NA - DAY2')];
  await put(M, 'pase-0003', 0, base); R = await fin(M, 'pase-0003', { parts: 1, from: d0 }); // una lectura corta (solo de hoy) no juzga a los de ayer
  ok(R.ok && (await cl('970008')).ros_miss === 1, 'una lectura de hoy no da por ido a uno de ayer');
  await put(M, 'pase-0004', 0, base); R = await fin(M, 'pase-0004', { parts: 1, from: d1 });
  c = await cl('970008');
  ok(R.ok && R.gone === 1 && c.ido, `a la segunda lectura seguida sin estar, ya no es de la mesa (${JSON.stringify(R)})`);
  await rpc(M, 'select public.crm_seen($1::jsonb) j', [JSON.stringify([{ id: '970008', ftd: d0 + ' 10:00', agent: 'Lorena Lo' }])]);
  ok((await cl('970008')).ido, 'que deposite en otra mesa no lo trae de vuelta');
  await put(M, 'pase-0005', 0, [...base, row('970008', 'Mateo He', 'Call Again', { reg: d1 + ' 12:00' })]); R = await fin(M, 'pase-0005', { parts: 1, from: d1 });
  c = await cl('970008');
  ok(R.ok && !c.ido && c.ros_miss === 0 && c.crm_agent === 'Mateo He', 'si vuelve a la lista, vuelve a contar');
  // una lista sin el filtro de la mesa (clientes de todo el piso) no se toma
  await put(M, 'pase-0006', 0, [...base, ...Array.from({ length: 8 }, (_, i) => row('9701' + i, 'Otro Ag', 'No Answer'))]); R = await fin(M, 'pase-0006', { parts: 1, from: d1 });
  ok(R.ok === false && R.why === 'filtro' && !(await cl('97010')), `una lista llena de agentes de afuera perdió el filtro de la mesa (${JSON.stringify(R)})`);
  r = await as(B, 'select problem, fails, at is not null ok from public.crm_roster_state');
  ok(r.rows[0].problem === 'filtro' && r.rows[0].fails === 1 && r.rows[0].ok, 'queda anotado el problema, sin perder la última buena');
  // si de golpe falta más de la mitad, la lista perdió algo: no se da por ido a nadie (salvo que pase tres veces seguidas)
  await db.query(`insert into public.crm_clients (team_id, brand, client_id, reg, status, status_group, left_new_at, first_seen)
    select (select team_id from public.profiles where id = $1), 'Novara Markets', '9702' || g, $2, 'New', 'new', now(), now() - interval '3 hours' from generate_series(10, 59) g`, [M, d1 + ' 13:00']);
  await put(M, 'pase-0007', 0, base); R = await fin(M, 'pase-0007', { parts: 1, from: d1 });
  ok(R.ok === false && R.why === 'faltan' && (await cl('970210')).ros_miss === 0, `falta más de la mitad: no se toca nada (${JSON.stringify(R)})`);
  await put(M, 'pase-0008', 0, base); R = await fin(M, 'pase-0008', { parts: 1, from: d1 });
  ok(R.ok === false && R.why === 'faltan' && (await db.query('select fails from public.crm_roster_state')).rows[0].fails >= 2, 'y no se acepta sola por repetirse');
  await db.query("delete from public.crm_clients where client_id like '9702__'");
  // una lectura de hace rato ya no vale; la misma dos veces no hace nada; el que se dio por ido y después tuvo una venta de la mesa, vuelve
  await put(M, 'pase-0010', 0, base); R = await fin(M, 'pase-0010', { parts: 1, from: d1, at: new Date(Date.now() - 45 * 6e4).toISOString() });
  ok(R.ok === false && R.why === 'viejo', 'una lectura de hace 45 min no se toma');
  await db.query("update public.crm_clients set gone_at = now(), ros_miss = 2 where client_id = '970008'");
  await as(B, "insert into public.sales (date, client_id, amount, brand) values ($1, '970008', 100, 'Novara Markets')", [d1]);
  await put(M, 'pase-0011', 0, base); R = await fin(M, 'pase-0011', { parts: 1, from: d1, at: new Date().toISOString() });
  ok(R.ok && !(await cl('970008')).ido, 'el que se había dado por ido y después tuvo una venta de la mesa vuelve a contar');
  R = await fin(M, 'pase-0011', { parts: 1, from: d1 });
  ok(R.ok && R.dup && (await db.query('select problem from public.crm_roster_state')).rows[0].problem === '', 'si el cierre llega dos veces, la segunda no hace nada');
  // la estación: la vista de leads late con sus problemas
  const ts = new Date().toISOString();
  R = await rpc(M, 'select public.station_beat($1::jsonb) j', [JSON.stringify([{ vista: 'leads', ok: ts, try: ts, n: 925, total: 4100, problem: 'orden' }])]);
  r = await as(B, "select n, total, problem from public.station_state where vista = 'leads'");
  ok(R.n === 1 && r.rows[0].problem === 'orden' && r.rows[0].n === 925, 'la vista de leads de la estación guarda su estado');
  await rpc(M, "select public.station_beat('[]'::jsonb) j");
  r = await as(null, "select public.roster_fin('pase-0009', '{}'::jsonb)"); ok(!!r.error, 'sin sesión, nada');
  await db.query("delete from public.sales where client_id in ('970004', '970008')"); await db.query("delete from public.crm_clients where client_id like '9700__' or client_id like '9701_'"); await db.query('delete from public.crm_roster_state');
}

// ---------- amigo invisible (el dueño, 8/12/2026) ----------
{
  const team = (await db.query("select id from public.profiles where role = 'agent' and active and not bot and id <> $1 and team_id = (select team_id from public.profiles where id = $1) order by name limit 3", [B])).rows.map(x => x.id);
  const [Y1, Y2, Y3] = team;
  const st = (u) => rpc(u, 'select public.gift_state() j');
  R = await st(B);
  ok(R.ok && R.ev === null && R.org === false, 'sin armar: el agente no ve nada ni puede organizar');
  r = await as(B, 'select public.gift_open(1000, current_date + 15) j');
  ok(!!r.error && /FORBIDDEN/.test(r.error), 'un agente no lo arma');
  r = await as(M, "select public.gift_open(1000, current_date - 3) j");
  ok(!!r.error && /DAY/.test(r.error), 'el día de entrega no puede ser pasado');
  r = await as(M, 'select public.gift_open(1000, current_date + 15) j');
  ok(!r.error, `el team leader lo arma con monto y día ${r.error || ''}`);
  r = await as(M, 'select public.gift_open(1500, current_date + 15) j');
  ok(!r.error && (await db.query('select count(*)::int c, max(budget) b from public.gift_events')).rows[0].c === 1, 'cambiarlo no arma otro');
  R = await st(B);
  ok(R.ev && R.ev.budget === 1500 && !R.ev.drawn && R.joined === false && R.people.length === 0, 'el agente lo ve: monto, sin sortear, nadie anotado');
  r = await as(B, 'select public.gift_wishes($1::jsonb) j', [JSON.stringify([{ t: 'chocolate' }])]);
  ok(!!r.error && /JOIN/.test(r.error), 'sin anotarse no arma la lista');
  for (const u of [B, Y1]) await as(u, 'select public.gift_join(true) j');
  await as(Y2, 'select public.gift_join(true) j');
  r = await as(M, 'select public.gift_draw() j');
  ok(!!r.error && /FEW/.test(r.error), 'con 3 anotados no se sortea (a quien le regalás te diría quién te regala)');
  await as(Y3, 'select public.gift_join(true) j');
  r = await as(B, 'select public.gift_wishes($1::jsonb) j', [JSON.stringify([{ t: 'chocolate  amargo' }, { t: 'buzo talle M', url: 'https://tienda.com.uy/buzo?a=1' }, { t: '' }])]);
  ok(!r.error && J(r.rows[0].j).wishes.length === 2 && J(r.rows[0].j).wishes[0].t === 'chocolate amargo', `B arma su lista de deseos (sin renglones vacíos) ${r.error || ''}`);
  r = await as(B, 'select public.gift_wishes($1::jsonb) j', [JSON.stringify([{ t: 'x', url: 'javascript:alert(1)' }])]);
  ok(!!r.error && /URL/.test(r.error), 'un link que no es https no entra');
  r = await as(B, 'select public.gift_wishes($1::jsonb) j', [JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ t: 'cosa ' + i })))]);
  ok(!!r.error && /MAX/.test(r.error), 'hasta 10 deseos');
  R = await st(Y1);
  ok(R.people.length === 4 && R.people.find(p => p.uid === B).list === true && R.people.find(p => p.uid === Y2).list === false && !('wishes' in R.people[0]), 'la mesa ve quiénes se anotaron y si armaron su lista, no qué pidieron');
  ok(!JSON.stringify(R).includes('chocolate'), 'la lista de B no le llega a nadie antes del sorteo');
  for (const t of ['gift_people', 'gift_pairs', 'gift_msgs']) { r = await as(B, `select * from public.${t}`); ok(!!r.error || r.rows.length === 0, `nadie lee ${t} directo`); }
  r = await as(B, 'select * from public.gift_events'); ok(!r.error && r.rows.length === 1, 'el amigo invisible de la mesa se lee (para el tiempo real)');
  r = await as(B, 'select public.gift_draw() j');
  ok(!!r.error && /FORBIDDEN/.test(r.error), 'un agente no sortea');
  r = await as(M, 'select public.gift_draw() j');
  ok(!r.error && J(r.rows[0].j).n === 4, `el team leader sortea entre los 4 ${r.error || ''}`);
  const S = {}; for (const u of [B, Y1, Y2, Y3]) S[u] = await st(u);
  const to = Object.fromEntries(Object.entries(S).map(([u, x]) => [u, x.to && x.to.uid]));
  ok(Object.entries(to).every(([u, x]) => x && x !== u) && new Set(Object.values(to)).size === 4, 'a cada uno le toca otro, y a cada uno lo regala uno solo');
  ok(Object.entries(to).every(([u, x]) => to[x] !== u), 'nadie se regala de a dos (un solo círculo)');
  ok(Object.values(S).every(x => x.giver === true), 'cada uno sabe que alguien le regala');
  const gB = Object.keys(to).find(u => to[u] === B);
  ok(S[gB].to.wishes.length === 2 && S[gB].to.wishes[1].url === 'https://tienda.com.uy/buzo?a=1', 'quien le regala a B ve su lista de deseos');
  R = await st(M);
  ok(R.ev.drawn && R.to === null && R.from_msgs.length === 0 && !Object.values(to).some(x => JSON.stringify(R).includes(x) && !R.people.some(p => p.uid === x)), 'el organizador no ve las parejas');
  r = await as(M, 'select public.gift_join(true) j');
  ok(!!r.error && /DRAWN/.test(r.error), 'ya sorteado, no se anota nadie más');
  r = await as(gB, 'select public.gift_send(true, $1) j', ['¿sos más de dulce o de salado?']);
  ok(!r.error, `quien le regala a B le escribe ${r.error || ''}`);
  R = await st(B);
  ok(R.from_msgs.length === 1 && R.from_msgs[0].mine === false && Object.keys(R.from_msgs[0]).sort().join() === 'at,body,id,mine', 'B lo lee sin saber quién es');
  r = await as(B, 'select * from public.gift_nudge'); ok(!r.error && r.rows.length === 1 && r.rows[0].user_id === B, 'a B le llega el aviso en vivo');
  r = await as(gB, 'select * from public.gift_nudge'); ok(!r.error && r.rows.length === 0, 'el aviso de B no lo ve otro');
  r = await as(B, 'select public.gift_send(false, $1) j', ['dulce, siempre']);
  ok(!r.error, 'B le responde a quien le regala');
  R = await st(gB);
  ok(R.to_msgs.length === 2 && R.to_msgs[0].mine === true && R.to_msgs[1].mine === false && R.to_msgs[1].body === 'dulce, siempre', 'quien regala ve la conversación con B');
  R = await st(Y1 === gB ? Y2 : Y1);
  ok(!JSON.stringify(R).includes('dulce'), 'los demás no ven esa conversación');
  r = await as(M, 'select public.gift_send(true, $1) j', ['hola']);
  ok(!!r.error && /NOPAIR/.test(r.error), 'quien no está en el sorteo no escribe');
  r = await as(B, 'select public.gift_read(false) j'); R = await st(B);
  ok(!r.error && R.read_from, 'B marca como leído');
  r = await as(M, 'select public.gift_undraw() j');
  ok(!r.error && (await db.query('select count(*)::int c from public.gift_pairs')).rows[0].c === 0 && (await db.query('select count(*)::int c from public.gift_msgs')).rows[0].c === 0, 'sortear de nuevo borra las parejas y los mensajes');
  R = await st(B);
  ok(!R.ev.drawn && R.to === null && R.joined && R.wishes.length === 2, 'vuelve a estar para anotarse, con las listas intactas');
  r = await as(B, 'select public.gift_join(false) j'); R = await st(B);
  ok(!r.error && !R.joined && R.people.length === 3, 'antes del sorteo uno se puede bajar');
  r = await as(null, 'select public.gift_state() j'); ok(!!r.error, 'sin sesión, nada');
  r = await as(B, 'select public.gift_cur()'); ok(!!r.error, 'gift_cur no se llama directo');
  // quien se pasa a otra mesa después de anotarse no entra al sorteo de esta
  await as(B, 'select public.gift_join(true) j');
  const X2 = (await db.query("select id from public.teams where id <> (select team_id from public.profiles where id = $1) limit 1", [B])).rows[0];
  if (X2) {
    await db.query('update public.profiles set team_id = $1 where id = $2', [X2.id, Y3]);
    R = await st(Y1);
    ok(!R.people.some(p => p.uid === Y3), 'quien se pasó a otra mesa no figura entre los anotados');
    r = await as(M, 'select public.gift_draw() j');
    ok(!!r.error && /FEW/.test(r.error), 'ni entra al sorteo (quedan 3: no alcanza)');
    await db.query('update public.profiles set team_id = (select team_id from public.profiles where id = $1) where id = $2', [B, Y3]);
  }
  await db.query('delete from public.gift_events');
}

// ---------- errores del navegador (auditoría 14/12/2026) ----------
r = await as(B, "insert into public.client_errors (build, msg, stack, url) values ('abc123', 'TypeError: x is not a function', 'at go (index.html:12:3)', 'https://vitalis/')");
let ce = (await db.query('select user_id, team_id from public.client_errors')).rows;
ok(!r.error && ce.length === 1 && ce[0].user_id === B && ce[0].team_id === (await db.query('select team_id from public.profiles where id = $1', [B])).rows[0].team_id, `el agente guarda un error suyo (mesa y quién, solos) ${r.error || ''}`);
r = await as(B, 'insert into public.client_errors (user_id, msg) values ($1, $2)', [C, 'ajeno']);
ok(!!r.error, 'no a nombre de otro');
r = await as(B, 'select * from public.client_errors');
ok(!r.error && r.rows.length === 0, 'el agente no lee los errores (ni los suyos)');
r = await as(M, 'select msg, user_id from public.client_errors');
ok(!r.error && r.rows.length === 1 && r.rows[0].user_id === B, 'el team leader ve los de la mesa');
r = await as(X, 'select * from public.client_errors');
ok(!r.error && r.rows.length === 0, 'otra mesa, nada');
r = await as(null, 'select * from public.client_errors');
ok(!!r.error || r.rows.length === 0, 'sin sesión, nada');
r = await as(M, "update public.client_errors set msg = 'x'"); ok(!!r.error, 'nadie edita');
r = await as(M, 'delete from public.client_errors'); ok(!!r.error, 'nadie borra');
r = await as(B, "insert into public.client_errors (msg) values ('')"); ok(!!r.error, 'sin mensaje no entra');
await db.query("insert into public.client_errors (team_id, user_id, msg, at) select team_id, id, 'viejo', now() - interval '31 days' from public.profiles where id = $1", [B]);
await db.query("insert into public.client_errors (team_id, user_id, msg) select team_id, id, 'e' || g from public.profiles, generate_series(1, 39) g where id = $1", [B]);
r = await as(B, "insert into public.client_errors (msg) values ('el 41')");
ok(!r.error && (await db.query("select count(*)::int c from public.client_errors where user_id = $1", [B])).rows[0].c === 40 && (await db.query("select count(*)::int c from public.client_errors where msg = 'viejo'")).rows[0].c === 0, 'más de 40 en un día se descartan sin error, y lo de más de 30 días se va solo');
await db.query('delete from public.client_errors');

// ---------- retención (auditoría 14/12/2026): purge_old borra lo viejo y deja los mensajes ----------
{
  const tB = (await db.query('select team_id from public.profiles where id = $1', [B])).rows[0].team_id;
  const G2 = (await db.query("select id from public.chats where kind = 'team' and team_id = $1", [tB])).rows[0].id;
  await db.query("insert into public.calls (team_id, user_id, client_id, line, at) values ($1, $2, '70380', 'omega', now() - interval '91 days'), ($1, $2, '70381', 'omega', now() - interval '89 days')", [tB, B]);
  await db.query("insert into public.crm_status_log (team_id, brand, client_id, old_status, new_status, seen_at) values ($1, 'Novara Markets', '70380', 'New', 'Talking', now() - interval '91 days'), ($1, 'Novara Markets', '70381', 'New', 'Talking', now() - interval '89 days')", [tB]);
  r = await as(A, "select public.audio_put($1, 'audio/webm', 4, false, $2)::text id", [G2, AUD]);
  const AOLD = r.rows[0].id;
  r = await as(A, "select public.audio_put($1, 'audio/webm', 4, false, $2)::text id", [G2, AUD]);
  const ANEW = r.rows[0].id;
  r = await as(A, 'insert into public.chat_files (chat_id, mime, w, h, data) values ($1, $2, 1, 1, $3) returning id::text', [G2, 'image/png', B64]);
  const IOLD = r.rows[0].id;
  await as(A, 'insert into public.messages (chat_id, body) values ($1, $2), ($1, $3)', [G2, `[aud:${AOLD}:4]`, `[img:${IOLD}:1x1]`]);
  await db.query("update public.chat_audios set created_at = now() - interval '61 days' where id = $1", [AOLD]);
  await db.query("update public.chat_files set created_at = now() - interval '61 days' where id = $1", [IOLD]);
  await db.query("update public.messages set created_at = now() - interval '61 days' where chat_id = $1 and (body like $2 or body like $3)", [G2, `[aud:${AOLD}%`, `[img:${IOLD}%`]);
  const pubBefore = (await db.query("select count(*)::int c from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'calls'")).rows[0].c;
  r = await as(M, 'select public.purge_old() j'); ok(!!r.error, 'purge_old no se llama desde la app (ni el team leader)');
  r = await as(null, 'select public.purge_old() j'); ok(!!r.error, 'ni sin sesión');
  const PJ = (await db.query('select public.purge_old() j')).rows[0].j;
  ok(PJ.calls === 1 && PJ.status_log === 1 && PJ.audios === 1 && PJ.imagenes === 1, `borra las llamadas y los status de más de 90 días y la media del chat de más de 60 (${JSON.stringify(PJ)})`);
  ok((await db.query("select count(*)::int c from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'calls'")).rows[0].c === pubBefore, 'calls sigue en tiempo real después de borrar (se saca y se vuelve a poner en la misma transacción)');
  r = await db.query("select (select count(*)::int from public.calls where client_id in ('70380', '70381')) c, (select count(*)::int from public.crm_status_log where client_id in ('70380', '70381')) l");
  ok(r.rows[0].c === 1 && r.rows[0].l === 1, 'lo de 89 días queda');
  r = await db.query('select (select count(*)::int from public.chat_audios where id in ($1, $2)) a, (select count(*)::int from public.chat_audio_data where id = $1) d0, (select count(*)::int from public.chat_audio_data where id = $2) d1, (select count(*)::int from public.chat_files where id = $3) f', [AOLD, ANEW, IOLD]);
  ok(r.rows[0].a === 2 && r.rows[0].d0 === 0 && r.rows[0].d1 === 1 && r.rows[0].f === 0, 'del audio viejo se va el sonido y queda la burbuja; el nuevo sigue entero; la imagen vieja se va');
  r = await as(B, 'select public.audio_get($1) j', [AOLD]);
  ok(!!r.error && /AUD_GONE/.test(r.error), 'el audio viejo dice "ya no está", no rompe');
  r = await as(B, "select body from public.messages where chat_id = $1 and (body like '[aud:%' or body like '[img:%')", [G2]);
  ok(!r.error && r.rows.length === 2, 'los dos mensajes se siguen viendo (Imagen borrada / audio que ya no está)');
  await db.query("delete from public.messages where chat_id = $1 and (body like $2 or body like $3)", [G2, `[aud:${AOLD}%`, `[img:${IOLD}%`]); await db.query("delete from public.chat_audios where id in ($1, $2)", [AOLD, ANEW]);
  await db.query("delete from public.calls where client_id in ('70380', '70381')"); await db.query("delete from public.crm_status_log where client_id in ('70380', '70381')");
}

// ---------- baja ----------
r = await as(A, 'update public.profiles set active = false where id = $1 returning active', [B]);
ok(!r.error && r.rows[0].active === false, 'A da de baja a B');
r = await as(B, 'select * from public.sales');
ok(r.rows.length === 0, 'B dado de baja no ve más las ventas de la mesa');
ok(!(await rpc(null, "select public.roster('matias') j")).people.some((p) => p.id === B), 'B dado de baja no aparece en la lista');
ok((await rpc(null, 'select public.pin_login($1, $2) j', [B, '0000'])).ok === false, 'B dado de baja no puede entrar');
r = await as(null, 'select * from public.sales');
ok(!!r.error || r.rows.length === 0, 'sin sesión no se ve nada');

console.log(fails ? `\n${fails} FALLAS` : '\nTodo OK');
process.exit(fails ? 1 : 0);
