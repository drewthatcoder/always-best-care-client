-- Let a signed-in client read prices for the zip where their care is provided,
-- only for providers who cover that zip, and only the price columns.
--
-- Do not apply this until Drew approves the SQL. This change does not run it.
--
-- Column grants on provider_service_pricing are not changed. Clients and
-- providers share the authenticated role, so revoking contact columns from
-- authenticated would also hide them from a provider reading their own
-- submission. This function is the client path instead. It is security
-- definer because a client cannot select provider_zip_codes, and its result
-- type has no name, email, phone, notes, submission id, or other column.
--
-- There is no new SELECT policy on the base table. A client still cannot
-- read another provider's row, including its contact columns, through the
-- Data API. The existing policy "Users can read their own service pricing"
-- is unchanged, so a provider can still read their own full submission.
--
-- Rows with a null user_id do not match. That excludes the unlinked
-- "TEST - Software Lead smoke" submission for zip 95814.
--
-- The client's zip matches the app: the newest profiles.zip_code that contains
-- a 5-digit zip, otherwise the newest booking client_zip_code or address.
-- The 5-digit pattern matches extractZip in the client (word-bounded ZIP or ZIP+4).

-- Remove the earlier draft if it was applied. It opened the base table.
drop policy if exists "Clients can read covered prices for their zip" on public.provider_service_pricing;
drop function if exists public.client_may_read_provider_price(uuid, text);

create or replace function public.client_zip_service_prices()
returns table (
  user_id uuid,
  zip text,
  service text,
  price_cents integer,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_zip text;
begin
  if auth.uid() is null then
    return;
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

  if v_zip is null then
    return;
  end if;

  return query
  select
    pricing.user_id,
    btrim(pricing.zip),
    pricing.service,
    pricing.price_cents,
    pricing.created_at
  from public.provider_service_pricing as pricing
  where pricing.user_id is not null
    and btrim(pricing.zip) = v_zip
    and exists (
      select 1
      from public.provider_zip_codes as covered
      where covered.user_id = pricing.user_id
        and btrim(covered.zip_code) = v_zip
    );
end;
$$;

comment on function public.client_zip_service_prices() is
  'Price columns for providers who cover the signed-in client zip. Does not return contact fields. Null provider ids never match.';

revoke all on function public.client_zip_service_prices() from public;
revoke all on function public.client_zip_service_prices() from anon;
grant execute on function public.client_zip_service_prices() to authenticated;
