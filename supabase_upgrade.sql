-- ============================================================================
-- Real Estate Sales CRM & Team Leader Dashboard — Supabase Upgrade Migration
-- Aligned with existing `public.profiles` table:
--   id, full_name, email, role ('admin' | 'sales'), monthly_target, is_active, created_at
-- Safe to run multiple times (idempotent) in Supabase SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles (Sales Team Members & Admins)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text unique,
  role text not null default 'sales' check (role in ('admin', 'sales')),
  monthly_target numeric(14, 2) not null default 0,
  is_active boolean not null default true,
  last_assigned_at timestamptz,
  created_at timestamptz not null default now()
);

-- Safely ensure required columns exist on an already-created public.profiles table
alter table public.profiles
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists role text not null default 'sales',
  add column if not exists monthly_target numeric(14, 2) not null default 0,
  add column if not exists is_active boolean not null default true,
  add column if not exists last_assigned_at timestamptz,
  add column if not exists created_at timestamptz not null default now();

-- 2. Leads Table with normalized Egyptian phone (01xxxxxxxxx)
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  phone_normalized text,
  area text not null default 'غير محدد',
  budget numeric(14, 2) not null default 0,
  stage text not null default 'new' check (stage in ('new', 'contacted', 'followup', 'meeting', 'won', 'lost')),
  rep_id uuid references public.profiles(id) on delete set null,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  source text not null default 'إعلانات فيسبوك',
  next_follow_up date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.leads
  add column if not exists phone_normalized text,
  add column if not exists source text not null default 'إعلانات فيسبوك',
  add column if not exists updated_at timestamptz not null default now();

-- Egyptian phone normalization function: strips non-digits, converts +20/0020/20 to 01xxxxxxxxx
create or replace function public.normalize_egyptian_phone(raw_phone text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
begin
  if raw_phone is null then
    return null;
  end if;
  cleaned := regexp_replace(raw_phone, '[^0-9]', '', 'g');
  if cleaned like '0020%' then
    cleaned := substr(cleaned, 5);
  elsif cleaned like '20%' and length(cleaned) >= 12 then
    cleaned := substr(cleaned, 3);
  end if;
  if cleaned ~ '^1[0125][0-9]{8}$' then
    cleaned := '0' || cleaned;
  end if;
  return cleaned;
end;
$$;

-- Backfill phone_normalized for existing rows
update public.leads
set phone_normalized = public.normalize_egyptian_phone(phone)
where phone_normalized is null or phone_normalized = '';

-- Trigger to auto-normalize phone and update updated_at
create or replace function public.leads_before_write()
returns trigger
language plpgsql
as $$
begin
  new.phone_normalized := public.normalize_egyptian_phone(new.phone);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_leads_before_write on public.leads;
create trigger trg_leads_before_write
before insert or update on public.leads
for each row execute function public.leads_before_write();

-- Indexes for fast lookup & duplicate checking
create index if not exists idx_leads_phone_normalized on public.leads (phone_normalized);
create index if not exists idx_leads_stage on public.leads (stage);
create index if not exists idx_leads_rep_id on public.leads (rep_id);
create index if not exists idx_leads_next_follow_up on public.leads (next_follow_up);

-- 3. Lead Notes & System Activity Audit Trail
create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  text text not null,
  note_type text not null default 'manual' check (note_type in ('manual', 'system')),
  author_name text not null default 'مدير الفريق',
  created_at timestamptz not null default now()
);

alter table public.lead_notes
  add column if not exists note_type text not null default 'manual',
  add column if not exists author_name text not null default 'مدير الفريق';

create index if not exists idx_lead_notes_lead_id on public.lead_notes (lead_id, created_at desc);

-- 4. App Settings (Monthly Targets)
create table if not exists public.app_settings (
  id int primary key check (id = 1),
  target_amount numeric(14, 2) not null default 25000000,
  target_deals int not null default 8,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, target_amount, target_deals)
values (1, 25000000, 8)
on conflict (id) do nothing;

-- 5. Round-Robin Helper (excludes inactive profiles where is_active = false)
create or replace function public.next_round_robin_rep()
returns uuid
language plpgsql
security definer
as $$
declare
  chosen_id uuid;
begin
  select id into chosen_id
  from public.profiles
  where is_active = true
  order by coalesce(last_assigned_at, '1970-01-01'::timestamptz) asc, created_at asc
  limit 1;

  if chosen_id is not null then
    update public.profiles
    set last_assigned_at = now()
    where id = chosen_id;
  end if;

  return chosen_id;
end;
$$;

-- 6. Row Level Security (Authenticated team access)
alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.lead_notes enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "Team full access profiles" on public.profiles;
create policy "Team full access profiles" on public.profiles
  for all to authenticated using (true) with check (true);

drop policy if exists "Team full access leads" on public.leads;
create policy "Team full access leads" on public.leads
  for all to authenticated using (true) with check (true);

drop policy if exists "Team full access lead_notes" on public.lead_notes;
create policy "Team full access lead_notes" on public.lead_notes
  for all to authenticated using (true) with check (true);

drop policy if exists "Team full access app_settings" on public.app_settings;
create policy "Team full access app_settings" on public.app_settings
  for all to authenticated using (true) with check (true);

-- 7. Realtime Publication
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'leads'
  ) then
    alter publication supabase_realtime add table public.leads;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lead_notes'
  ) then
    alter publication supabase_realtime add table public.lead_notes;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;
