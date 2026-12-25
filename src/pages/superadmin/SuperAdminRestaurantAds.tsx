import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi';
import type { RestaurantAd } from '../../api/restaurantAdsApi';
import { errorMessage } from '../../utils/errorMessage';
import AdminDialog from './AdminDialog';
import { Empty, Failed, Field, PageHead, Pill, Problem, Schedule, Tabs, Waiting, type Tone } from './AdminParts';

// AGF E4-M8 (Q-M8-2): oversight of restaurant-managed ads (Model 3). Ads go live without review; the Super Admin can
// suspend one with a reason the restaurant sees, and reinstate it to Paused (the restaurant decides when it runs again).
// No create, edit or archive here: the content is the restaurant's. AGF-S2-53: a card per ad and a tab per status; the API
// returns every ad at once, so the counts and the tabs come from one request.

type Status = RestaurantAd['status'];
const STATUS: Record<Status, [string, Tone]> = { ACTIVE: ['Active', 'good'], PAUSED: ['Paused', 'none'], SUSPENDED: ['Suspended', 'bad'], ARCHIVED: ['Archived', 'none'] };

export default function SuperAdminRestaurantAds() {
  const [list, setList] = useState<RestaurantAd[] | null>(null);
  const [status, setStatus] = useState<Status | 'ALL'>('ALL');
  const [suspending, setSuspending] = useState<RestaurantAd | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => adminApi.restaurantAds().then((res) => { setList(res.data); setLoadError(''); },
    (err: unknown) => { setList(null); setLoadError(errorMessage(err, "Couldn't load the restaurant ads.")); }), []);
  useEffect(() => { void load(); }, [load]);

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the change."));
    }
    setSuspending(null);
    setReason('');
    setBusy(false);
    await load();
  };

  const shown = list?.filter((a) => status === 'ALL' || a.status === status);
  const count = (s: Status) => list?.filter((a) => a.status === s).length;
  return (
    <div className="sa-stack">
      <PageHead title="Restaurant ads" lead="Ads that Model 3 restaurants show on their own guest menus. They go live without review; suspend one that breaks the rules. Reinstated ads return to Paused; the restaurant decides when they run again." />
      <Tabs label="Status" on={status} onChoose={(id) => setStatus(id as Status | 'ALL')}
            tabs={[{ id: 'ALL', name: 'All', count: list?.length }, ...(Object.keys(STATUS) as Status[]).map((s) => ({ id: s, name: STATUS[s][0], count: count(s) }))]} />
      {error && <Problem>{error}</Problem>}
      {!shown || shown.length === 0 ? (
        <section className="sa-card">
          {loadError ? <Failed text={loadError} onRetry={() => { setLoadError(''); void load(); }} /> : !shown ? <Waiting /> : <Empty>{status === 'ALL' ? 'No restaurant ads.' : `No ${STATUS[status][0].toLowerCase()} restaurant ads.`}</Empty>}
        </section>
      ) : (
        <ul className="sa-ads" aria-label="Restaurant ads">
          {shown.map((a) => (
            <li key={a.id} className="sa-card">
              <div className="sa-card-head"><h2>{a.businessName ?? a.businessId}</h2><Pill tone={STATUS[a.status][1]}>{STATUS[a.status][0]}</Pill></div>
              <div className="sa-ad"><b>{a.title}</b><p>{a.body}</p><p className="sa-xs">{a.linkUrl}</p></div>
              {a.suspensionReason && <p className="sa-reason"><b>Reason:</b> {a.suspensionReason}</p>}
              <Schedule ad={a} />
              {a.status !== 'ARCHIVED' && (
                <p className="sa-ad-do">
                  {a.status === 'SUSPENDED'
                    ? <button type="button" className="sa-btn" aria-label={`Reinstate ${a.title}`} disabled={busy} onClick={() => void act(() => adminApi.reinstateRestaurantAd(a.id, a.rowVersion))}>Reinstate</button>
                    : <button type="button" className="sa-btn" aria-label={`Suspend ${a.title}`} disabled={busy} onClick={() => { setSuspending(a); setReason(''); }}>Suspend</button>}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {suspending && (
        <AdminDialog title="Suspend ad" action="Suspend" busyText="Suspending…" busy={busy} disabled={reason.trim() === ''} onClose={() => setSuspending(null)}
                     onConfirm={() => void act(() => adminApi.suspendRestaurantAd(suspending.id, reason.trim(), suspending.rowVersion))}>
          <p>{suspending.title} ({suspending.businessName}): it stops being shown at once. The restaurant can edit or archive it, but only you can reinstate it.</p>
          <Field label="Reason (shown to the restaurant)">{(c) => <textarea {...c} rows={3} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />}</Field>
        </AdminDialog>
      )}
    </div>
  );
}
