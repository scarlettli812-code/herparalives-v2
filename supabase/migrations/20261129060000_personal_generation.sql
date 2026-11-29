create table public.personal_beta_credits (
  user_id uuid primary key references auth.users on delete cascade,
  remaining integer not null check (remaining >= 0)
);

create table public.personal_generation_jobs (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  creation jsonb not null,
  version text not null,
  status text not null default 'draft' check (status in ('draft','queued','running','failed','ready','cancelled')),
  stage integer not null default 0 check (stage between 0 and 11),
  attempts integer not null default 0,
  reserved boolean not null default false,
  lease uuid,
  lease_until timestamptz,
  blueprint jsonb,
  candidate jsonb,
  chapters jsonb not null default '[]',
  issues jsonb,
  story_id uuid,
  updated_at timestamptz not null default now()
);

create index personal_generation_owner_date on public.personal_generation_jobs(user_id, updated_at desc);
create unique index personal_generation_one_active on public.personal_generation_jobs(user_id) where reserved;
create table public.personal_model_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('coach','profile','blueprint','chapter','audit','reflection')),
  created_at timestamptz not null default now(),
  duration_ms integer,
  outcome text,
  input_tokens integer,
  output_tokens integer
);
create index personal_model_usage_owner on public.personal_model_usage(user_id, created_at);
alter table public.personal_beta_credits enable row level security;
alter table public.personal_generation_jobs enable row level security;
alter table public.personal_model_usage enable row level security;
revoke all on public.personal_beta_credits, public.personal_generation_jobs, public.personal_model_usage from public, anon, authenticated;
grant select, insert, update, delete on public.personal_beta_credits, public.personal_generation_jobs, public.personal_model_usage to service_role;
grant delete on public.personal_stories to service_role;
alter table public.personal_journeys add column intention text;
alter table public.personal_journeys add column last_reviewed integer not null default 0;
alter table public.personal_journeys add column last_feedback integer not null default 0;
alter table public.personal_journeys add column scene_index integer not null default 0;
alter table public.personal_journeys add column started boolean not null default false;
alter table public.personal_journeys add column reflection_consent boolean not null default false;
update public.personal_journeys set last_feedback = revision, last_reviewed = revision, started = true where revision > 0;
alter table public.personal_journeys add constraint personal_journeys_reading_progress
  check (last_feedback between 0 and revision and last_reviewed between 0 and revision and scene_index between 0 and 20);
alter table public.personal_journeys add constraint personal_journeys_intention_length check (length(intention) <= 120);

create function public.claim_personal_model_call(owner_id uuid, call_kind text)
returns bigint language plpgsql security invoker set search_path = ''
as $$
declare
  call_id bigint;
  call_limit integer := case call_kind when 'coach' then 12 when 'profile' then 6 when 'reflection' then 8 else 28 end;
begin
  perform pg_advisory_xact_lock(hashtextextended('personal-model:' || owner_id::text, 0));
  if not exists (select from public.personal_beta_credits where user_id = owner_id) then return null; end if;
  if (select count(*) from public.personal_model_usage where user_id = owner_id and kind = call_kind
        and created_at > now() - interval '1 hour') >= call_limit
    or (select count(*) from public.personal_model_usage where user_id = owner_id
        and created_at > now() - interval '1 day') >= 70 then
    return null;
  end if;
  insert into public.personal_model_usage(user_id, kind) values(owner_id, call_kind) returning id into call_id;
  return call_id;
end;
$$;

create function public.update_personal_generation(owner_id uuid, job_id uuid, operation text, payload jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  job public.personal_generation_jobs%rowtype;
  balance integer;
  published_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('personal-generation:' || owner_id::text, 0));
  select remaining into balance from public.personal_beta_credits where user_id = owner_id for update;
  select * into job from public.personal_generation_jobs where id = job_id and user_id = owner_id for update;
  if operation in ('draft','enqueue','retry') and balance is null then return '{"error":"eligibility"}'; end if;

  if operation in ('draft','enqueue') then
    if job.id is null then
      if (select count(*) from public.personal_generation_jobs where user_id = owner_id and status = 'draft') >= 12
        then return '{"error":"draft_limit"}'; end if;
      insert into public.personal_generation_jobs(id,user_id,creation,version)
      values(job_id,owner_id,payload->'creation',payload->>'version') on conflict do nothing returning * into job;
      if job.id is null then return '{"error":"missing"}'; end if;
    elsif job.status = 'draft' then
      update public.personal_generation_jobs set creation = payload->'creation', version = payload->>'version', updated_at = now()
      where id = job.id returning * into job;
    end if;
  elsif operation = 'delete_story' then
    delete from public.personal_stories where id = job_id and user_id = owner_id;
    delete from public.personal_generation_jobs where story_id = job_id and user_id = owner_id;
    return '{}';
  end if;
  if job.id is null then return '{"error":"missing"}'; end if;

  if (operation = 'enqueue' and job.status = 'draft') or (operation = 'retry' and job.status = 'failed') then
    if balance < 1 then return '{"error":"credits"}'; end if;
    if exists(select from public.personal_generation_jobs where user_id = owner_id and reserved and id <> job.id)
      then return '{"error":"active"}'; end if;
    update public.personal_beta_credits set remaining = remaining - 1 where user_id = owner_id;
    update public.personal_generation_jobs set status = 'queued', reserved = true, attempts = 0, updated_at = now()
      where id = job.id returning * into job;
  elsif operation = 'cancel' and job.status <> 'ready' then
    if job.reserved then update public.personal_beta_credits set remaining = remaining + 1 where user_id = owner_id; end if;
    delete from public.personal_generation_jobs where id = job.id;
    return jsonb_build_object('id', job.id, 'status', 'cancelled');
  elsif operation = 'claim' then
    if job.status not in ('queued','running') or not job.reserved or
      coalesce(job.lease_until > now(), false) then return '{"error":"busy"}'; end if;
    if job.attempts >= 4 then
      update public.personal_beta_credits set remaining = remaining + 1 where user_id = owner_id;
      update public.personal_generation_jobs set status = 'failed', reserved = false, lease = null, lease_until = null, updated_at = now()
        where id = job.id returning * into job;
      return to_jsonb(job);
    end if;
    update public.personal_generation_jobs set status = 'running', attempts = attempts + 1, lease = gen_random_uuid(),
      lease_until = now() + interval '70 seconds', updated_at = now()
      where id = job.id returning * into job;
  elsif operation in ('commit','repair','failure','publish','defer') then
    if job.status <> 'running' or job.lease is null or job.lease::text <> coalesce(payload->>'lease', '') or job.lease_until < now()
      then return '{"error":"busy"}'; end if;
    if operation = 'publish' and job.stage = 10 then
      insert into public.personal_stories(user_id,bundle) values(owner_id,payload->'bundle') returning id into published_id;
      update public.personal_generation_jobs set story_id = published_id, status = 'ready', stage = 11, reserved = false,
        lease = null, lease_until = null, candidate = null, issues = null, blueprint = null, chapters = '[]', updated_at = now()
        where id = job.id returning * into job;
    elsif operation = 'commit' then
      update public.personal_generation_jobs set
        blueprint = coalesce(payload->'blueprint', blueprint),
        candidate = case when job.stage % 2 = 1 then payload->'candidate' end,
        chapters = case when job.stage > 0 and job.stage % 2 = 0 then chapters || jsonb_build_array(candidate) else chapters end,
        status = 'queued', stage = stage + 1, attempts = case when job.stage > 0 and job.stage % 2 = 1 then attempts else 0 end,
        lease = null, lease_until = null, issues = null, updated_at = now()
        where id = job.id returning * into job;
    elsif operation = 'repair' and job.attempts < 4 then
      update public.personal_generation_jobs set status = 'queued', stage = stage - 1, issues = payload->'issues',
        candidate = null, lease = null, lease_until = null, updated_at = now()
        where id = job.id returning * into job;
    elsif operation = 'failure' and job.attempts < 4 then
      update public.personal_generation_jobs set status = 'queued', lease = null, lease_until = null, updated_at = now()
        where id = job.id returning * into job;
    else
      update public.personal_beta_credits set remaining = remaining + 1 where user_id = owner_id;
      update public.personal_generation_jobs set status = 'failed', reserved = false, lease = null,
        lease_until = null, updated_at = now()
        where id = job.id returning * into job;
    end if;
  end if;
  return to_jsonb(job);
end;
$$;

revoke all on function public.claim_personal_model_call(uuid,text), public.update_personal_generation(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.claim_personal_model_call(uuid,text), public.update_personal_generation(uuid,uuid,text,jsonb) to service_role;
