-- The website's database login, openroles_web: read-only, for the public server on Vercel
-- (docs/PUBLIC-SITE.md, "Database logins").
--
-- Run it in the Supabase SQL editor, as the owner (postgres), after a refresh has made the tables
-- (the GitHub refresh, or `npm run refresh`). Running it again changes nothing, except the password
-- when you put a new one in.
--
--   1. Replace CHANGE_ME below with a long random password. Do not commit the edited file.
--   2. Run the whole file.
--   3. In Vercel, set DATABASE_URL to this login's transaction-pooler string (port 6543), from the
--      project's Connect dialog with the user changed to openroles_web.<project ref> and your password.
--
-- What the login may do: read six tables, nothing else. Row-level security is on for every table
-- (src/store.ts), so each also gets a policy letting this login read its rows. Writing is refused
-- twice over: no table grants it, and every transaction of this login is read-only.

-- The login. Created once; the password is set on every run.
do $$ begin
  if not exists (select from pg_roles where rolname = 'openroles_web') then
    create role openroles_web;
  end if;
end $$;
alter role openroles_web with login password 'CHANGE_ME';

-- Read the tables the site uses. Tables added later get no grant until this file names them.
grant usage on schema public to openroles_web;
grant select on jobs, companies, company_text, runs, settings, schema_info to openroles_web;

-- Row-level security: without a policy the login would read no rows at all.
do $$ declare t text; begin
  foreach t in array array['jobs', 'companies', 'company_text', 'runs', 'settings', 'schema_info'] loop
    execute format('drop policy if exists openroles_web_read on %I', t);
    execute format('create policy openroles_web_read on %I for select to openroles_web using (true)', t);
  end loop;
end $$;

-- Every session of the login: a query running over 5 seconds is stopped, and nothing can be written.
alter role openroles_web set statement_timeout = '5s';
alter role openroles_web set default_transaction_read_only = on;

-- To check: six tables, each with SELECT only.
--   select table_name, privilege_type from information_schema.role_table_grants where grantee = 'openroles_web';
