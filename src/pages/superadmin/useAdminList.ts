import { useCallback, useEffect, useState } from 'react';

// AGF-S2-52: one page of a list from the API. Only the latest question's answer counts, and an emptied last page goes back.

export const PAGE_SIZE = 20;
type Page = { items: unknown[]; total: number };
export type Loader<P extends Page> = (page: number) => Promise<{ data: P }>;

export function useAdminList<P extends Page>(load: Loader<P>) {
  const [ask, setAsk] = useState({ load, page: 0 });
  const [answer, setAnswer] = useState<{ data?: P; error?: unknown }>({});
  useEffect(() => {
    let latest = true;
    ask.load(ask.page).then(({ data }) => {
      if (!latest) return;
      if (data.items.length === 0 && ask.page > 0) setAsk({ ...ask, page: Math.max(0, Math.min(ask.page, Math.ceil(data.total / PAGE_SIZE)) - 1) });
      else setAnswer({ data });
    }, (error: unknown) => { if (latest) setAnswer({ error }); });
    return () => { latest = false; };
  }, [ask]);
  const show = useCallback((next: Loader<P>) => setAsk({ load: next, page: 0 }), []);
  const go = useCallback((page: number) => setAsk((a) => ({ ...a, page })), []);
  const reload = useCallback(() => setAsk((a) => ({ ...a })), []);
  const retry = () => { setAnswer({}); reload(); };
  return { ...answer, page: ask.page, show, go, reload, retry };
}
