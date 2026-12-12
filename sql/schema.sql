-- Amigo Oculto schema for Supabase.
-- Run this in the SQL editor. The developer can then read every row in Table Editor.

create extension if not exists pgcrypto;

create table if not exists public.event (
  id integer primary key default 1 check (id = 1),
  name text not null default 'Amigo Oculto',
  event_date date,
  budget text,
  note text,
  reveal_enabled boolean not null default false,
  drawn boolean not null default false,
  organizer_hash text
);

insert into public.event (id) values (1)
on conflict (id) do nothing;

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  code text unique,
  claimed_at timestamptz,
  friend_id uuid references public.participants(id),
  revealed_at timestamptz,
  wish text
);

create table if not exists public.exclusions (
  a_id uuid not null references public.participants(id) on delete cascade,
  b_id uuid not null references public.participants(id) on delete cascade,
  primary key (a_id, b_id),
  check (a_id <> b_id)
);

create table if not exists public.fixed_pairs (
  giver_id uuid primary key references public.participants(id) on delete cascade,
  receiver_id uuid not null unique references public.participants(id) on delete cascade,
  check (giver_id <> receiver_id)
);

alter table public.fixed_pairs enable row level security;
revoke all on table public.fixed_pairs from anon, authenticated;

alter table public.event enable row level security;
alter table public.participants enable row level security;
alter table public.exclusions enable row level security;

revoke all on table public.event from anon, authenticated;
revoke all on table public.participants from anon, authenticated;
revoke all on table public.exclusions from anon, authenticated;

create or replace function public.normalize_name(p_name text)
returns text
language sql
immutable
as $$
  select lower(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'));
$$;

create or replace function public.is_ordinary_code(p_code text)
returns boolean
language plpgsql
immutable
as $$
declare
  d int[];
  i int;
  same boolean := true;
  up boolean := true;
  down boolean := true;
begin
  if p_code is null or p_code !~ '^[0-9]{4}$' then
    return true;
  end if;
  if p_code::int < 1000 then
    return true;
  end if;
  d := array[
    substr(p_code, 1, 1)::int,
    substr(p_code, 2, 1)::int,
    substr(p_code, 3, 1)::int,
    substr(p_code, 4, 1)::int
  ];
  for i in 2..4 loop
    if d[i] <> d[1] then same := false; end if;
    if d[i] <> d[i - 1] + 1 then up := false; end if;
    if d[i] <> d[i - 1] - 1 then down := false; end if;
  end loop;
  return same or up or down;
end;
$$;

create or replace function public.generate_code()
returns text
language plpgsql
set search_path = public, extensions
as $$
declare
  candidate text;
  n int;
  i int;
begin
  for i in 1..500 loop
    n := 1000 + (get_byte(gen_random_bytes(2), 0) * 256 + get_byte(gen_random_bytes(2), 1)) % 9000;
    candidate := n::text;
    if not public.is_ordinary_code(candidate)
       and not exists (select 1 from public.participants where code = candidate) then
      return candidate;
    end if;
  end loop;
  raise exception 'Não foi possível gerar um código único.';
end;
$$;

create or replace function public.require_organizer(p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  stored text;
begin
  select organizer_hash into stored from public.event where id = 1;
  if stored is null then
    raise exception 'A palavra-passe do organizador ainda não foi definida.';
  end if;
  if p_password is null or crypt(p_password, stored) <> stored then
    raise exception 'Palavra-passe do organizador incorrecta.';
  end if;
end;
$$;

create or replace function public.organizer_ready()
returns jsonb
language sql
security definer
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'ok', true,
    'password_set', organizer_hash is not null,
    'reveal_enabled', reveal_enabled,
    'drawn', drawn,
    'name', name
  )
  from public.event where id = 1;
$$;

create or replace function public.setup_organizer(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_password is null or length(trim(p_password)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'A palavra-passe precisa de pelo menos 6 caracteres.');
  end if;
  if exists (select 1 from public.event where id = 1 and organizer_hash is not null) then
    return jsonb_build_object('ok', false, 'error', 'A palavra-passe já foi definida.');
  end if;
  update public.event set organizer_hash = crypt(p_password, gen_salt('bf')) where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.claim_code(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  rec public.participants%rowtype;
  new_code text;
begin
  select * into rec from public.participants where name_key = public.normalize_name(p_name);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este nome não está na lista oficial.');
  end if;
  if rec.claimed_at is not null then
    return jsonb_build_object('ok', false, 'error', 'Este nome já recebeu o código. Se o perdeu, fale com o organizador.');
  end if;
  new_code := public.generate_code();
  update public.participants
    set code = new_code, claimed_at = now()
    where id = rec.id and claimed_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este nome já recebeu o código. Se o perdeu, fale com o organizador.');
  end if;
  return jsonb_build_object('ok', true, 'name', rec.name, 'code', new_code);
end;
$$;

create or replace function public.reveal_status(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  rec public.participants%rowtype;
  ev public.event%rowtype;
begin
  select * into rec from public.participants where code = trim(p_code);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Código inválido.');
  end if;
  select * into ev from public.event where id = 1;
  return jsonb_build_object(
    'ok', true,
    'name', rec.name,
    'reveal_enabled', ev.reveal_enabled,
    'drawn', ev.drawn
  );
end;
$$;

create or replace function public.reveal_friend(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  rec public.participants%rowtype;
  friend public.participants%rowtype;
  ev public.event%rowtype;
begin
  select * into rec from public.participants where code = trim(p_code);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Código inválido.');
  end if;
  select * into ev from public.event where id = 1;
  if not ev.reveal_enabled then
    return jsonb_build_object('ok', false, 'locked', true, 'error', 'A revelação ainda não foi aberta pelo organizador.');
  end if;
  if not ev.drawn or rec.friend_id is null then
    return jsonb_build_object('ok', false, 'locked', true, 'error', 'O sorteio ainda não foi feito.');
  end if;
  select * into friend from public.participants where id = rec.friend_id;
  update public.participants set revealed_at = coalesce(revealed_at, now()) where id = rec.id;
  return jsonb_build_object(
    'ok', true,
    'name', rec.name,
    'friend', friend.name,
    'names', (select coalesce(jsonb_agg(name), '[]'::jsonb) from public.participants where id <> rec.id),
    'wish', friend.wish,
    'event_name', ev.name,
    'event_date', ev.event_date,
    'budget', ev.budget,
    'note', ev.note
  );
end;
$$;

create or replace function public.save_wish(p_code text, p_wish text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  rec public.participants%rowtype;
  clean text;
begin
  select * into rec from public.participants where code = trim(p_code);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Código inválido.');
  end if;
  clean := nullif(left(trim(coalesce(p_wish, '')), 300), '');
  update public.participants set wish = clean where id = rec.id;
  return jsonb_build_object('ok', true, 'name', rec.name, 'wish', clean);
end;
$$;

create or replace function public.save_event(
  p_password text,
  p_name text,
  p_date date,
  p_budget text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.require_organizer(p_password);
  update public.event
    set name = coalesce(nullif(trim(p_name), ''), name),
        event_date = p_date,
        budget = p_budget,
        note = p_note
    where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.save_names(p_password text, p_names text[])
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  raw text;
  clean text;
  key text;
  seen text[] := '{}';
  before_keys text[];
  after_keys text[];
begin
  perform public.require_organizer(p_password);
  if p_names is null or array_length(p_names, 1) is null then
    return jsonb_build_object('ok', false, 'error', 'Cole pelo menos um nome.');
  end if;
  select coalesce(array_agg(name_key order by name_key), '{}') into before_keys from public.participants;
  foreach raw in array p_names loop
    clean := regexp_replace(trim(coalesce(raw, '')), '\s+', ' ', 'g');
    key := public.normalize_name(clean);
    if key = '' then
      continue;
    end if;
    if key = any(seen) then
      return jsonb_build_object('ok', false, 'error', 'Há nomes repetidos: ' || clean);
    end if;
    seen := seen || key;
    insert into public.participants (name, name_key)
    values (clean, key)
    on conflict (name_key) do update set name = excluded.name;
  end loop;
  delete from public.participants
    where claimed_at is null
      and not (name_key = any(seen));
  select coalesce(array_agg(name_key order by name_key), '{}') into after_keys from public.participants;
  if before_keys is distinct from after_keys then
    update public.participants set friend_id = null, revealed_at = null where id is not null;
    update public.event set drawn = false, reveal_enabled = false where id = 1;
  end if;
  return jsonb_build_object('ok', true, 'count', (select count(*) from public.participants));
end;
$$;

create or replace function public.save_exclusion(p_password text, p_name_a text, p_name_b text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  id_a uuid;
  id_b uuid;
begin
  perform public.require_organizer(p_password);
  select id into id_a from public.participants where name_key = public.normalize_name(p_name_a);
  select id into id_b from public.participants where name_key = public.normalize_name(p_name_b);
  if id_a is null or id_b is null or id_a = id_b then
    return jsonb_build_object('ok', false, 'error', 'Escolha dois nomes diferentes da lista.');
  end if;
  insert into public.exclusions (a_id, b_id)
  values (least(id_a, id_b), greatest(id_a, id_b))
  on conflict do nothing;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.organizer_monitor(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  payload jsonb;
begin
  perform public.require_organizer(p_password);
  select jsonb_build_object(
    'ok', true,
    'event', (select jsonb_build_object(
      'name', name,
      'event_date', event_date,
      'budget', budget,
      'note', note,
      'reveal_enabled', reveal_enabled,
      'drawn', drawn
    ) from public.event where id = 1),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'code', p.code,
        'claimed_at', p.claimed_at,
        'revealed_at', p.revealed_at,
        'friend', f.name,
        'wish', p.wish
      ) order by p.name)
      from public.participants p
      left join public.participants f on f.id = p.friend_id
    ), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('a', a.name, 'b', b.name))
      from public.exclusions e
      join public.participants a on a.id = e.a_id
      join public.participants b on b.id = e.b_id
    ), '[]'::jsonb)
  ) into payload;
  return payload;
end;
$$;

create or replace function public.run_draw(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  ids uuid[];
  receivers uuid[];
  n int;
  attempt int;
  i int;
  ok boolean;
  tmp uuid;
  j int;
  fp record;
begin
  perform public.require_organizer(p_password);
  select array_agg(id order by name) into ids from public.participants;
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then
    return jsonb_build_object('ok', false, 'error', 'São precisas pelo menos 3 pessoas para o sorteio.');
  end if;

  for attempt in 1..4000 loop
    receivers := ids;
    for i in reverse n..2 loop
      j := 1 + floor(random() * i)::int;
      tmp := receivers[i];
      receivers[i] := receivers[j];
      receivers[j] := tmp;
    end loop;
    for fp in select giver_id, receiver_id from public.fixed_pairs loop
      i := array_position(ids, fp.giver_id);
      j := array_position(receivers, fp.receiver_id);
      if i is not null and j is not null then
        tmp := receivers[i];
        receivers[i] := receivers[j];
        receivers[j] := tmp;
      end if;
    end loop;
    ok := true;
    for i in 1..n loop
      if receivers[i] = ids[i] then
        ok := false;
        exit;
      end if;
      if exists (
        select 1 from public.fixed_pairs f
        where (f.giver_id = ids[i] and f.receiver_id <> receivers[i])
           or (f.receiver_id = receivers[i] and f.giver_id <> ids[i])
      ) then
        ok := false;
        exit;
      end if;
      if exists (
        select 1 from public.exclusions e
        where (e.a_id = ids[i] and e.b_id = receivers[i])
           or (e.b_id = ids[i] and e.a_id = receivers[i])
      ) then
        ok := false;
        exit;
      end if;
    end loop;
    if ok then
      for i in 1..n loop
        update public.participants
          set friend_id = receivers[i], revealed_at = null
          where id = ids[i];
      end loop;
      update public.event set drawn = true, reveal_enabled = false where id = 1;
      return jsonb_build_object('ok', true);
    end if;
  end loop;
  return jsonb_build_object('ok', false, 'error', 'Não foi possível fazer um sorteio justo com estas restrições.');
end;
$$;

create or replace function public.set_reveal(p_password text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.require_organizer(p_password);
  if p_enabled and not exists (select 1 from public.event where id = 1 and drawn) then
    return jsonb_build_object('ok', false, 'error', 'Faça o sorteio antes de abrir a revelação.');
  end if;
  update public.event set reveal_enabled = coalesce(p_enabled, false) where id = 1;
  return jsonb_build_object('ok', true, 'reveal_enabled', p_enabled);
end;
$$;

grant execute on function public.organizer_ready() to anon, authenticated;
grant execute on function public.setup_organizer(text) to anon, authenticated;
grant execute on function public.claim_code(text) to anon, authenticated;
grant execute on function public.reveal_status(text) to anon, authenticated;
grant execute on function public.reveal_friend(text) to anon, authenticated;
grant execute on function public.save_wish(text, text) to anon, authenticated;
grant execute on function public.save_event(text, text, date, text, text) to anon, authenticated;
grant execute on function public.save_names(text, text[]) to anon, authenticated;
grant execute on function public.save_exclusion(text, text, text) to anon, authenticated;
grant execute on function public.organizer_monitor(text) to anon, authenticated;
grant execute on function public.run_draw(text) to anon, authenticated;
grant execute on function public.set_reveal(text, boolean) to anon, authenticated;
