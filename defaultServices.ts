/**
 * The client's default services, stored on the account (user metadata
 * `default_services`) and used only to pre-fill a new booking.
 *
 * Bookings keep the services they were created with. Profile > Edit Services
 * must not write `bookings.service`.
 */

const SERVICE_IDS = new Set([
  'bathing',
  'dressing',
  'transferring',
  'toileting',
  'walking',
  'meal_prep',
  'housekeeping',
  'medication',
  'transport',
]);

/** Same labels as the profile and booking pickers. Exact match, like serviceTokenToId. */
const SERVICE_LABEL_TO_ID: Record<string, string> = {
  'Bathing & Grooming Assistance': 'bathing',
  'Dressing Assistance': 'dressing',
  'Transferring Assistance': 'transferring',
  'Toileting Assistance': 'toileting',
  'Walking Assistance': 'walking',
  'Meal Prep/Feeding Assistance': 'meal_prep',
  'Light Housekeeping Assistance': 'housekeeping',
  'Medication Assistance': 'medication',
  Transportation: 'transport',
};

/** Known service ids from a comma-separated value. Labels map to ids. Unknown tokens are dropped. */
export function parseDefaultServiceIds(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const ids: string[] = [];
  for (const part of value.split(',')) {
    const token = part.trim();
    const id = SERVICE_IDS.has(token) ? token : SERVICE_LABEL_TO_ID[token];
    if (!id || ids.includes(id)) continue;
    ids.push(id);
  }
  return ids;
}

export type OpenBookingService = {
  status?: string | null;
  scheduled_date?: string | null;
  service?: string | null;
};

/**
 * Latest upcoming or pending visit from today forward.
 * Same choice as the profile screen's profileBooking.
 */
export function latestOpenBookingService(
  bookings: readonly OpenBookingService[],
  todayIso: string,
): string {
  const open = bookings.filter((booking) =>
    (booking.status === 'upcoming' || booking.status === 'pending_client')
    && (booking.scheduled_date || '') >= todayIso
  );
  open.sort((a, b) => (b.scheduled_date || '').localeCompare(a.scheduled_date || ''));
  return open[0]?.service || '';
}

/**
 * A string, including '', means Edit Services was saved.
 * Missing metadata falls back to the latest open booking and is not written back.
 */
export function prefilledServiceIds(
  savedDefaults: unknown,
  bookings: readonly OpenBookingService[],
  todayIso: string,
): string[] {
  if (typeof savedDefaults === 'string') return parseDefaultServiceIds(savedDefaults);
  return parseDefaultServiceIds(latestOpenBookingService(bookings, todayIso));
}

/** Canonical comma-separated id list. Drops anything that is not a known service id. */
export function formatDefaultServices(ids: readonly string[]): string {
  return parseDefaultServiceIds(ids.join(',')).join(', ');
}
