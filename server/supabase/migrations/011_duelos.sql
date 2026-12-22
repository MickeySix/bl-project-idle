-- 011 PvP ao vivo com convite (Mickey, 2026-12-22): um jogador desafia, o outro aceita na conta dele e os dois veem a mesma partida.
-- Aqui só ficam os convites; a partida passa pelo Realtime (canal duelo:<id>, id aleatório que só os dois recebem). Sem prêmio.
create table if not exists public.duelos (
  id uuid primary key default gen_random_uuid(),
  de uuid not null references auth.users(id) on delete cascade,
  para uuid not null references auth.users(id) on delete cascade,
  de_nome text not null, para_nome text not null,
  size integer not null check (size between 1 and 4),
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'recusado', 'cancelado')),
  criado_em timestamptz not null default now(), resp_em timestamptz
);
create index if not exists duelos_para_i on public.duelos (para, criado_em desc);
create index if not exists duelos_de_i on public.duelos (de, criado_em desc);
create table if not exists public.duelo_online (user_id uuid primary key references auth.users(id) on delete cascade, visto timestamptz not null default now());
alter table public.duelos enable row level security;
alter table public.duelo_online enable row level security;
revoke all on public.duelos, public.duelo_online from anon, authenticated;

create or replace function public.duelo_criar(p_user text, p_size integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a public.profiles; b public.profiles; n int; v timestamptz; r uuid;
begin
  if me is null then return jsonb_build_object('ok', false, 'msg', 'Sessão expirada. Entre de novo.'); end if;
  if p_size is null or p_size not between 1 and 4 then return jsonb_build_object('ok', false, 'msg', 'Modo inválido.'); end if;
  select * into a from public.profiles where user_id = me;
  if not found or coalesce(a.banido, false) then return jsonb_build_object('ok', false, 'msg', 'Conta bloqueada.'); end if;
  select * into b from public.profiles where username = lower(trim(coalesce(p_user, '')));
  if not found or coalesce(b.banido, false) then return jsonb_build_object('ok', false, 'msg', 'Não achei esse usuário. Confira com o seu amigo.'); end if;
  if b.user_id = me then return jsonb_build_object('ok', false, 'msg', 'Esse é você. Digite o usuário do seu amigo.'); end if;
  if (select count(*) from public.duelos where de = me and criado_em > now() - interval '1 minute') >= 6 then return jsonb_build_object('ok', false, 'msg', 'Muitos desafios seguidos. Espere um minuto.'); end if;
  if exists (select 1 from public.duelos where de = me and para = b.user_id and status = 'recusado' and resp_em > now() - interval '20 seconds') then return jsonb_build_object('ok', false, 'msg', b.username || ' acabou de recusar. Espere um pouco.'); end if;
  select count(*) into n from public.saves s, jsonb_array_elements(case when jsonb_typeof(s.state->'roster') = 'array' then s.state->'roster' else '[]'::jsonb end) p where s.user_id = b.user_id and coalesce(p->>'temp', 'false') <> 'true';
  if n < p_size then return jsonb_build_object('ok', false, 'msg', b.username || ' tem ' || n || ' jogador(es): escolha um modo menor.'); end if;
  select visto into v from public.duelo_online where user_id = b.user_id;
  if v is null or v < now() - interval '90 seconds' then return jsonb_build_object('ok', false, 'off', true, 'msg', b.username || ' não está com o jogo aberto agora.'); end if;
  update public.duelos set status = 'cancelado', resp_em = now() where de = me and status = 'pendente';
  insert into public.duelos (de, para, de_nome, para_nome, size) values (me, b.user_id, a.username, b.username, p_size) returning id into r;
  return jsonb_build_object('ok', true, 'id', r, 'nome', b.username, 'size', p_size);
end $$;

-- consulta leve do jogo aberto: marca presença, traz convites que chegaram e a situação do meu
create or replace function public.duelo_ver() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i jsonb; o jsonb;
begin
  if me is null then return jsonb_build_object('ok', false); end if;
  insert into public.duelo_online as d (user_id) values (me) on conflict (user_id) do update set visto = now() where d.visto < now() - interval '15 seconds';
  select jsonb_build_object('id', id, 'nome', de_nome, 'size', size, 's', greatest(0, 90 - extract(epoch from now() - criado_em))::int) into i
    from public.duelos where para = me and status = 'pendente' and criado_em > now() - interval '90 seconds' order by criado_em desc limit 1;
  select jsonb_build_object('id', id, 'nome', para_nome, 'size', size, 'status', case when status = 'pendente' and criado_em < now() - interval '95 seconds' then 'expirado' else status end) into o
    from public.duelos where de = me and criado_em > now() - interval '5 minutes' order by criado_em desc limit 1;
  return jsonb_build_object('ok', true, 'in', i, 'out', o);
end $$;

create or replace function public.duelo_resp(p_id uuid, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d public.duelos;
begin
  update public.duelos set status = case when p_ok then 'aceito' else 'recusado' end, resp_em = now()
    where id = p_id and para = auth.uid() and status = 'pendente' and criado_em > now() - interval '95 seconds' returning * into d;
  if not found then return jsonb_build_object('ok', false, 'msg', 'Esse desafio já acabou.'); end if;
  return jsonb_build_object('ok', true, 'id', d.id, 'nome', d.de_nome, 'size', d.size);
end $$;

create or replace function public.duelo_cancelar(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.duelos set status = 'cancelado', resp_em = now() where id = p_id and de = auth.uid() and status = 'pendente';
  return found;
end $$;

revoke all on function public.duelo_criar(text, integer), public.duelo_ver(), public.duelo_resp(uuid, boolean), public.duelo_cancelar(uuid) from public, anon;
grant execute on function public.duelo_criar(text, integer), public.duelo_ver(), public.duelo_resp(uuid, boolean), public.duelo_cancelar(uuid) to authenticated;
