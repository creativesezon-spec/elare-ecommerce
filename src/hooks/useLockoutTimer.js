import { useEffect, useState } from 'react';

export function useLockoutTimer(lockedUntilIso) {
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  useEffect(() => {
    if (!lockedUntilIso) {
      setRemainingSeconds(0);
      return undefined;
    }

    const computeRemaining = () => {
      const targetMs = Date.parse(lockedUntilIso);
      if (!Number.isFinite(targetMs)) return 0;
      return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
    };

    setRemainingSeconds(computeRemaining());

    const timer = setInterval(() => {
      const next = computeRemaining();
      setRemainingSeconds(next);
      if (next <= 0) {
        clearInterval(timer);
      }
    }, 500);

    return () => clearInterval(timer);
  }, [lockedUntilIso]);

  return {
    remainingSeconds,
    isLocked: remainingSeconds > 0,
  };
}
