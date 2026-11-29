create table public.personal_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bundle jsonb not null check (jsonb_typeof(bundle) = 'object'),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.personal_journeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id uuid not null,
  choice_ids text[] not null default '{}' check (cardinality(choice_ids) <= 32),
  revision integer not null default 0 check (revision >= 0),
  completed boolean not null default false,
  reflection jsonb,
  reflection_version integer,
  reflection_status text not null default 'idle'
    check (reflection_status in ('idle', 'generating', 'ready', 'failed')),
  reflection_started_at timestamptz,
  reflection_attempts integer not null default 0,
  reflection_note jsonb,
  created_at timestamptz not null default now(),
  foreign key (user_id, story_id) references public.personal_stories(user_id, id) on delete cascade
);

create index personal_journeys_owner_date on public.personal_journeys (user_id, created_at desc);
alter table public.personal_stories enable row level security;
alter table public.personal_journeys enable row level security;
revoke all on public.personal_stories, public.personal_journeys from public, anon, authenticated;
grant select, insert on public.personal_stories to service_role;
grant select, insert, update on public.personal_journeys to service_role;

create function public.claim_personal_reflection(owner_id uuid, journey_id uuid, requested_version integer)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  picked_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('personal-reflection:' || owner_id::text, 0));
  if exists (select from public.personal_journeys where user_id = owner_id
    and reflection_status = 'generating' and reflection_started_at > now() - interval '3 minutes') then
    return null;
  end if;
  if (select count(*) from public.personal_journeys where user_id = owner_id
    and reflection_started_at > now() - interval '1 hour') >= 8 then
    return null;
  end if;

  update public.personal_journeys
  set reflection_status = 'generating',
      reflection_version = requested_version,
      reflection_started_at = now(),
      reflection_attempts = reflection_attempts + 1
  where id = journey_id and user_id = owner_id and completed
    and (reflection_status <> 'ready' or reflection_version is distinct from requested_version)
    and (reflection_started_at is null or reflection_started_at < now() - interval '12 seconds')
    and reflection_attempts < 5
  returning id into picked_id;
  return picked_id;
end;
$$;
revoke all on function public.claim_personal_reflection(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_personal_reflection(uuid, uuid, integer) to service_role;
