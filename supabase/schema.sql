create extension if not exists pgcrypto;

create table if not exists public.mc_link_codes (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  mc_uuid uuid not null,
  mc_username text not null check (char_length(mc_username) between 1 and 16),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index if not exists mc_link_codes_uuid_idx
  on public.mc_link_codes (mc_uuid);

create table if not exists public.kick_accounts (
  mc_uuid uuid primary key,
  mc_username text not null,
  kick_user_id text not null,
  kick_username text not null,
  profile_picture text,
  access_token_encrypted text not null,
  refresh_token_encrypted text not null,
  access_token_expires_at timestamptz not null,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kick_send_limits (
  mc_uuid uuid primary key,
  last_sent_at timestamptz not null
);

alter table public.mc_link_codes enable row level security;
alter table public.kick_accounts enable row level security;
alter table public.kick_send_limits enable row level security;

revoke all on public.mc_link_codes from anon, authenticated;
revoke all on public.kick_accounts from anon, authenticated;
revoke all on public.kick_send_limits from anon, authenticated;

create or replace function public.complete_kick_link(
  p_code text,
  p_kick_user_id text,
  p_kick_username text,
  p_profile_picture text,
  p_access_token_encrypted text,
  p_refresh_token_encrypted text,
  p_access_token_expires_at timestamptz
)
returns table (mc_uuid uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  link_record public.mc_link_codes%rowtype;
begin
  select * into link_record
  from public.mc_link_codes
  where code = p_code
  for update;

  if not found or link_record.used_at is not null or link_record.expires_at <= now() then
    return;
  end if;

  update public.mc_link_codes
  set used_at = now()
  where code = p_code;

  insert into public.kick_accounts (
    mc_uuid, mc_username, kick_user_id, kick_username, profile_picture,
    access_token_encrypted, refresh_token_encrypted, access_token_expires_at,
    linked_at, updated_at
  ) values (
    link_record.mc_uuid, link_record.mc_username, p_kick_user_id, p_kick_username,
    p_profile_picture, p_access_token_encrypted, p_refresh_token_encrypted,
    p_access_token_expires_at, now(), now()
  )
  on conflict (mc_uuid) do update set
    mc_username = excluded.mc_username,
    kick_user_id = excluded.kick_user_id,
    kick_username = excluded.kick_username,
    profile_picture = excluded.profile_picture,
    access_token_encrypted = excluded.access_token_encrypted,
    refresh_token_encrypted = excluded.refresh_token_encrypted,
    access_token_expires_at = excluded.access_token_expires_at,
    linked_at = now(),
    updated_at = now();

  return query select link_record.mc_uuid;
end;
$$;

create or replace function public.claim_kick_send(p_mc_uuid uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
  claimed boolean;
begin
  insert into public.kick_send_limits (mc_uuid, last_sent_at)
  values (p_mc_uuid, now())
  on conflict (mc_uuid) do update
    set last_sent_at = now()
    where public.kick_send_limits.last_sent_at <= now() - interval '3 seconds';

  get diagnostics affected = row_count;
  claimed := affected > 0;
  return claimed;
end;
$$;

create or replace function public.unlink_kick_account(p_mc_uuid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.kick_accounts where mc_uuid = p_mc_uuid;
  delete from public.mc_link_codes where mc_uuid = p_mc_uuid;
  delete from public.kick_send_limits where mc_uuid = p_mc_uuid;
end;
$$;

revoke all on function public.complete_kick_link(text, text, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_kick_send(uuid) from public, anon, authenticated;
revoke all on function public.unlink_kick_account(uuid) from public, anon, authenticated;
grant execute on function public.complete_kick_link(text, text, text, text, text, text, timestamptz) to service_role;
grant execute on function public.claim_kick_send(uuid) to service_role;
grant execute on function public.unlink_kick_account(uuid) to service_role;
