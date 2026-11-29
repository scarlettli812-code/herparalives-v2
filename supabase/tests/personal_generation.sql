-- Run against an isolated database with Supabase roles and the personal-life migrations.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  guest_id uuid := gen_random_uuid();
  test_id uuid := gen_random_uuid();
  other_job uuid := gen_random_uuid();
  job jsonb;
  claimed jsonb;
  staged jsonb := '{"version":"personal-v1.0.0","creation":{}}';
begin
  insert into auth.users(id) values (owner_id),(guest_id);
  insert into public.personal_beta_credits values (owner_id,2);
  job := public.update_personal_generation(guest_id,test_id,'enqueue',staged);
  assert job->>'error' = 'eligibility';
  job := public.update_personal_generation(owner_id,test_id,'enqueue',staged);
  assert job->>'status' = 'queued';
  job := public.update_personal_generation(owner_id,test_id,'enqueue',staged);
  assert (select remaining = 1 from public.personal_beta_credits where user_id = owner_id);
  job := public.update_personal_generation(owner_id,other_job,'enqueue',staged);
  assert job->>'error' = 'active';
  job := public.update_personal_generation(guest_id,test_id,'claim','{}');
  assert job->>'error' = 'missing';
  claimed := public.update_personal_generation(owner_id,test_id,'claim','{}');
  assert claimed->>'status' = 'running' and claimed->>'lease' is not null;
  job := public.update_personal_generation(owner_id,test_id,'claim','{}');
  assert job->>'error' = 'busy';
  job := public.update_personal_generation(owner_id,test_id,'commit',jsonb_build_object('lease',claimed->'lease','blueprint','{}'::jsonb));
  assert (job->>'stage')::int = 1;
  claimed := public.update_personal_generation(owner_id,test_id,'claim','{}');
  update public.personal_generation_jobs set lease_until = now() - interval '1 second' where id = test_id;
  job := public.update_personal_generation(owner_id,test_id,'claim','{}');
  assert job->>'lease' <> claimed->>'lease' and job->>'stage' = '1';
  job := public.update_personal_generation(owner_id,test_id,'commit',jsonb_build_object('lease',claimed->'lease','candidate','{}'::jsonb));
  assert job->>'error' = 'busy';
  claimed := public.update_personal_generation(owner_id,test_id,'cancel','{}');
  assert claimed->>'status' = 'cancelled';
  assert (select remaining = 2 from public.personal_beta_credits where user_id = owner_id);
  assert not exists (select from public.personal_generation_jobs where id = test_id);
  assert (public.update_personal_generation(owner_id,test_id,'publish','{}'))->>'error' = 'missing';
  assert not has_table_privilege('anon','public.personal_generation_jobs','SELECT');
  assert not has_table_privilege('authenticated','public.personal_generation_jobs','SELECT');
  assert not has_function_privilege('authenticated','public.update_personal_generation(uuid,uuid,text,jsonb)','EXECUTE');
  assert public.claim_personal_model_call(guest_id,'coach') is null;
  assert public.claim_personal_model_call(owner_id,'coach') is not null;
end;
$$;
rollback;
