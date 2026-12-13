// UC-FS01: keeps a listing array free of expired items on the client.
import { useEffect, useMemo, useState } from 'react';
import { isExpired, markExpiredListings } from '../utils/expiry';

type WithExpiry = { expires_at: string };

/**
 * Usage (Module 1 feed):
 *   const visible = useListingExpiry(listings);
 * Re-evaluates every 30s and asks the DB to flip expired rows to status='expired'.
 */
export function useListingExpiry<T extends WithExpiry>(listings: T[], intervalMs = 30_000): T[] {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    markExpiredListings();
    const id = setInterval(() => {
      setNow(new Date());
      markExpiredListings();
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return useMemo(() => listings.filter((l) => !isExpired(l.expires_at, now)), [listings, now]);
}
