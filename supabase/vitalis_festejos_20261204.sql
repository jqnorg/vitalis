-- Los festejos de Vitalis con GIFs (4/12/2026). Lo mismo que en vitalis.sql; re-ejecutable, no borra datos.
create or replace function public.sale_cheer() returns trigger
  language plpgsql security definer set search_path = public, extensions as $$
declare
  b uuid; c uuid; nm text; k int; m int; d int; mh int; body text; cuando text; cat text; g text; lastb text; ml text[]; gl text[]; i int;
  hoy date := ((now() at time zone 'UTC') - interval '3 hours')::date; -- el día en Uruguay
  -- Los festejos de Vitalis (el dueño, 4/12/2026: "agregá nuevos mensajes para ventas de vitalis, más variados, menos formales y que incluyan
  -- gifs"): cada venta va con un GIF de Tenor (el chico, 220 px) y el texto abajo, en un solo mensaje "[gif:AnchoxAlto:url] texto".
  -- El GIF va con el tono del mensaje: fiesta (papelitos, fuegos, champán, aplausos), plata, mate o bichos bailando. Nunca el mismo GIF dos veces seguidas.
  g_fiesta text[] := array[
    '[gif:220x220:https://media.tenor.com/RVfiMRcRJDoAAAAM/confetti-celebrate.gif]',
    '[gif:220x125:https://media.tenor.com/jlsPtnbFvzEAAAAM/fireworks-firework.gif]',
    '[gif:220x125:https://media.tenor.com/yw7lR4A6vBAAAAAM/fireworks-firework.gif]',
    '[gif:220x220:https://media.tenor.com/OZ1NWA4lYcYAAAAM/fireworks-stars.gif]',
    '[gif:220x220:https://media.tenor.com/i4yO4zzEt_UAAAAM/fireworks-explosion.gif]',
    '[gif:220x198:https://media.tenor.com/0dQOK8qMKPcAAAAM/champagne.gif]',
    '[gif:220x284:https://media.tenor.com/FQ-5NSa2fBwAAAAM/champagne-pouring-champagne.gif]',
    '[gif:220x199:https://media.tenor.com/QQzHaOO9_nUAAAAM/celebrate-champagne.gif]',
    '[gif:220x220:https://media.tenor.com/bc42foh3-dIAAAAM/clap-clapping-emoji.gif]',
    '[gif:220x220:https://media.tenor.com/aswfWflU1kwAAAAM/hot-fire.gif]',
    '[gif:220x195:https://media.tenor.com/QnHA6XJAuLgAAAAM/dance-done-with-work.gif]'];
  g_plata text[] := array[
    '[gif:165x165:https://media.tenor.com/PnsCZ6eVO3UAAAAM/money-cash.gif]',
    '[gif:220x117:https://media.tenor.com/0OOrHhj6F5gAAAAM/cash-money.gif]',
    '[gif:220x207:https://media.tenor.com/xtaeXIcaERkAAAAM/money-count.gif]',
    '[gif:220x220:https://media.tenor.com/rVVAoQnWbHwAAAAM/payday.gif]'];
  g_mate text[] := array[
    '[gif:220x268:https://media.tenor.com/_1yFNLuxE9AAAAAM/matelisto.gif]',
    '[gif:220x235:https://media.tenor.com/Sn_fCMUGPkMAAAAM/mate.gif]',
    '[gif:220x124:https://media.tenor.com/k4W8hQ7HukoAAAAM/mate-hierba-mate.gif]',
    '[gif:220x286:https://media.tenor.com/E7oIyZmblgIAAAAM/mate.gif]'];
  g_bichos text[] := array[
    '[gif:165x161:https://media.tenor.com/aNKgtdT5ymEAAAAM/cat-dance-cat.gif]',
    '[gif:220x211:https://media.tenor.com/aGj-frNYMFEAAAAM/cat-cat-dance.gif]',
    '[gif:165x165:https://media.tenor.com/DINYn_yshaoAAAAM/cat-cat-dancing.gif]',
    '[gif:165x165:https://media.tenor.com/_NakKlSorF8AAAAM/dance-dance-dance-cute.gif]',
    '[gif:165x293:https://media.tenor.com/-qBsG1HwR4oAAAAM/cat-dance-dancing-cat.gif]',
    '[gif:165x294:https://media.tenor.com/QmWxjZNfSkIAAAAM/dog-dance-husky-dance.gif]',
    '[gif:165x293:https://media.tenor.com/o97hBa0MdSMAAAAM/dance-chihuahua-belly-dance.gif]',
    '[gif:165x165:https://media.tenor.com/oyYve-OXXksAAAAM/pug-dance.gif]',
    '[gif:165x292:https://media.tenor.com/aYYRXQNQR-MAAAAM/dancing-dog.gif]',
    '[gif:165x292:https://media.tenor.com/2PZJreb1xAoAAAAM/funny-cat-cat.gif]',
    '[gif:165x276:https://media.tenor.com/iIll9Rs1Wp4AAAAM/dancing-cat-dance.gif]'];
  m_fiesta text[] := array[
    '¡Pa, {n}! La rompiste 🎉',
    '¡Qué nivel, {n}! Otra venta adentro 🔥',
    '¡{n} está on fire! 🔥',
    '¡Saquen el champán que {n} vendió! 🍾',
    '¡Golazo de {n}! Que suene la hinchada 📣',
    'Alerta de crack: {n} cerró otra 🚨',
    '¡Bo, {n}, sos un fenómeno! 🎉',
    '¡No hay quien pare a {n}! Otra más 🚀',
    '¡Tremenda, {n}! Una masa 💥',
    '¡Arriba esos brazos, {n}! 🙌',
    '¡{n} la clavó al ángulo! ⚽'];
  m_plata text[] := array[
    '¡Llueve plata! {n} cerró otra 💸',
    '¡Caja, caja! {n} sumó una venta 💰',
    '¡{n} está facturando fuerte! 💵',
    'Se huele el bono, {n}… 👀💸',
    '¡Ka-ching! Venta de {n} 💰',
    '¡La maquinita de {n} no para! 💸'];
  m_mate text[] := array[
    '¡Vamo arriba, {n}! Esto se festeja con un amargo 🧉',
    'Que alguien le cebe un mate a {n}, se lo ganó 🧉',
    '¡Salú, {n}! Otra venta pa la mesa 🧉',
    'Termo lleno y venta adentro: grande, {n} 🧉',
    '¡{n} se ganó el primer mate de la ronda! 🧉',
    'Se festeja con bizcochos: {n} vendió 🥐'];
  m_bichos text[] := array[
    'Así quedó la mesa con la venta de {n} 🕺',
    '¡{n} vendió y salimos todos a bailar! 💃',
    'Modo festejo: ON. Gracias, {n} 🐾',
    '¡Que empiece el baile, {n} cerró otra! 🕺',
    'Hasta los bichos festejan la venta de {n} 🐾'];
  m_abre text[] := array[ -- la primera venta del día de la mesa
    '¡Arrancó el día! {n} abrió el marcador 🥇',
    '¡La primera del día es de {n}! A romperla 🚀',
    '{n} rompió el hielo: primera venta del día 🧊'];
  m_doble text[] := array[ -- la segunda de hoy de esa persona
    '¡Doblete de {n}! ⚽⚽',
    '¡{n} ya va por la segunda de hoy! 🔥',
    'Dos de dos para {n}. Esto recién empieza 😎'];
  m_triple text[] := array[
    '¡Hat-trick de {n}! 🎩 Tres hoy.',
    '¡{n} metió la tercera del día! Pidan el VAR 📺',
    '¡Tres en el día, {n}! Qué manera 🔥'];
  m_mas text[] := array[ -- cuatro o más en el día
    '¡{n} lleva {d} hoy! Esto ya es una locura 🤯',
    '¡{d} en el día! {n}, dejá algo para los demás 😂',
    '¡{n} no para más: {d} hoy! 🚀'];
begin
  begin
    -- las de hoy, y las de los 3 días anteriores que la estación carga tarde (3/12/2026: la de Sofía de las 18:35 entró a las 9:13 y nadie
    -- la festejó); cargar historia más vieja no llena el chat
    if new.date < hoy - 3 or new.date > hoy + 1 then return new; end if;
    select split_part(btrim(name), ' ', 1) into nm from public.profiles where id = new.user_id and active and not bot;
    if coalesce(nm, '') = '' then return new; end if;
    select id into c from public.chats where team_id = new.team_id and kind = 'team' limit 1;
    if c is null then return new; end if;
    b := public.vitalis_bot(new.team_id);
    if (select count(*) from public.messages where user_id = b and created_at > now() - interval '30 seconds') >= 10 then return new; end if;
    select count(*) into k from public.sales where user_id = new.user_id and to_char(date, 'YYYY-MM') = to_char(new.date, 'YYYY-MM');
    if new.date < hoy then
      cuando := case when new.date = hoy - 1 then 'ayer'
        else 'el ' || (array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from new.date)::int + 1] end;
      select count(*) into m from public.sales where team_id = new.team_id and date = new.date;
      body := '¡Llegó una ' || case when cuando = 'ayer' then 'de ayer' else 'del ' || substr(cuando, 4) end || ', ' || nm || '! 🧉 Venta'
        || case when coalesce(new.time, '') ~ '^\d{1,2}:\d{2}' then ' de las ' || left(new.time, 5) else '' end
        || ', la estación la cargó recién ahora.'
        || case when k = 1 then ' Primera del mes.' when k > 1 then ' Va ' || k || ' este mes.' else '' end
        || ' Con esta, ' || cuando || ' la mesa hizo ' || m || '.';
      cat := 'fiesta';
    else
      select count(*) into d from public.sales where user_id = new.user_id and date = new.date;
      select count(*) into mh from public.sales where team_id = new.team_id and date = new.date;
      if d >= 4 then ml := m_mas; cat := (array['fiesta','plata'])[1 + floor(random() * 2)::int];
      elsif d = 3 then ml := m_triple; cat := 'fiesta';
      elsif d = 2 then ml := m_doble; cat := (array['fiesta','plata','bichos'])[1 + floor(random() * 3)::int];
      elsif mh = 1 then ml := m_abre; cat := 'fiesta';
      else
        cat := (array['fiesta','fiesta','plata','mate','bichos','bichos'])[1 + floor(random() * 6)::int];
        ml := case cat when 'plata' then m_plata when 'mate' then m_mate when 'bichos' then m_bichos else m_fiesta end;
      end if;
      body := replace(replace(ml[1 + floor(random() * array_length(ml, 1))::int], '{n}', nm), '{d}', coalesce(d, 0)::text)
        || case when k = 1 then ' Primera del mes.' when k > 1 then ' Va ' || k || ' este mes.' else '' end;
    end if;
    gl := case cat when 'plata' then g_plata when 'mate' then g_mate when 'bichos' then g_bichos else g_fiesta end;
    select mm.body into lastb from public.messages mm where mm.chat_id = c and mm.user_id = b order by mm.created_at desc limit 1;
    for i in 1..4 loop
      g := gl[1 + floor(random() * array_length(gl, 1))::int];
      exit when position(g in coalesce(lastb, '')) = 0;
    end loop;
    insert into public.messages (chat_id, user_id, body) values (c, b, g || ' ' || body);
  exception when others then null; -- felicitar nunca traba una venta
  end;
  return new;
end $$;
