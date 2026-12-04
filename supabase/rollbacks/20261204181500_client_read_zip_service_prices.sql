-- Rollback for supabase/migrations/20261204181500_client_read_zip_service_prices.sql
--
-- This file is not in supabase/migrations, so a database push will not run it.
-- Apply it only to undo the client price-read policy. It does not delete price rows
-- and it leaves "Users can read their own service pricing" in place.

drop policy if exists "Clients can read covered prices for their zip" on public.provider_service_pricing;

drop function if exists public.client_may_read_provider_price(uuid, text);
