import { useEffect, useState } from 'react';

/** Re-renders every `tickMs` and returns milliseconds left until `expiresAt` (never below 0). */
export function useCountdown(expiresAt: string | Date, tickMs = 15_000): number {
  const target = new Date(expiresAt).getTime();
  const [left, setLeft] = useState(() => Math.max(0, target - Date.now()));

  useEffect(() => {
    setLeft(Math.max(0, target - Date.now()));
    const id = setInterval(() => setLeft(Math.max(0, target - Date.now())), tickMs);
    return () => clearInterval(id);
  }, [target, tickMs]);

  return left;
}
