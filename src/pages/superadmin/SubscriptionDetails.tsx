import { useCallback, useEffect, useRef, useState } from 'react';
import { Info, TriangleAlert, X } from 'lucide-react';
import { adminApi, type BusinessSubscriptionView, type GrandfatheringInfo, type MonetizationConfig, type MonetizationModel, type Subscription, type SubscriptionPlan } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import { trialEndDate } from '../../utils/trialDate';
import AdminDialog from './AdminDialog';
import { dateTime, modelName, statusTone, statusWord } from './adminFormat';
import { AdminTable, Failed, Pill, Waiting } from './AdminParts';
import PlanRequestActions from './PlanRequestActions';

// AGF E4-M3: one restaurant's manual subscription records (E4-Q7: no payment taken or verified). Record only when it has no
// current subscription and only for plans the current configuration enables; end it as a separate action. Plans never change
// here (D-M3-10); ended subscriptions stay in the history (D-M3-11). AGF-S2-52: moved out of the list page, rules unchanged.

type Dialog = 'record' | 'end' | 'extend' | 'convert' | 'start' | 'transition' | 'clearTransition' | null;
type Data = { view: BusinessSubscriptionView; history: Subscription[]; plans: SubscriptionPlan[]; config: MonetizationConfig };

// AGF E4-M5 recovery: a registration's trial wasn't created yet; the daily job keeps retrying it
const recoveryText = (failed: number, needsAttention: boolean) => {
  const attempts = `${failed} failed attempt${failed === 1 ? '' : 's'}`;
  return needsAttention ? `Trial pending recovery: needs attention (${attempts})` : `Trial pending recovery (${attempts})`;
};
// AGF E4-M6: a grandfathered subscription's approved end, shown as its last day in the restaurant's time zone
const grandfatheringText = (g: GrandfatheringInfo, timeZone?: string) =>
  g.untilSource === 'NONE' ? 'Grandfathered: no end date' : `Grandfathered until ${trialEndDate(g.until, timeZone)} (${g.untilSource === 'PERIOD_END' ? 'period end' : 'transition date'})`;
const MANUAL = <p className="sa-manual">Manual record. No payment is taken or verified.</p>;
const Outside = () => <Pill tone="none">Outside current configuration</Pill>;

type Props = { id: string; knownName?: string; back: string; onClose: () => void; onChanged: () => void };

/** Give it `key={id}`: another restaurant starts afresh. */
export default function SubscriptionDetails({ id, knownName, back, onClose, onChanged }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [planCode, setPlanCode] = useState<MonetizationModel | ''>('');
  const [date, setDate] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => Promise.all([adminApi.businessSubscription(id), adminApi.subscriptionHistory(id), adminApi.plans(), adminApi.monetizationConfig()]).then(
    ([v, h, p, c]) => { setLoadError(''); setData({ view: v.data, history: h.data, plans: p.data, config: c.data }); },
    (err: unknown) => { setData(null); setLoadError(errorMessage(err, "Couldn't load the subscription.")); }), [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { heading.current?.focus(); }, []);

  const name = data?.view.businessName ?? knownName ?? 'Restaurant';
  const { view, history = [], plans = [] } = data ?? {};
  const configVersion = data?.config.version ?? 0;
  const setting1 = data?.config.setting === 'SETTING_1';
  const current = view?.current;
  const isTrial = current?.source === 'TRIAL';
  const trialEnded = isTrial && current?.effectiveStatus === 'EXPIRED';
  const enabledPlans = plans.filter((p) => p.enabledByCurrentConfiguration);
  const g = current?.grandfathering;

  const settled = (failure?: unknown) => {
    setError(failure ? errorMessage(failure, "Couldn't save the change.") : '');
    onChanged();
    return load();
  };
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    let failure: unknown;
    try {
      await action();
      setPlanCode('');
    } catch (err) {
      failure = err;
    }
    setDialog(null);
    setBusy(false);
    await settled(failure);
  };
  const open = (which: Dialog) => { setDate(''); setDialog(which); };
  const button = (text: string, which: Dialog) => <button type="button" className="sa-btn" onClick={() => open(which)} disabled={busy}>{text}</button>;
  const shared = { busy, onClose: () => setDialog(null) };

  return (
    <section aria-label={`${name} subscription`} className="sa-card sa-panel">
      <button type="button" className="sa-link sa-back" onClick={onClose}>{back}</button>
      <div className="sa-panel-head"><h2 ref={heading} tabIndex={-1}>{name}</h2><button type="button" className="sa-x" aria-label={`Close ${name}`} onClick={onClose}><X aria-hidden="true" /></button></div>
      {error && <p role="alert" className="sa-note"><TriangleAlert aria-hidden="true" />{error}</p>}
      {loadError ? <Failed text={loadError} onRetry={() => { setLoadError(''); void load(); }} /> : !view && <Waiting />}
      {view && (
        <>
          {!view.monetizationActive && <p>Monetization is inactive: every restaurant keeps today's features.</p>}
          {view.trialIntent?.status === 'PENDING' && (
            <p><Pill tone={view.trialIntent.needsAttention ? 'bad' : 'warn'}>{recoveryText(view.trialIntent.failedAttempts, view.trialIntent.needsAttention)}</Pill></p>
          )}
          {current ? (
            <>
              <p className="sa-strong">
                {isTrial ? (trialEnded ? `${modelName(current.planCode)} · Trial ended ${trialEndDate(current.effectiveEnd, view.timeZone)} (status update pending)`
                  : `${modelName(current.planCode)} · Trial · ends ${trialEndDate(current.periodEnd, view.timeZone)}`)
                  : <>{modelName(current.planCode)} <Pill tone={statusTone(current.status)}>{statusWord(current.status)}</Pill></>}
              </p>
              <p className="sa-do-row">{current.sourceLabel && <Pill tone={current.source === 'MANUAL' ? 'warn' : 'none'}>{current.sourceLabel}</Pill>}{current.outsideCurrentConfiguration && <Outside />}</p>
              {g && (
                <div className="sa-info-box"><Info aria-hidden="true" /><div>
                  <p className="sa-strong">{grandfatheringText(g, view.timeZone)}</p>
                  {g.transitionDateIgnored && <p>The earlier transition date no longer applies; set a new one.</p>}
                  {!g.transitionsEnabled && <p>{g.overdue ? 'End date passed (transitions are off).' : 'Transitions are off: information only.'}</p>}
                  {!current.periodEnd && <p className="sa-do-row">{button('Set transition date', 'transition')}{current.transitionDate && button('Clear transition date', 'clearTransition')}</p>}
                </div></div>
              )}
              <dl className="sa-facts">
                <div><dt>Configuration version</dt><dd>{current.configVersion}</dd></div>
                <div><dt>Recorded</dt><dd>{dateTime(current.createdAt)} by {current.createdBy}</dd></div>
                {current.periodEnd && <div><dt>Period ends</dt><dd>{dateTime(current.periodEnd)}</dd></div>}
                <div><dt>Ads</dt><dd>{statusWord(view.entitlements.adSource)}</dd></div>
              </dl>
              <div className="sa-do-row">
                {isTrial && !trialEnded && button('Extend trial', 'extend')}
                {isTrial && setting1 && button('Convert to manual Model 1 record', 'convert')}
                {button('End subscription', 'end')}
              </div>
            </>
          ) : (
            <>
              <p className="sa-strong">No subscription</p>
              {setting1 && !history.some((s) => s.source === 'TRIAL') && !view.pendingRequest && <p>{button('Start trial', 'start')}</p>}
            </>
          )}

          {!current && view.pendingRequest && (
            <div className="sa-info-box"><Info aria-hidden="true" /><div>
              <p className="sa-strong">Plan request: {modelName(view.pendingRequest.planCode)}</p>
              <p>Requested {dateTime(view.pendingRequest.requestedAt)} by the owner. A manual record is possible only by fulfilling or declining it.</p>
              {view.pendingRequest.outsideCurrentConfiguration && <p><Outside /></p>}
              <PlanRequestActions request={view.pendingRequest} restaurant={name} configVersion={configVersion} onDone={(failure) => void settled(failure)} />
            </div></div>
          )}
          {!current && !view.pendingRequest && (
            <>
              <label className="sa-field">Plan
                <select value={planCode} onChange={(e) => setPlanCode(e.target.value as MonetizationModel | '')}>
                  <option value="">Choose a plan</option>
                  {enabledPlans.map((p) => <option key={p.code} value={p.code}>{modelName(p.code)}</option>)}
                </select>
              </label>
              {enabledPlans.length === 0 && <p>Set up the monetization configuration first.</p>}
              <p><button type="button" className="sa-btn sa-primary" disabled={!planCode || busy} onClick={() => open('record')}>Record subscription</button></p>
            </>
          )}

          <h3>History</h3>
          {history.length === 0 ? <p>No subscriptions yet.</p> : (
            <AdminTable label="Subscription history" look="wide" cols={['Plan', 'Status', 'Configuration', 'Recorded', 'Ended', 'Source']} rows={history.map((s) => ({ id: s.id, cells: [
              modelName(s.planCode), <Pill tone={statusTone(s.status)}>{statusWord(s.status)}</Pill>, `Version ${s.configVersion}`, dateTime(s.createdAt), dateTime(s.endedAt) || '–', s.sourceLabel ?? s.source] }))} />
          )}
        </>
      )}

      {dialog === 'record' && (
        <AdminDialog {...shared} title="Record subscription" action="Record" busyText="Saving…" onConfirm={() => run(() => adminApi.recordSubscription(id, { planCode: planCode as MonetizationModel, expectedConfigVersion: configVersion }))}>
          <p>{name}: {modelName(planCode)}, starting now.</p>{MANUAL}
        </AdminDialog>
      )}
      {dialog === 'start' && (
        <AdminDialog {...shared} title="Start trial" action="Start" busyText="Starting…" onConfirm={() => run(() => adminApi.startTrial(id, configVersion))}>
          <p>Starts a free Model 1 trial for {name}. A restaurant can have one trial only.</p>
        </AdminDialog>
      )}
      {current && dialog === 'extend' && (
        <AdminDialog {...shared} title="Extend trial" action="Extend" busyText="Saving…" disabled={!date} onConfirm={() => run(() => adminApi.extendTrial(id, date, current.rowVersion))}>
          <label className="sa-field">New end date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </AdminDialog>
      )}
      {current && dialog === 'convert' && (
        <AdminDialog {...shared} title="Convert trial" action="Convert" busyText="Saving…" onConfirm={() => run(() => adminApi.convertTrial(id, configVersion, current.rowVersion))}>
          <p>Ends the trial for {name} and records a Model 1 subscription. The trial is kept in the history.</p>{MANUAL}
        </AdminDialog>
      )}
      {current && dialog === 'transition' && (
        <AdminDialog {...shared} title="Set transition date" action="Set" busyText="Saving…" disabled={!date} onConfirm={() => run(() => adminApi.setTransitionDate(id, date, current.rowVersion))}>
          <p>{name}: {modelName(current.planCode)}, no end date.</p>
          <label className="sa-field">Transition date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <p className="sa-xs">The subscription ends at the end of this day in the restaurant's time zone, once transitions are on.</p>
        </AdminDialog>
      )}
      {current && dialog === 'clearTransition' && (
        <AdminDialog {...shared} title="Clear transition date" action="Clear" busyText="Clearing…" onConfirm={() => run(() => adminApi.clearTransitionDate(id, current.rowVersion))}>
          <p>{name}: the subscription stays grandfathered with no end date.</p>
        </AdminDialog>
      )}
      {current && dialog === 'end' && (
        <AdminDialog {...shared} title="End subscription" action="End subscription" busyText="Ending…" onConfirm={() => run(() => adminApi.endSubscription(id, current.rowVersion))}>
          <p>{name}: {modelName(current.planCode)}.</p>
          <p className="sa-xs">Ended subscriptions are kept in the history and can't be changed.</p>
        </AdminDialog>
      )}
    </section>
  );
}
