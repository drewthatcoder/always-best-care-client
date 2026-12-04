import { supabase } from './supabase';

/** Catalog names stored in provider_service_pricing.service. */
export const SERVICE_CATALOG_NAME: Record<string, string> = {
  bathing: 'Bathing & Grooming',
  dressing: 'Dressing Assistance',
  transferring: 'Transferring',
  walking: 'Walking Assistance',
  meal_prep: 'Meal Prep',
  housekeeping: 'Light Housekeeping',
  medication: 'Medication Assistance',
  transport: 'Transportation',
};

/**
 * Client labels and the shorter home-screen names, mapped to the catalog.
 * Toileting Assistance is a client service and is not in the pricing catalog.
 */
const LABEL_TO_CATALOG: Record<string, string> = {
  'Bathing & Grooming Assistance': 'Bathing & Grooming',
  'Bathing & Grooming': 'Bathing & Grooming',
  'Dressing Assistance': 'Dressing Assistance',
  'Transferring Assistance': 'Transferring',
  Transferring: 'Transferring',
  'Walking Assistance': 'Walking Assistance',
  'Meal Prep/Feeding Assistance': 'Meal Prep',
  'Meal Prep': 'Meal Prep',
  'Light Housekeeping Assistance': 'Light Housekeeping',
  'Light Housekeeping': 'Light Housekeeping',
  'Medication Assistance': 'Medication Assistance',
  Transportation: 'Transportation',
};

export const PROVIDER_PRICE_FALLBACK = 'Pricing set by your provider.';

export type PriceBook = {
  /** Empty when the signed-in client has no zip yet. */
  zip: string;
  /**
   * Catalog service -> cents, only when every provider who covers the zip
   * quotes the same amount. Disagreeing quotes are omitted.
   */
  agreedCents: Record<string, number>;
};

type PriceRow = {
  user_id: string | null;
  zip: string | null;
  service: string | null;
  price_cents: number | null;
  created_at: string | null;
};

const extractZip = (value?: string | null): string => {
  const match = (value || '').match(/\b(\d{5})(?:-\d{4})?\b/);
  return match ? match[1] : '';
};

/** Map a client service id or label to the pricing catalog. Unknown services have no price. */
export function catalogNameForService(serviceIdOrLabel: string): string | null {
  const trimmed = serviceIdOrLabel.trim();
  if (!trimmed) return null;
  if (SERVICE_CATALOG_NAME[trimmed]) return SERVICE_CATALOG_NAME[trimmed];
  return LABEL_TO_CATALOG[trimmed] ?? null;
}

export function formatServicePrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Keep the latest quote per provider and service. Use the amount only when
 * every covering provider agrees. A null user_id never counts.
 */
export function agreedCentsByService(rows: PriceRow[], zip: string): Record<string, number> {
  const latest = new Map<string, { cents: number; at: string }>();
  for (const row of rows) {
    if (!row.user_id) continue;
    if ((row.zip || '').trim() !== zip) continue;
    const service = (row.service || '').trim();
    if (!service || typeof row.price_cents !== 'number' || !Number.isFinite(row.price_cents)) continue;
    const key = `${row.user_id}\n${service}`;
    const at = row.created_at || '';
    const prev = latest.get(key);
    if (!prev || at > prev.at) latest.set(key, { cents: row.price_cents, at });
  }

  const quotes = new Map<string, Set<number>>();
  for (const [key, value] of latest) {
    const service = key.slice(key.indexOf('\n') + 1);
    const amounts = quotes.get(service) ?? new Set<number>();
    amounts.add(value.cents);
    quotes.set(service, amounts);
  }

  const agreed: Record<string, number> = {};
  for (const [service, amounts] of quotes) {
    if (amounts.size === 1) agreed[service] = [...amounts][0];
  }
  return agreed;
}

/**
 * Profile zip first, then the latest booking zip. Same order as a new booking.
 * Returns '' when neither has a 5-digit zip.
 */
export async function resolveClientZip(userId: string): Promise<string> {
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('zip_code, updated_at, created_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false, nullsFirst: false });
  if (error) throw error;

  for (const row of profiles || []) {
    const zip = extractZip(row.zip_code);
    if (zip) return zip;
  }

  const { data: prior, error: priorError } = await supabase
    .from('bookings')
    .select('client_zip_code, client_address')
    .eq('client_user_id', userId)
    .order('scheduled_date', { ascending: false });
  if (priorError) throw priorError;

  for (const row of prior || []) {
    const zip = extractZip(row.client_zip_code) || extractZip(row.client_address);
    if (zip) return zip;
  }
  return '';
}

/**
 * Client zip -> providers who cover it -> their prices for that zip.
 *
 * provider_zip_codes is readable only by the provider who owns the row, so
 * the client cannot query that table. The membership check is the RLS
 * function client_may_read_provider_price. This query asks for rows in the
 * client's zip and drops null user_id, which is how the unlinked 95814 test
 * submission is excluded even if a policy would otherwise return it.
 */
export async function loadAgreedServicePrices(): Promise<PriceBook> {
  const empty: PriceBook = { zip: '', agreedCents: {} };
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.user) return empty;
    const zip = await resolveClientZip(sessionData.session.user.id);
    if (!zip) return empty;

    const { data, error } = await supabase
      .from('provider_service_pricing')
      .select('user_id, zip, service, price_cents, created_at')
      .eq('zip', zip)
      .not('user_id', 'is', null);
    if (error || !data) return { zip, agreedCents: {} };

    return { zip, agreedCents: agreedCentsByService(data as PriceRow[], zip) };
  } catch {
    return empty;
  }
}

/** Dollar amount when this service has one agreed price, otherwise the fallback. Null while prices are still loading. */
export function servicePriceText(book: PriceBook | null, serviceIdOrLabel: string): string | null {
  if (!book) return null;
  const catalog = catalogNameForService(serviceIdOrLabel);
  if (!catalog) return PROVIDER_PRICE_FALLBACK;
  const cents = book.agreedCents[catalog];
  if (typeof cents !== 'number') return PROVIDER_PRICE_FALLBACK;
  return formatServicePrice(cents);
}
