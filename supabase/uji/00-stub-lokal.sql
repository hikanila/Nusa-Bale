-- ⚠️ HANYA UNTUK PENGUJIAN DI POSTGRES LOKAL. JANGAN dijalankan di Supabase.
-- Meniru bagian Supabase yang dipakai skema: peran anon/authenticated,
-- skema auth, tabel auth.users, dan fungsi auth.uid().
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'
);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
