-- Rollback for supabase/migrations/20261204181500_client_read_zip_service_prices.sql
--
-- This file is not in supabase/migrations, so a database push will not run it.
-- Apply it only to undo the client price read. It does not delete price rows,
-- does not change table grants, and leaves "Users can read their own service pricing"
-- in place. It also removes the earlier draft policy and helper if those were applied.

drop policy if exists "Clients can read covered prices for their zip" on public.provider_service_pricing;

drop function if exists public.client_may_read_provider_price(uuid, text);

drop function if exists public.client_zip_service_prices();
