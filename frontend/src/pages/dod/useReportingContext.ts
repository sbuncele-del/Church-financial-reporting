import { useEffect, useState } from 'react';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import type { Context } from './model';

export function useReportingContext() {
  const token = useAuthStore(state => state.token);
  const [state, setState] = useState<{ token: string | null; context: Context | null }>();
  useEffect(() => {
    if (!token) return;
    const request = new AbortController();
    api.get<Context>('/dod/context', { signal: request.signal }).then(
      ({ data }) => { if (!request.signal.aborted) setState({ token, context: data }); },
      () => { if (!request.signal.aborted) setState({ token, context: null }); },
    );
    return () => request.abort();
  }, [token]);
  return { loading: Boolean(token && state?.token !== token), context: state?.token === token ? state?.context : undefined };
}
