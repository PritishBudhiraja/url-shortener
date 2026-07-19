import { useEffect, useState } from 'react';

export function useCountdown(targetEpochMs: number | undefined): number {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (targetEpochMs === undefined) {
      setSecondsLeft(0);
      return;
    }

    const tick = (): void => {
      const remaining = Math.max(0, Math.ceil((targetEpochMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [targetEpochMs]);

  return secondsLeft;
}
