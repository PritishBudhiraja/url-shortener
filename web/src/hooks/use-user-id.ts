import { useCallback, useEffect, useState } from 'react';
import {
  generateUserId,
  getOrCreateUserId,
  setStoredUserId,
  USER_ID_CHANGED_EVENT,
} from '@/lib/user-id';

export function useUserId(): {
  userId: string;
  setUserId: (userId: string) => void;
  regenerateUserId: () => string;
} {
  const [userId, setUserIdState] = useState(() => getOrCreateUserId());

  useEffect(() => {
    const handleChange = (event: Event): void => {
      const next = (event as CustomEvent<string>).detail;
      setUserIdState(next);
    };

    window.addEventListener(USER_ID_CHANGED_EVENT, handleChange);
    return () => window.removeEventListener(USER_ID_CHANGED_EVENT, handleChange);
  }, []);

  const setUserId = useCallback((next: string) => {
    setStoredUserId(next);
    setUserIdState(next.trim());
  }, []);

  const regenerateUserId = useCallback(() => {
    const next = generateUserId();
    setStoredUserId(next);
    setUserIdState(next);
    return next;
  }, []);

  return { userId, setUserId, regenerateUserId };
}
