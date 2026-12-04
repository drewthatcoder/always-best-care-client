-- Let a signed-in client read provider prices for the zip where their care
-- is provided, and only for providers who cover that zip.
--
-- Do not apply this until Drew approves the SQL. This change does not run it.
--
-- A client cannot select provider_zip_codes (that table is limited to the
-- owning provider and admins), so the coverage check is a security definer
-- function. It returns a boolean only. It does not expose other zips, emails,
-- or phone numbers.
--
-- Rows with a null user_id do not match. That excludes the unlinked
-- "TEST - Software Lead smoke" submission for zip 95814.
--
-- Column grants are unchanged. authenticated already has SELECT on the
-- whole table, and clients and providers share that role, so this policy
-- limits rows rather than columns. The app selects only user_id, zip,
-- service, price_cents, and created_at. The existing policy
-- "Users can read their own service pricing" is left in place.
--
-- The client's zip matches the app: the newest profiles.zip_code that contains
-- a 5-digit zip, otherwise the newest booking client_zip_code or address.
-- The 5-digit pattern matches extractZip in the client (word-bounded ZIP or ZIP+4).

create or replace function public.client_may_read_provider_price(p_provider_id uuid, p_zip text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_zip text;
  v_row_zip text := btrim(coalesce(p_zip, ''));
begin
  if auth.uid() is null or p_provider_id is null or v_row_zip !~ '^[0-9]{5}$' then
    return false;
  end if;

  select substring(p.zip_code from '\m([0-9]{5})(-[0-9]{4})?\M')
    into v_zip
  from public.profiles p
  where p.user_id = auth.uid()
    and substring(p.zip_code from '\m([0-9]{5})(-[0-9]{4})?\M') is not null
  order by p.updated_at desc nulls last, p.created_at desc nulls last
  limit 1;

  if v_zip is null then
    select coalesce(
      substring(b.client_zip_code from '\m([0-9]{5})(-[0-9]{4})?\M'),
      substring(b.client_address from '\m([0-9]{5})(-[0-9]{4})?\M')
    )
      into v_zip
    from public.bookings b
    where b.client_user_id = auth.uid()
      and coalesce(
        substring(b.client_zip_code from '\m([0-9]{5})(-[0-9]{4})?\M'),
        substring(b.client_address from '\m([0-9]{5})(-[0-9]{4})?\M')
      ) is not null
    order by b.scheduled_date desc nulls last, b.created_at desc nulls last
    limit 1;
  end if;

  if v_zip is distinct from v_row_zip then
    return false;
  end if;

  return exists (
    select 1
    from public.provider_zip_codes z
    where z.user_id = p_provider_id
      and btrim(z.zip_code) = v_row_zip
  );
end;
$$;

comment on function public.client_may_read_provider_price(uuid, text) is
  'True when the signed-in client''s zip equals p_zip and p_provider_id covers that zip. Null provider ids never match.';

revoke all on function public.client_may_read_provider_price(uuid, text) from public;
revoke all on function public.client_may_read_provider_price(uuid, text) from anon;
grant execute on function public.client_may_read_provider_price(uuid, text) to authenticated;

drop policy if exists "Clients can read covered prices for their zip" on public.provider_service_pricing;

create policy "Clients can read covered prices for their zip"
  on public.provider_service_pricing
  for select
  to authenticated
  using (public.client_may_read_provider_price(user_id, zip));

comment on policy "Clients can read covered prices for their zip" on public.provider_service_pricing is
  'Select only. A client sees price rows for providers who cover the client zip. The existing own-row policy is unchanged. No insert, update, or delete.';
