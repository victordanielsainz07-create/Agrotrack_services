import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '../services/api';

// Ejecuta una consulta al montar y la repite cada `intervalMs` (estrategia de polling).
// Devuelve { data, loading, error, refresh, updatedAt }. `loading` solo es true en la primera carga,
// así las actualizaciones periódicas no vuelven a mostrar el esqueleto de carga.
export function usePolling(fetcher, intervalMs = 30000, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null, updatedAt: null });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refresh = useCallback(async () => {
    try {
      const data = await fetcherRef.current();
      setState({ data, loading: false, error: null, updatedAt: new Date() });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: describeError(e) }));
    }
  }, []);

  useEffect(() => {
    setState({ data: null, loading: true, error: null, updatedAt: null });
    refresh();
    if (!intervalMs) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, intervalMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { ...state, refresh };
}
