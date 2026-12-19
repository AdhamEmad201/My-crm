-- ============================================================================
-- Authentication, Roles & RLS Policies for Real Estate CRM
-- Uses `public.profiles` (id, full_name, email, role, monthly_target, is_active, created_at)
-- Safe to run multiple times (idempotent) in Supabase SQL Editor.
-- ============================================================================

-- 1. Helper function to check if the current authenticated user is an active Admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

-- 2. Helper function to check if the current authenticated user is active
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active = true
  );
$$;

-- 3. Auto-create a row in public.profiles when a new Auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role, monthly_target, is_active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.email,
    'sales',
    0,
    true
  )
  on conflict (id) do update
    set full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name),
        email = coalesce(excluded.email, public.profiles.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 4. Enable RLS on all core tables
alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.lead_notes enable row level security;
alter table public.app_settings enable row level security;

-- ==================== PROFILES POLICIES ====================
drop policy if exists "Team full access profiles" on public.profiles;
drop policy if exists "Users read own or team profiles" on public.profiles;
drop policy if exists "Admins insert profiles" on public.profiles;
drop policy if exists "Admins update any profile" on public.profiles;
drop policy if exists "Admins delete profiles" on public.profiles;

-- Every authenticated user can read their own profile (needed to check is_active on login)
-- Active users can read all team profiles (for rep assignment dropdowns)
create policy "Users read own or team profiles" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_active_user());

-- Admins can insert profiles (e.g., after tempClient.auth.signUp)
create policy "Admins insert profiles" on public.profiles
  for insert to authenticated
  with check (public.is_admin() or id = auth.uid());

-- Only Admins can update role, monthly_target, and is_active across profiles
create policy "Admins update any profile" on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Only Admins can delete profiles
create policy "Admins delete profiles" on public.profiles
  for delete to authenticated
  using (public.is_admin() and id <> auth.uid());

-- ==================== LEADS POLICIES ====================
drop policy if exists "Team full access leads" on public.leads;
drop policy if exists "Active users read leads" on public.leads;
drop policy if exists "Active users insert leads" on public.leads;
drop policy if exists "Active users update leads" on public.leads;
drop policy if exists "Admins delete leads" on public.leads;

create policy "Active users read leads" on public.leads
  for select to authenticated
  using (public.is_active_user());

create policy "Active users insert leads" on public.leads
  for insert to authenticated
  with check (public.is_active_user());

create policy "Active users update leads" on public.leads
  for update to authenticated
  using (public.is_active_user())
  with check (public.is_active_user());

create policy "Admins delete leads" on public.leads
  for delete to authenticated
  using (public.is_admin());

-- ==================== LEAD_NOTES POLICIES ====================
drop policy if exists "Team full access lead_notes" on public.lead_notes;
drop policy if exists "Active users read lead_notes" on public.lead_notes;
drop policy if exists "Active users insert lead_notes" on public.lead_notes;
drop policy if exists "Admins delete lead_notes" on public.lead_notes;

create policy "Active users read lead_notes" on public.lead_notes
  for select to authenticated
  using (public.is_active_user());

create policy "Active users insert lead_notes" on public.lead_notes
  for insert to authenticated
  with check (public.is_active_user());

create policy "Admins delete lead_notes" on public.lead_notes
  for delete to authenticated
  using (public.is_admin());

-- ==================== APP_SETTINGS POLICIES ====================
drop policy if exists "Team full access app_settings" on public.app_settings;
drop policy if exists "Active users read app_settings" on public.app_settings;
drop policy if exists "Admins write app_settings" on public.app_settings;

create policy "Active users read app_settings" on public.app_settings
  for select to authenticated
  using (public.is_active_user());

create policy "Admins write app_settings" on public.app_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
