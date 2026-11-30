-- WERTHAUS portfolio. This migration contains structure only, never customer data.
begin;
create schema if not exists werthaus_private;
revoke all on schema werthaus_private from public, anon, authenticated;

create table if not exists werthaus_private.members (
 user_id uuid primary key references auth.users(id),
 role text not null check(role in ('owner','editor','viewer')),
 active boolean not null default true
);
create table if not exists werthaus_private.allowed_emails (
 email text primary key check(email=lower(email)),
 role text not null check(role in ('owner','editor','viewer')),
 active boolean not null default true
);
create table if not exists werthaus_private.projects (
 code text primary key, body jsonb not null check(jsonb_typeof(body)='object'),
 version integer not null default 1 check(version>0), updated_at timestamptz not null default now()
);
create table if not exists werthaus_private.comments (
 id uuid primary key default gen_random_uuid(), project_code text not null references werthaus_private.projects(code),
 field text not null check(field in ('general','status','summary','current','pending','next','owner','dependencies','notes')),
 content text not null check(length(trim(content)) between 1 and 6000),
 state text not null default 'open' check(state in ('open','resolved')),
 author text not null, created_at timestamptz not null default now(), resolved_at timestamptz
);
create table if not exists werthaus_private.history (
 id uuid primary key default gen_random_uuid(), project_code text not null references werthaus_private.projects(code),
 kind text not null, summary text not null, author text not null, created_at timestamptz not null default now()
);
create index if not exists wh_comments_project_created on werthaus_private.comments(project_code,created_at desc);
create index if not exists wh_history_project_created on werthaus_private.history(project_code,created_at desc);
alter table werthaus_private.members enable row level security;
alter table werthaus_private.allowed_emails enable row level security;
alter table werthaus_private.projects enable row level security;
alter table werthaus_private.comments enable row level security;
alter table werthaus_private.history enable row level security;
revoke all on all tables in schema werthaus_private from public, anon, authenticated;

-- Only verified invited email addresses can establish membership on first login.
create or replace function werthaus_private.require_role(p_write boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare v_role text; v_email text;
begin
 if session_user in ('postgres','supabase_admin') or auth.role()='service_role' then return 'owner'; end if;
 if auth.uid() is null then raise exception using errcode='42501',message='Entre com sua conta para acessar o portfólio.'; end if;
 select lower(u.email) into v_email from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null;
 if v_email is null then raise exception using errcode='42501',message='Confirme seu e-mail para continuar.'; end if;
 insert into werthaus_private.members(user_id,role)
 select auth.uid(),a.role from werthaus_private.allowed_emails a where a.email=v_email and a.active
 on conflict(user_id) do nothing;
 select m.role into v_role from werthaus_private.members m where m.user_id=auth.uid() and m.active;
 if v_role is null or (p_write and v_role not in ('owner','editor')) then
  raise exception using errcode='42501',message='Sua conta não tem permissão para esta operação.';
 end if;
 return v_role;
end; $$;
revoke all on function werthaus_private.require_role(boolean) from public,anon,authenticated;

create or replace function werthaus_private.actor()
returns text language sql stable security definer set search_path='' as $$
 select coalesce(nullif(auth.jwt()->>'email',''),'Administração do portfólio');
$$;
revoke all on function werthaus_private.actor() from public,anon,authenticated;

create or replace function public.wh_portfolio_snapshot()
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform werthaus_private.require_role(false);
 return jsonb_build_object(
  'schema',2,'baseDate','2026-11-30','savedAt',now(),
  'projects',coalesce((select jsonb_agg(p.body || jsonb_build_object('code',p.code,'version',p.version,'updatedAt',p.updated_at) order by p.code) from werthaus_private.projects p),'[]'::jsonb),
  'comments',coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc) from werthaus_private.comments c),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc) from (select * from werthaus_private.history order by created_at desc limit 1500) h),'[]'::jsonb)
 );
end; $$;

create or replace function public.wh_portfolio_update_project(p_code text,p_expected_version integer,p_patch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_version integer; v_body jsonb; v_key text; v_value jsonb; v_item jsonb; v_changed text[];
begin
 perform werthaus_private.require_role(true);
 if jsonb_typeof(p_patch) is distinct from 'object' or p_patch='{}'::jsonb then raise exception using errcode='22023',message='Informe os campos a atualizar.'; end if;
 for v_key,v_value in select key,value from jsonb_each(p_patch) loop
  if v_key not in ('name','phase','status','badge','tone','summary','cardNext','current','pending','nextLabel','next','owner','due','dependencies','notes') then
   raise exception using errcode='22023',message='Campo não permitido.';
  end if;
  if v_key in ('current','pending','dependencies','notes') then
   if jsonb_typeof(v_value) is distinct from 'array' then raise exception using errcode='22023',message='A lista de itens é inválida.'; end if;
   if jsonb_array_length(v_value)>40 then raise exception using errcode='22023',message='Use até 40 itens por seção.'; end if;
   for v_item in select value from jsonb_array_elements(v_value) loop
    if jsonb_typeof(v_item) is distinct from 'string' or length(trim(v_item#>>'{}')) not between 1 and 4000 then raise exception using errcode='22023',message='Revise os textos da lista.'; end if;
   end loop;
  elsif v_key='phase' then
   if jsonb_typeof(v_value) is distinct from 'number' or (v_value#>>'{}') !~ '^[0-6]$' then raise exception using errcode='22023',message='Fase inválida.'; end if;
  else
   if jsonb_typeof(v_value) is distinct from 'string' or length(v_value#>>'{}')>4000 then raise exception using errcode='22023',message='Revise o texto informado.'; end if;
   if v_key in ('name','status','badge') and length(trim(v_value#>>'{}'))=0 then raise exception using errcode='22023',message='Preencha nome, situação e etiqueta.'; end if;
   if v_key='badge' and length(v_value#>>'{}')>100 then raise exception using errcode='22023',message='A etiqueta deve ter até 100 caracteres.'; end if;
   if v_key='tone' and (v_value#>>'{}') not in ('active','action','wait','suspended') then raise exception using errcode='22023',message='Tipo de situação inválido.'; end if;
  end if;
 end loop;
 select version,body into v_version,v_body from werthaus_private.projects where code=p_code for update;
 if not found then raise exception using errcode='P0002',message='Projeto não encontrado.'; end if;
 if p_expected_version is null or v_version<>p_expected_version then raise exception using errcode='40001',message='A ficha foi atualizada em outro dispositivo. Reabra-a antes de editar.'; end if;
 select array_agg(key order by key) into v_changed from jsonb_each(p_patch) where v_body->key is distinct from value;
 if v_changed is null then return public.wh_portfolio_snapshot(); end if;
 update werthaus_private.projects set body=body||p_patch,version=version+1,updated_at=now() where code=p_code;
 insert into werthaus_private.history(project_code,kind,summary,author) values(p_code,'edit','Atualizou campos da ficha: '||array_to_string(v_changed,', ')||'.',werthaus_private.actor());
 return public.wh_portfolio_snapshot();
end; $$;

create or replace function public.wh_portfolio_add_comment(p_code text,p_field text,p_content text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform werthaus_private.require_role(true);
 if p_field is null or p_field not in ('general','status','summary','current','pending','next','owner','dependencies','notes') then raise exception using errcode='22023',message='Escolha um ponto válido da ficha.'; end if;
 if p_content is null or length(trim(p_content)) not between 1 and 6000 then raise exception using errcode='22023',message='O comentário deve ter entre 1 e 6000 caracteres.'; end if;
 insert into werthaus_private.comments(project_code,field,content,author) values(p_code,p_field,trim(p_content),werthaus_private.actor());
 insert into werthaus_private.history(project_code,kind,summary,author) values(p_code,'comment','Registrou comentário em '||p_field||'.',werthaus_private.actor());
 return public.wh_portfolio_snapshot();
end; $$;

create or replace function public.wh_portfolio_set_comment_state(p_id uuid,p_state text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_code text; v_old text;
begin
 perform werthaus_private.require_role(true);
 if p_state is null or p_state not in ('open','resolved') then raise exception using errcode='22023',message='Estado de comentário inválido.'; end if;
 select project_code,state into v_code,v_old from werthaus_private.comments where id=p_id for update;
 if not found then raise exception using errcode='P0002',message='Comentário não encontrado.'; end if;
 if v_old=p_state then return public.wh_portfolio_snapshot(); end if;
 update werthaus_private.comments set state=p_state,resolved_at=case when p_state='resolved' then now() else null end where id=p_id;
 insert into werthaus_private.history(project_code,kind,summary,author) values(v_code,'comment',case when p_state='resolved' then 'Resolveu um comentário.' else 'Reabriu um comentário.' end,werthaus_private.actor());
 return public.wh_portfolio_snapshot();
end; $$;

revoke all on function public.wh_portfolio_snapshot() from public,anon;
revoke all on function public.wh_portfolio_update_project(text,integer,jsonb) from public,anon;
revoke all on function public.wh_portfolio_add_comment(text,text,text) from public,anon;
revoke all on function public.wh_portfolio_set_comment_state(uuid,text) from public,anon;
grant execute on function public.wh_portfolio_snapshot() to authenticated,service_role;
grant execute on function public.wh_portfolio_update_project(text,integer,jsonb) to authenticated,service_role;
grant execute on function public.wh_portfolio_add_comment(text,text,text) to authenticated,service_role;
grant execute on function public.wh_portfolio_set_comment_state(uuid,text) to authenticated,service_role;
commit;
