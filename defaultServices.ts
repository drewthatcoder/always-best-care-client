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

/** Known service ids from a comma-separated metadata value. Unknown tokens are dropped. */
export function parseDefaultServiceIds(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const ids: string[] = [];
  for (const part of value.split(',')) {
    const id = part.trim();
    if (!SERVICE_IDS.has(id) || ids.includes(id)) continue;
    ids.push(id);
  }
  return ids;
}

/** Canonical comma-separated id list. Drops anything that is not a known service id. */
export function formatDefaultServices(ids: readonly string[]): string {
  return parseDefaultServiceIds(ids.join(',')).join(', ');
}
