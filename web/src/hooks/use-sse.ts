import { useCallback, useEffect, useRef, useState } from 'react';
import { SSE_MAX_RECONNECT_DELAY_MS, SSE_RECONNECT_DELAY_MS } from '@/lib/constants';
import type { ClickNotificationPayload } from '@/types';

export type SseConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export function useSse(url: string | null): {
  state: SseConnectionState;
  events: ClickNotificationPayload[];
  clearEvents: () => void;
} {
  const [state, setState] = useState<SseConnectionState>('disconnected');
  const [events, setEvents] = useState<ClickNotificationPayload[]>([]);
  const reconnectAttempt = useRef(0);
  const sourceRef = useRef<EventSource | null>(null);

  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  useEffect(() => {
    if (!url) {
      setState('disconnected');
      return;
    }

    let cancelled = false;

    const connect = (): void => {
      sourceRef.current?.close();
      setState('connecting');

      const source = new EventSource(url);
      sourceRef.current = source;

      source.addEventListener('connected', () => {
        if (cancelled) return;
        reconnectAttempt.current = 0;
        setState('connected');
      });

      source.addEventListener('click', (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data) as ClickNotificationPayload;
          setEvents((current) => [payload, ...current].slice(0, 100));
        } catch {
          setState('error');
        }
      });

      source.onerror = () => {
        if (cancelled) return;
        source.close();
        setState('disconnected');
        const delay = Math.min(
          SSE_RECONNECT_DELAY_MS * 2 ** reconnectAttempt.current,
          SSE_MAX_RECONNECT_DELAY_MS,
        );
        reconnectAttempt.current += 1;
        window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      sourceRef.current?.close();
      sourceRef.current = null;
    };
  }, [url]);

  return { state, events, clearEvents };
}
