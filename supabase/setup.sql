-- LES LOUPS DE NOËL : base de données du jeu. À coller en entier dans Supabase > SQL Editor > Run.
-- Réexécutable sans danger. Peut partager le même projet Supabase que LogiStock (noms distincts).
-- Puis choisir le code animateur :   select public.lw_set_host_pin('VOTRE-CODE');
--
-- PRINCIPE DE SÉCURITÉ : les rôles ne quittent jamais la base, sauf vers leur propriétaire, vers les autres loups
-- (pour un loup), ou vers tous une fois le joueur éliminé ou la partie finie. L'écran animateur ne les reçoit pas non plus.

create table if not exists public.lw_settings (key text primary key, value text not null);
create table if not exists public.lw_games (
  code text primary key, host_token uuid not null default gen_random_uuid(), questions jsonb not null, strict boolean not null default false,
  phase text not null default 'lobby', step int not null default -1, night int not null default 0, qid text, label text not null default '',
  ends_at timestamptz, gauge int not null default 100, log jsonb not null default '[]', clue uuid[], candidates uuid[], vote_round int not null default 1,
  verdict jsonb, outcome text, created_at timestamptz not null default now()
);
create table if not exists public.lw_players (
  id uuid primary key default gen_random_uuid(), token uuid not null default gen_random_uuid(), code text not null references public.lw_games on delete cascade,
  name text not null, role text not null default 'villageois' check (role in ('villageois','loup','voyante')), traitor boolean not null default false,
  alive boolean not null default true, joined_at timestamptz not null default clock_timestamp()
);
create unique index if not exists lw_players_name on public.lw_players (code, lower(name));
create unique index if not exists lw_players_token on public.lw_players (token);
create table if not exists public.lw_rounds (
  code text not null references public.lw_games on delete cascade, qid text not null, started_at timestamptz not null default clock_timestamp(),
  ends_at timestamptz not null, revealed_at timestamptz, primary key (code, qid)
);
create table if not exists public.lw_answers (
  code text not null, qid text not null, player_id uuid not null references public.lw_players on delete cascade, choice jsonb not null, correct boolean not null,
  points int not null, ms int not null, living boolean not null, primary key (code, qid, player_id), foreign key (code, qid) references public.lw_rounds on delete cascade
);
-- Actions secrètes : la clé primaire garantit une seule action de chaque type par joueur et par nuit (une seule vision, un seul vote par tour).
create table if not exists public.lw_actions (
  code text not null references public.lw_games on delete cascade, night int not null, kind text not null, player_id uuid not null references public.lw_players on delete cascade,
  target uuid references public.lw_players on delete cascade, choice int, at timestamptz not null default clock_timestamp(), primary key (code, night, kind, player_id)
);
create table if not exists public.lw_chat (id bigint generated always as identity primary key, code text not null references public.lw_games on delete cascade, player_id uuid not null references public.lw_players on delete cascade, msg text not null, at timestamptz not null default clock_timestamp());
create table if not exists public.lw_bonus (code text not null references public.lw_games on delete cascade, player_id uuid not null references public.lw_players on delete cascade, night int not null, kind text not null, points int not null, primary key (code, player_id, night, kind));
-- Chaque conséquence (sabotage, révélation, élimination…) n'est appliquée qu'une fois, même si l'appel arrive deux fois.
create table if not exists public.lw_done (code text not null references public.lw_games on delete cascade, key text not null, primary key (code, key));

do $$ declare t text; begin
  foreach t in array array['lw_settings','lw_games','lw_players','lw_rounds','lw_answers','lw_actions','lw_chat','lw_bonus','lw_done'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
  end loop; end $$;

create or replace function public.lw_set_host_pin(p_pin text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_pin, '')) < 4 then raise exception 'Le code doit avoir au moins 4 caractères'; end if;
  insert into public.lw_settings values ('host_pin', encode(sha256(convert_to('loups:' || p_pin, 'UTF8')), 'hex')) on conflict (key) do update set value = excluded.value;
  return 'Code animateur enregistré';
end $$;

-- ───────── Fonctions internes (inaccessibles au navigateur) ─────────
create or replace function public.lw_host(p_code text, p_token uuid) returns public.lw_games language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; begin
  select * into g from public.lw_games where code = upper(p_code) and host_token = p_token for update;
  if not found then raise exception 'HOST_DENIED'; end if; return g;
end $$;
create or replace function public.lw_q(g public.lw_games, p_qid text) returns jsonb language sql immutable set search_path = '' as $$
  select q from jsonb_array_elements(g.questions) q where q->>'id' = p_qid limit 1 $$;
create or replace function public.lw_once(p_code text, p_key text) returns boolean language plpgsql security definer set search_path = '' as $$
begin insert into public.lw_done values (p_code, p_key) on conflict do nothing; return found; end $$;
create or replace function public.lw_move(p_code text, p_night int, p_kind text, p_delta int) returns void language sql security definer set search_path = '' as $$
  update public.lw_games set gauge = greatest(0, least(100, gauge + p_delta)),
    log = log || jsonb_build_object('n', p_night, 'k', p_kind, 'd', p_delta, 'v', greatest(0, least(100, gauge + p_delta))) where code = p_code $$;
create or replace function public.lw_face(p public.lw_players) returns text language sql immutable set search_path = '' as $$
  select case when p.role = 'villageois' and p.traitor then 'traitre' else p.role end $$;
-- Points Lean seulement pendant la partie ; les primes (loups, votes, traître) trahiraient les rôles, elles n'arrivent qu'à la fin.
create or replace function public.lw_ranking(p_code text, p_final boolean) returns table (id uuid, name text, alive boolean, score bigint, good bigint, rank bigint, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with s as (select p.id, p.name, p.alive, p.joined_at,
      coalesce((select sum(a.points) from public.lw_answers a join public.lw_rounds r on r.code = a.code and r.qid = a.qid and r.revealed_at is not null where a.player_id = p.id), 0)
      + case when p_final then coalesce((select sum(b.points) from public.lw_bonus b where b.player_id = p.id), 0) else 0 end as score,
      (select count(*) from public.lw_answers a join public.lw_rounds r on r.code = a.code and r.qid = a.qid and r.revealed_at is not null where a.player_id = p.id and a.correct) as good
    from public.lw_players p where p.code = p_code)
  select s.id, s.name, s.alive, s.score::bigint, s.good::bigint, rank() over (order by s.score desc, s.good desc), s.joined_at from s $$;

create or replace function public.lw_deal(p_code text) returns void language plpgsql security definer set search_path = '' as $$
declare n int; w int; begin
  select count(*) into n from public.lw_players where code = p_code;
  if n < 6 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;
  w := case when n <= 8 then 2 when n <= 13 then 3 else 4 end;
  with r as (select id, row_number() over (order by gen_random_uuid()) k from public.lw_players where code = p_code)
  update public.lw_players p set alive = true, role = case when r.k <= w then 'loup' when r.k = w + 1 then 'voyante' else 'villageois' end, traitor = (r.k = w + 2) from r where r.id = p.id;
end $$;

-- Énigme résolue : effets sur la jauge, primes secrètes et indice d'autant plus précis que le village a bien répondu.
create or replace function public.lw_solve(g public.lw_games, p_waste text, p_tool text) returns void language plpgsql security definer set search_path = '' as $$
declare n1 int; ok1 int; n2 int; ok2 int; good numeric; size int; wolf uuid; picks uuid[]; fails int := 0; begin
  select count(*), count(*) filter (where correct) into n1, ok1 from public.lw_answers where code = g.code and qid = p_waste and living;
  select count(*), count(*) filter (where correct) into n2, ok2 from public.lw_answers where code = g.code and qid = p_tool and living;
  if n1 > 0 and ok1 * 2 >= n1 then perform public.lw_move(g.code, g.night, 'muda', 5); else perform public.lw_move(g.code, g.night, 'muda', -5); fails := fails + 1; end if;
  if n2 > 0 and ok2 * 2 >= n2 then perform public.lw_move(g.code, g.night, 'outil', 10); else perform public.lw_move(g.code, g.night, 'outil', -5); fails := fails + 1; end if;
  if fails > 0 then insert into public.lw_bonus select g.code, id, g.night, 'sabotage', 400 * fails from public.lw_players where code = g.code and role = 'loup' and alive on conflict do nothing; end if;
  good := case when n1 + n2 = 0 then 0 else (ok1 + ok2)::numeric / (n1 + n2) end;
  size := case when good >= 0.65 then 3 when good >= 0.4 then 5 else 7 end;
  if public.lw_sabotage(g.code, g.night) = 0 then size := size + 2; end if;
  select id into wolf from public.lw_players where code = g.code and role = 'loup' and alive order by gen_random_uuid() limit 1;
  if wolf is null then return; end if;
  select array_agg(id order by gen_random_uuid()) into picks from (select wolf as id union all
    (select id from public.lw_players where code = g.code and role <> 'loup' and alive order by gen_random_uuid() limit size - 1)) x;
  update public.lw_games set clue = picks where code = g.code;
end $$;
-- Sabotage choisi par la meute : 0 brouiller l'indice, 1 écourter le débat, 2 geler l'entrepôt. Égalité : le premier choix exprimé l'emporte.
create or replace function public.lw_sabotage(p_code text, p_night int) returns int language sql stable security definer set search_path = '' as $$
  select a.choice from public.lw_actions a join public.lw_players p on p.id = a.player_id and p.role = 'loup'
  where a.code = p_code and a.night = p_night and a.kind = 'sabotage' group by a.choice order by count(*) desc, min(a.at) limit 1 $$;

create or replace function public.lw_count(g public.lw_games) returns void language plpgsql security definer set search_path = '' as $$
declare top int; tied uuid[]; tally jsonb; k text := 'vote' || g.vote_round; o public.lw_players; was text; begin
  select coalesce(jsonb_agg(jsonb_build_object('id', target, 'n', n) order by n desc), '[]'), max(n) into tally, top from (select target, count(*) n from public.lw_actions where code = g.code and night = g.night and kind = k and target is not null group by target) t;
  select array_agg(target) into tied from (select target from public.lw_actions where code = g.code and night = g.night and kind = k and target is not null group by target having count(*) = top) t;
  if array_length(tied, 1) > 1 and g.vote_round = 1 then
    update public.lw_games set phase = 'vote', vote_round = 2, candidates = tied, ends_at = clock_timestamp() + interval '8 seconds', verdict = jsonb_build_object('tie', true, 'tally', tally) where code = g.code; return;
  end if;
  if not public.lw_once(g.code, 'verdict' || g.night) then update public.lw_games set phase = 'verdict' where code = g.code; return; end if;
  if array_length(tied, 1) = 1 then
    select * into o from public.lw_players where id = tied[1]; was := public.lw_face(o);
    update public.lw_players set alive = false where id = o.id;
    -- Le traître n'est annoncé qu'à la nuit 2 : s'il part avant, il reste « villageois » et un autre prend sa place.
    if o.traitor and not exists (select 1 from public.lw_done where code = g.code and key = 'twist') then
      was := 'villageois'; update public.lw_players set traitor = false where id = o.id;
      update public.lw_players set traitor = true where id = (select id from public.lw_players where code = g.code and role = 'villageois' and alive order by gen_random_uuid() limit 1);
    end if;
    perform public.lw_move(g.code, g.night, case when o.role = 'loup' then 'loup' else 'innocent' end, case when o.role = 'loup' then 10 else -10 end);
    if o.role <> 'loup' and exists (select 1 from public.lw_done where code = g.code and key = 'twist') then
      insert into public.lw_bonus select g.code, id, g.night, 'traitre', 400 from public.lw_players where code = g.code and traitor and alive on conflict do nothing; end if;
  end if;
  insert into public.lw_bonus select g.code, a.player_id, g.night, 'flair', 300 from public.lw_actions a join public.lw_players t on t.id = a.target and t.role = 'loup'
    join public.lw_players v on v.id = a.player_id and v.role <> 'loup' where a.code = g.code and a.night = g.night and a.kind = k on conflict do nothing;
  insert into public.lw_bonus select g.code, id, g.night, 'survie', 200 from public.lw_players where code = g.code and role = 'loup' and alive on conflict do nothing;
  update public.lw_games set phase = 'verdict', ends_at = null, verdict = jsonb_build_object('tie', false, 'tally', tally, 'out', o.id, 'name', o.name, 'role', was) where code = g.code;
end $$;

-- ───────── Animateur ─────────
create or replace function public.lw_create(p_pin text, p_questions jsonb, p_strict boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare h text; c text; t uuid; begin
  select value into h from public.lw_settings where key = 'host_pin'; if h is null then raise exception 'PIN_UNSET'; end if;
  if h <> encode(sha256(convert_to('loups:' || coalesce(p_pin, ''), 'UTF8')), 'hex') then perform pg_sleep(0.5); raise exception 'PIN_WRONG'; end if;
  if jsonb_typeof(p_questions) <> 'array' or length(p_questions::text) > 60000 then raise exception 'BAD_QUESTIONS'; end if;
  delete from public.lw_games where created_at < now() - interval '2 days';
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ', 1 + floor(random() * 23)::int, 1), '') into c from generate_series(1, 4);
    begin insert into public.lw_games (code, questions, strict) values (c, p_questions, coalesce(p_strict, false)) returning host_token into t; exit; exception when unique_violation then null; end;
  end loop;
  return jsonb_build_object('code', c, 'token', t);
end $$;

create or replace function public.lw_host_state(p_code text, p_token uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; begin
  g := public.lw_host(p_code, p_token);
  return jsonb_build_object('phase', g.phase, 'step', g.step, 'night', g.night, 'qid', g.qid, 'gauge', g.gauge, 'log', g.log, 'clue', to_jsonb(g.clue), 'candidates', to_jsonb(g.candidates),
    'round', g.vote_round, 'verdict', g.verdict, 'outcome', g.outcome, 'strict', g.strict,
    'remaining', case when g.ends_at is not null then greatest(0, (extract(epoch from g.ends_at - clock_timestamp()) * 1000)::int) end,
    'wolves', (select count(*) from public.lw_players where code = g.code and role = 'loup'),
    'wolves_out', (select count(*) from public.lw_players where code = g.code and role = 'loup' and not alive),
    'sabotage', case when g.phase not in ('lobby','roles','loups','voyante') then public.lw_sabotage(g.code, g.night) end,
    'rumor', case when g.phase in ('debat','vote','verdict') then (select t.name from public.lw_actions a join public.lw_players t on t.id = a.target where a.code = g.code and a.night = g.night and a.kind = 'rumeur' limit 1) end,
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'alive', k.alive, 'score', k.score, 'good', k.good, 'rank', k.rank,
        'role', case when g.outcome is not null or not k.alive then (select case when g.outcome is null and p.traitor and not exists (select 1 from public.lw_done where code = g.code and key = 'twist') then 'villageois' else public.lw_face(p) end from public.lw_players p where p.id = k.id) end)
        order by k.rank, k.joined_at), '[]') from public.lw_ranking(g.code, g.outcome is not null) k),
    -- Nombre de joueurs ayant agi, tous rôles confondus : ne révèle rien.
    'acted', case when g.phase = 'question' then (select count(*) from public.lw_answers where code = g.code and qid = g.qid and living)
      when g.phase = 'loups' then (select count(*) from public.lw_actions where code = g.code and night = g.night and kind in ('sabotage','reve'))
      when g.phase = 'voyante' then (select count(*) from public.lw_actions where code = g.code and night = g.night and kind in ('vision','intuition'))
      when g.phase = 'vote' then (select count(*) from public.lw_actions where code = g.code and night = g.night and kind = 'vote' || g.vote_round) else 0 end,
    'stats', (select coalesce(jsonb_object_agg(s.qid, jsonb_build_object('n', s.n, 'good', s.good, 'choices', s.c)), '{}') from (select a.qid, count(*) n, count(*) filter (where a.correct) good, jsonb_agg(a.choice) c
      from public.lw_answers a join public.lw_rounds r on r.code = a.code and r.qid = a.qid and r.revealed_at is not null where a.code = g.code and a.living group by a.qid) s));
end $$;

create or replace function public.lw_host_step(p_code text, p_token uuid, p_step int, p_phase text, p_night int, p_label text, p_seconds numeric) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; q jsonb; e timestamptz; s int; parts text[]; w int; o int; begin
  g := public.lw_host(p_code, p_token);
  if p_phase not in ('roles','watch','loups','voyante','sabotage','question','reveal','twist','debat','vote','verdict','board','fin') then raise exception 'BAD_PHASE'; end if;
  if g.step = p_step and g.phase = p_phase and p_phase <> 'verdict' then return public.lw_host_state(p_code, p_token); end if; -- appel répété après une coupure
  if p_phase = 'roles' and public.lw_once(g.code, 'deal') then perform public.lw_deal(g.code); end if;
  update public.lw_games set night = p_night, clue = case when p_night <> g.night then null else clue end, verdict = case when p_phase in ('verdict') then verdict end,
    vote_round = case when p_night <> g.night then 1 else vote_round end, candidates = case when p_night <> g.night then null else candidates end where code = g.code returning * into g;
  e := clock_timestamp() + make_interval(secs => greatest(1, least(120, p_seconds)));
  if p_phase = 'question' then
    q := public.lw_q(g, p_label); if q is null then raise exception 'BAD_QUESTION'; end if;
    insert into public.lw_rounds (code, qid, ends_at) values (g.code, p_label, e) on conflict do nothing; select ends_at into e from public.lw_rounds where code = g.code and qid = p_label;
  elsif p_phase = 'sabotage' then
    if exists (select 1 from public.lw_players where code = g.code and role = 'loup' and alive) and public.lw_once(g.code, 'sabotage' || p_night) then
      perform public.lw_move(g.code, p_night, 'sabotage', case when public.lw_sabotage(g.code, p_night) = 2 then -15 else -10 end); end if; e := null;
  elsif p_phase = 'reveal' then
    parts := string_to_array(p_label, ','); update public.lw_rounds set revealed_at = coalesce(revealed_at, clock_timestamp()) where code = g.code and qid = any (parts);
    if public.lw_once(g.code, 'reveal' || p_night) then perform public.lw_solve(g, parts[1], parts[2]); end if; e := null;
  elsif p_phase = 'twist' then perform public.lw_once(g.code, 'twist'); e := null;
  elsif p_phase = 'debat' then
    s := public.lw_sabotage(g.code, p_night); if s = 1 then e := e - interval '5 seconds'; end if;
  elsif p_phase = 'vote' then
    if exists (select 1 from public.lw_done where code = g.code and key = 'verdict' || p_night) then e := clock_timestamp(); end if; -- un vote dépouillé ne rouvre pas
  elsif p_phase = 'verdict' then
    -- Appel répété pendant un second tour encore ouvert : on attend la fin du vote (sauf si l'animateur force).
    if g.step = p_step and g.phase = 'vote' and p_label <> 'force' and clock_timestamp() < g.ends_at
      and (select count(*) from public.lw_actions where code = g.code and night = g.night and kind = 'vote' || g.vote_round) < (select count(*) from public.lw_players where code = g.code and alive) then return public.lw_host_state(p_code, p_token); end if;
    update public.lw_games set step = p_step where code = g.code;
    if g.phase = 'vote' then perform public.lw_count(g); elsif g.phase <> 'verdict' then update public.lw_games set phase = 'board' where code = g.code; end if;
    return public.lw_host_state(p_code, p_token);
  elsif p_phase = 'fin' then
    if public.lw_once(g.code, 'fin') then
      select count(*), count(*) filter (where not alive) into w, o from public.lw_players where code = g.code and role = 'loup';
      update public.lw_games set outcome = case when o = w or (not g.strict and o * 2 >= w and gauge >= 50) then 'village' else 'loups' end where code = g.code;
    end if; e := null;
  elsif p_phase not in ('loups','voyante') then e := null;
  end if;
  update public.lw_games set phase = p_phase, step = p_step, label = coalesce(p_label, ''), qid = case when p_phase = 'question' then p_label end, ends_at = e where code = g.code;
  return public.lw_host_state(p_code, p_token);
end $$;

create or replace function public.lw_reset(p_code text, p_token uuid, p_questions jsonb, p_strict boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; begin
  g := public.lw_host(p_code, p_token); if jsonb_typeof(p_questions) <> 'array' or length(p_questions::text) > 60000 then raise exception 'BAD_QUESTIONS'; end if;
  delete from public.lw_rounds where code = g.code; delete from public.lw_actions where code = g.code; delete from public.lw_chat where code = g.code; delete from public.lw_bonus where code = g.code; delete from public.lw_done where code = g.code;
  update public.lw_players set role = 'villageois', traitor = false, alive = true where code = g.code;
  update public.lw_games set phase = 'lobby', step = -1, night = 0, qid = null, label = '', ends_at = null, gauge = 100, log = '[]', clue = null, candidates = null, vote_round = 1, verdict = null, outcome = null, questions = p_questions, strict = coalesce(p_strict, false) where code = g.code;
  return public.lw_host_state(p_code, p_token);
end $$;
create or replace function public.lw_kick(p_code text, p_token uuid, p_player uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; begin g := public.lw_host(p_code, p_token); if g.phase <> 'lobby' then raise exception 'GAME_STARTED'; end if;
  delete from public.lw_players where id = p_player and code = g.code; return public.lw_host_state(p_code, p_token); end $$;

-- ───────── Joueurs ─────────
create or replace function public.lw_join(p_code text, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); c text := upper(trim(p_code)); g public.lw_games; p public.lw_players; begin
  select * into g from public.lw_games where code = c for update; if not found then raise exception 'GAME_NOT_FOUND'; end if;
  if length(n) < 2 or length(n) > 16 then raise exception 'NAME_INVALID'; end if;
  if g.outcome is not null then raise exception 'GAME_STARTED'; end if;
  if (select count(*) from public.lw_players where code = c) >= 120 then raise exception 'GAME_FULL'; end if;
  begin insert into public.lw_players (code, name) values (c, n) returning * into p; exception when unique_violation then raise exception 'NAME_TAKEN'; end;
  return jsonb_build_object('id', p.id, 'token', p.token, 'code', c, 'name', p.name); -- un retardataire est toujours villageois
end $$;

create or replace function public.lw_answer(p_code text, p_token uuid, p_qid text, p_choice jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; p public.lw_players; r public.lw_rounds; q jsonb; ok boolean; pts int := 0; el numeric; tot numeric; t timestamptz := clock_timestamp(); begin
  select * into p from public.lw_players where token = p_token and code = upper(p_code); if not found then raise exception 'PLAYER_UNKNOWN'; end if;
  select * into g from public.lw_games where code = p.code; select * into r from public.lw_rounds where code = p.code and qid = p_qid;
  if not found or g.qid is distinct from p_qid or r.revealed_at is not null or t > r.ends_at + interval '1200 milliseconds' then raise exception 'TOO_LATE'; end if;
  if jsonb_typeof(p_choice) is distinct from 'array' or jsonb_array_length(p_choice) <> 1 then raise exception 'BAD_CHOICE'; end if;
  q := public.lw_q(g, p_qid); ok := p_choice = q->'correct'; el := greatest(0, extract(epoch from t - r.started_at)); tot := extract(epoch from r.ends_at - r.started_at);
  if ok then pts := (q->>'points')::int + round(250 * greatest(0, 1 - el / tot))::int; end if;
  insert into public.lw_answers values (p.code, p_qid, p.id, p_choice, ok, pts, (el * 1000)::int, p.alive) on conflict do nothing; if not found then raise exception 'ALREADY_ANSWERED'; end if;
  return jsonb_build_object('accepted', true);
end $$;

create or replace function public.lw_act(p_code text, p_token uuid, p_kind text, p_target uuid, p_choice int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; p public.lw_players; t public.lw_players; k text; n int; begin
  select * into p from public.lw_players where token = p_token and code = upper(p_code); if not found then raise exception 'PLAYER_UNKNOWN'; end if;
  select * into g from public.lw_games where code = p.code for share;
  if not p.alive then raise exception 'ELIMINATED'; end if;
  if p_kind <> 'rumeur' and (g.phase <> p_kind or clock_timestamp() > g.ends_at + interval '1200 milliseconds') then raise exception 'TOO_LATE'; end if;
  if p_target is not null then select * into t from public.lw_players where id = p_target and code = p.code and alive; if not found then raise exception 'BAD_TARGET'; end if; end if;
  -- Le serveur décide du sens de l'action selon le vrai rôle : un téléphone trafiqué n'obtient rien de plus.
  if p_kind = 'loups' then k := case when p.role = 'loup' then 'sabotage' else 'reve' end; if p_choice is null or p_choice not between 0 and 2 then raise exception 'BAD_CHOICE'; end if; p_target := null;
  elsif p_kind = 'voyante' then k := case when p.role = 'voyante' then 'vision' else 'intuition' end; if p_target is null or p_target = p.id then raise exception 'BAD_TARGET'; end if;
  elsif p_kind = 'vote' then k := 'vote' || g.vote_round; if p_target is null or p_target = p.id or (g.vote_round = 2 and not p_target = any (g.candidates)) then raise exception 'BAD_TARGET'; end if;
    if exists (select 1 from public.lw_done where code = g.code and key = 'verdict' || g.night) then raise exception 'TOO_LATE'; end if;
  elsif p_kind = 'rumeur' then k := 'rumeur';
    if not p.traitor or p_target is null or p_target = p.id or not exists (select 1 from public.lw_done where code = g.code and key = 'twist') then raise exception 'FORBIDDEN'; end if;
    if g.phase in ('vote','verdict','board','fin') then raise exception 'TOO_LATE'; end if;
    if exists (select 1 from public.lw_actions where code = g.code and kind = 'rumeur') then raise exception 'ALREADY_ANSWERED'; end if;
  else raise exception 'BAD_KIND'; end if;
  insert into public.lw_actions (code, night, kind, player_id, target, choice) values (g.code, g.night, k, p.id, p_target, p_choice) on conflict do nothing; if not found then raise exception 'ALREADY_ANSWERED'; end if;
  return jsonb_build_object('accepted', true);
end $$;

create or replace function public.lw_say(p_code text, p_token uuid, p_msg text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.lw_players; m text := trim(coalesce(p_msg, '')); begin
  select * into p from public.lw_players where token = p_token and code = upper(p_code); if not found then raise exception 'PLAYER_UNKNOWN'; end if;
  if p.role <> 'loup' or not p.alive then raise exception 'FORBIDDEN'; end if; if length(m) not between 1 and 80 then raise exception 'BAD_MESSAGE'; end if;
  if (select count(*) from public.lw_chat where player_id = p.id and at > clock_timestamp() - interval '10 seconds') >= 5 then raise exception 'TOO_FAST'; end if;
  insert into public.lw_chat (code, player_id, msg) values (p.code, p.id, m); return jsonb_build_object('accepted', true);
end $$;

create or replace function public.lw_state(p_code text, p_token uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.lw_games; p public.lw_players; q jsonb; k record; twisted boolean; done boolean; fin boolean; begin
  select * into p from public.lw_players where token = p_token and code = upper(p_code); if not found then raise exception 'PLAYER_UNKNOWN'; end if;
  select * into g from public.lw_games where code = p.code; fin := g.outcome is not null;
  select * into k from public.lw_ranking(p.code, fin) r where r.id = p.id;
  twisted := exists (select 1 from public.lw_done where code = g.code and key = 'twist');
  if g.phase = 'question' then q := public.lw_q(g, g.qid); end if;
  done := exists (select 1 from public.lw_actions where code = g.code and night = g.night and player_id = p.id and kind = any (case g.phase when 'loups' then array['sabotage','reve'] when 'voyante' then array['vision','intuition'] when 'vote' then array['vote' || g.vote_round] else array[]::text[] end));
  return jsonb_build_object('phase', g.phase, 'step', g.step, 'night', g.night, 'label', case when g.phase in ('question','reveal') then '' else g.label end, 'gauge', g.gauge, 'outcome', g.outcome, 'round', g.vote_round,
    'remaining', case when g.ends_at is not null then greatest(0, (extract(epoch from g.ends_at - clock_timestamp()) * 1000)::int) end,
    'id', p.id, 'name', p.name, 'alive', p.alive, 'score', k.score, 'rank', k.rank, 'good', k.good,
    'role', case when g.phase <> 'lobby' then case when p.traitor and (twisted or fin) then public.lw_face(p) else p.role end end, 'done', done,
    'people', (select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'alive', o.alive, 'role', case when fin or not o.alive then case when twisted then public.lw_face(o) else o.role end end) order by lower(o.name)) from public.lw_players o where o.code = g.code),
    'question', q - 'correct' - 'reveal', 'choice', case when g.phase = 'question' then (select a.choice from public.lw_answers a where a.code = g.code and a.qid = g.qid and a.player_id = p.id) end,
    'results', case when g.phase = 'reveal' then (select jsonb_agg(jsonb_build_object('reveal', public.lw_q(g, x.id)->'reveal', 'answered', a.player_id is not null, 'correct', coalesce(a.correct, false), 'points', coalesce(a.points, 0)) order by x.o)
      from unnest(string_to_array(g.label, ',')) with ordinality x(id, o) left join public.lw_answers a on a.code = g.code and a.qid = x.id and a.player_id = p.id) end,
    'clue', case when g.phase in ('reveal','twist','debat','vote') then to_jsonb(g.clue) end, 'candidates', case when g.phase = 'vote' and g.vote_round = 2 then to_jsonb(g.candidates) end, 'verdict', case when g.phase = 'verdict' then g.verdict end,
    'votes', (select coalesce(jsonb_agg(jsonb_build_object('night', a.night, 'name', t.name, 'wolf', case when fin or not t.alive then t.role = 'loup' end) order by a.night, a.kind), '[]') from public.lw_actions a join public.lw_players t on t.id = a.target where a.player_id = p.id and a.kind like 'vote%'),
    'bonus', case when fin then (select coalesce(sum(points), 0) from public.lw_bonus where player_id = p.id) end,
    -- Section privée : construite selon le rôle réel du demandeur, absente pour tous les autres.
    'pack', case when p.role = 'loup' and g.phase <> 'lobby' then (select jsonb_agg(o.name order by o.name) from public.lw_players o where o.code = g.code and o.role = 'loup' and o.id <> p.id) end,
    'chat', case when p.role = 'loup' and g.phase <> 'lobby' then (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'who', c.name, 'msg', c.msg) order by c.id), '[]') from (select c.id, o.name, c.msg from public.lw_chat c join public.lw_players o on o.id = c.player_id where c.code = g.code order by c.id desc limit 12) c) end,
    'visions', case when p.role = 'voyante' and g.phase <> 'lobby' then (select coalesce(jsonb_agg(jsonb_build_object('night', a.night, 'name', t.name, 'wolf', t.role = 'loup') order by a.night), '[]') from public.lw_actions a join public.lw_players t on t.id = a.target where a.player_id = p.id and a.kind = 'vision') end,
    'omen', p.role = 'voyante' and twisted, 'rumor_used', case when p.traitor and twisted then exists (select 1 from public.lw_actions where code = g.code and kind = 'rumeur') end);
end $$;

-- Droits : seulement les fonctions du jeu.
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'lw\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('lw_create','lw_host_state','lw_host_step','lw_reset','lw_kick','lw_join','lw_answer','lw_act','lw_say','lw_state') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop; end $$;
notify pgrst, 'reload schema';
