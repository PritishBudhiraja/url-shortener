import { useCallback, useState } from 'react';

export function useGeolocation(): {
  latitude: number | undefined;
  longitude: number | undefined;
  loading: boolean;
  error: string | undefined;
  requestLocation: () => void;
  clearLocation: () => void;
} {
  const [latitude, setLatitude] = useState<number | undefined>();
  const [longitude, setLongitude] = useState<number | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser');
      return;
    }

    setLoading(true);
    setError(undefined);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude);
        setLongitude(position.coords.longitude);
        setLoading(false);
      },
      (positionError) => {
        setError(positionError.message);
        setLoading(false);
      },
    );
  }, []);

  const clearLocation = useCallback(() => {
    setLatitude(undefined);
    setLongitude(undefined);
    setError(undefined);
  }, []);

  return { latitude, longitude, loading, error, requestLocation, clearLocation };
}
