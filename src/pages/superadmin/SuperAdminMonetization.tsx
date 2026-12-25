import { useCallback, useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import {
  adminApi, type AdminBusiness, type MonetizationConfig, type MonetizationModel, type MonetizationSetting, type GrandfatheringPreview, type TrialIntentOverview,
} from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import AdminDialog from './AdminDialog';
import { dateTime, modelName as short } from './adminFormat';
import { AdminTable, Card, Failed, PageHead, Pager, Pill, Waiting } from './AdminParts';
import { planBars, plural } from './overviewData';
import { allRestaurants } from './restaurants';
import { PAGE_SIZE, useAdminList } from './useAdminList';

// AGF E4-M2: the platform monetization configuration. Setting 1 = Model 1 only; Setting 2 = at least one of Models 2-4.
// Every save is a new version (the backend validates again and answers 409 if someone else saved first). Nothing changes
// for restaurants yet: plans and subscriptions come with later E4 stories. AGF-S2-52: the plans at a glance, with how many
// restaurants have each (counted from the whole list), and page buttons for the history.

const versions = (page: number) => adminApi.monetizationHistory(page, PAGE_SIZE);
const TRIALS_SHOWN = 5;
const SETTING_2_MODELS: MonetizationModel[] = ['MODEL_2', 'MODEL_3', 'MODEL_4'];
const MODEL_LABELS: Partial<Record<MonetizationModel, string>> = {
  MODEL_2: 'Model 2: free, with Agafari ads',
  MODEL_3: 'Model 3: paid, with restaurant ads on its own menus',
  MODEL_4: 'Model 4: lower-cost paid plan, no ads',
};
const PLANS: [MonetizationModel, string][] = [['MODEL_1', 'Free trial, then paid subscription'], ['MODEL_2', 'Free, with Agafari ads'], ['MODEL_3', 'Paid, with restaurant ads on its own menus'], ['MODEL_4', 'Lower-cost paid plan, no ads']];
const LEAD = 'Choose how Agafari earns money. Nothing changes for restaurants until plan features are released.';
const settingName = (s: MonetizationSetting) => (s === 'SETTING_1' ? 'Setting 1' : 'Setting 2');
const describe = (c: MonetizationConfig | null) =>
  c?.configured && c.setting && c.models ? `${settingName(c.setting)}: ${c.models.map(short).join(', ')}` : 'Not configured';

export default function SuperAdminMonetization() {
  const [current, setCurrent] = useState<MonetizationConfig | null>(null);
  const [loadFailed, setLoadFailed] = useState('');
  const history = useAdminList(versions);
  const [setting, setSetting] = useState<MonetizationSetting | null>(null);
  const [models, setModels] = useState<MonetizationModel[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState<TrialIntentOverview | 'failed' | null>(null);
  const [restaurants, setRestaurants] = useState<AdminBusiness[] | 'failed' | null>(null);
  const [preview, setPreview] = useState<GrandfatheringPreview | null>(null);

  const load = useCallback(() => adminApi.monetizationConfig().then(({ data }) => {
    setCurrent(data);
    setSetting(data.configured ? data.setting ?? null : null);
    setModels(data.setting === 'SETTING_2' ? data.models ?? [] : []);
  }), []);
  const start = useCallback(() => load().catch((err: unknown) => setLoadFailed(errorMessage(err, "Couldn't load the monetization configuration."))), [load]);
  // The page works without these two
  const loadTrials = useCallback(() => adminApi.trialIntents().then((res) => setRecovery(res.data), () => setRecovery('failed')), []); // AGF E4-M5 recovery
  const count = useCallback(() => allRestaurants().then(setRestaurants, () => setRestaurants('failed')), []);
  useEffect(() => { void start(); void loadTrials(); void count(); }, [start, loadTrials, count]);

  const chosen: MonetizationModel[] = setting === 'SETTING_1' ? ['MODEL_1'] : SETTING_2_MODELS.filter((m) => models.includes(m));
  const needsModel = setting === 'SETTING_2' && chosen.length === 0;
  const canSave = !!setting && !needsModel && !busy;
  const toggle = (m: MonetizationModel) => setModels((ms) => (ms.includes(m) ? ms.filter((x) => x !== m) : [...ms, m]));

  // AGF E4-M6: read-only preview of what the change would grandfather (optional; the dialog works without it)
  const openConfirm = () => {
    setPreview(null);
    setConfirming(true);
    if (setting) adminApi.grandfatheringPreview(setting, chosen).then((res) => setPreview(res.data)).catch(() => undefined);
  };

  const submit = async () => {
    if (!setting) return;
    setBusy(true);
    setError('');
    try {
      const res = await adminApi.saveMonetizationConfig({ setting, models: chosen, expectedVersion: current?.version ?? 0 });
      setConfirming(false);
      setCurrent(res.data);
      history.go(0);
      void count();
    } catch (err) {
      setConfirming(false);
      setError(errorMessage(err, "Couldn't save the configuration."));
      if ((err as { response?: { status?: number } })?.response?.status === 409) {
        history.go(0);
        await load().catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!current) {
    return (
      <div className="sa-stack">
        <PageHead title="Monetization" lead={LEAD} />
        <section className="sa-card">{loadFailed ? <Failed text={loadFailed} onRetry={() => { setLoadFailed(''); void start(); }} /> : <Waiting />}</section>
      </div>
    );
  }

  const list = Array.isArray(restaurants) ? restaurants : null;
  const bars = list && planBars(list); // Model 1 active, Model 1 trial, Model 2, 3, 4, …
  const kept = list?.filter((b) => b.grandfathered) ?? [];
  const keptPlans = [...new Set(kept.map((b) => b.planCode))].sort();
  const offered = current.models ?? [];
  return (
    <div className="sa-stack">
      <PageHead title="Monetization" lead={LEAD} />
      {error && <p role="alert" className="sa-note"><TriangleAlert aria-hidden="true" />{error}</p>}

      <div>
        <ul className="sa-plans" aria-label="Plans">
          {PLANS.map(([code, text], k) => {
            const n = bars && bars[k === 0 ? 0 : k + 1].value, trials = k === 0 && bars ? bars[1].value : 0, on = offered.includes(code);
            return (
              <li key={code} className={on ? 'sa-card' : 'sa-card sa-off'}>
                <div className="sa-card-head"><h2>{short(code)}</h2><Pill tone={on ? 'good' : 'none'}>{on ? 'Offered' : 'Not offered'}</Pill></div>
                <p>{text}</p>
                <p className="sa-n"><b>{n ?? '–'}</b> {n === 1 ? 'restaurant' : 'restaurants'}{trials > 0 && `, and ${plural(trials, 'trial', 'trials')}`}</p>
              </li>
            );
          })}
        </ul>
        <div role="region" aria-label="Current configuration" className="sa-current">
          {current.configured ? `${describe(current)} · Version ${current.version} · effective ${dateTime(current.effectiveFrom)} · changed by ${current.changedBy}` : <b>Not configured</b>}
        </div>
      </div>

      <div className="sa-split">
        <Card title="Change the configuration">
          <fieldset className="sa-choices">
            <legend className="sr-only">Setting</legend>
            <div className="sa-choice"><label className="sa-pick"><input type="radio" name="setting" checked={setting === 'SETTING_1'} onChange={() => setSetting('SETTING_1')} />Setting 1: Model 1 only (free trial, then paid subscription)</label></div>
            <div className="sa-choice">
              <label className="sa-pick"><input type="radio" name="setting" checked={setting === 'SETTING_2'} onChange={() => setSetting('SETTING_2')} />Setting 2: choose models</label>
              <fieldset className="sa-inner" disabled={setting !== 'SETTING_2'} aria-describedby={needsModel ? 'models-hint' : undefined}>
                <legend className="sr-only">Setting 2 models</legend>
                {SETTING_2_MODELS.map((m) => (
                  <label key={m} className="sa-pick">
                    <input type="checkbox" disabled={setting !== 'SETTING_2'} checked={setting === 'SETTING_2' && models.includes(m)} onChange={() => toggle(m)} />{MODEL_LABELS[m]}
                  </label>
                ))}
                {needsModel && <p id="models-hint" className="sa-err">Choose at least one of Models 2, 3 and 4.</p>}
              </fieldset>
            </div>
          </fieldset>
          <button type="button" className="sa-btn sa-primary" onClick={openConfirm} disabled={!canSave}>Save configuration</button>
        </Card>
        <div className="sa-col-2">
          <Card title="Trials pending recovery">
            {recovery === 'failed' ? <Failed text="Couldn't load the trials." onRetry={() => { setRecovery(null); void loadTrials(); }} /> : !recovery ? <Waiting /> : recovery.pending === 0 ? <p className="sa-quiet">No trials are pending.</p> : (
              <>
                <p className="sa-strong">{recovery.pending} pending{recovery.needsAttention > 0 && `, ${recovery.needsAttention} need${recovery.needsAttention === 1 ? 's' : ''} attention`}</p>
                <p className="sa-quiet">A new restaurant's trial wasn't created. Agafari keeps retrying every day.</p>
                <ul className="sa-trials">
                  {recovery.items.slice(0, TRIALS_SHOWN).map((t) => <li key={t.businessId}><b>{t.businessName}</b><span>{plural(t.failedAttempts, 'failed attempt', 'failed attempts')}</span>{t.needsAttention && <Pill tone="bad">Needs attention</Pill>}</li>)}
                </ul>
                {recovery.pending > TRIALS_SHOWN && recovery.items.length > 0 && <p className="sa-xs">The oldest {Math.min(TRIALS_SHOWN, recovery.items.length)} of {recovery.pending} are shown.</p>}
              </>
            )}
          </Card>
          <Card title="Grandfathered subscriptions" to="subscriptions" link="View subscriptions">
            {restaurants === 'failed' ? <Failed text="Couldn't load the restaurants." onRetry={() => { setRestaurants(null); void count(); }} /> : !list ? <Waiting /> : kept.length === 0 ? <p className="sa-quiet">None.</p> : (
              <><p className="sa-strong">{keptPlans.map((p) => `${kept.filter((b) => b.planCode === p).length} on ${short(p)}`).join(', ')}</p><p className="sa-quiet">Their plan is no longer offered. They keep their terms.</p></>
            )}
          </Card>
        </div>
      </div>

      <Card title="History">
        {history.error ? <Failed text="Couldn't load the history." onRetry={history.retry} /> : !history.data ? <Waiting /> : history.data.items.length === 0 ? <p className="sa-quiet">No versions yet.</p> : (
          <>
            <AdminTable label="Configuration history" cols={['Version', 'Setting', 'Models', 'Effective from', 'Changed by']} rows={history.data.items.map((v) => ({ id: String(v.version), cells: [
              `Version ${v.version}`, v.setting && settingName(v.setting), (v.models ?? []).map(short).join(', '), dateTime(v.effectiveFrom), v.changedBy] }))} />
            <Pager page={history.page} size={PAGE_SIZE} total={history.data.total} onGo={history.go} />
          </>
        )}
      </Card>

      {confirming && (
        <AdminDialog title="Change monetization configuration" action="Save" busyText="Saving…" busy={busy} onConfirm={submit} onClose={() => setConfirming(false)}>
          <dl className="sa-facts">
            <div><dt>From</dt><dd>{describe(current)}</dd></div>
            <div><dt>To</dt><dd><b>{setting ? `${settingName(setting)}: ${chosen.map(short).join(', ')}` : ''}</b></dd></div>
          </dl>
          {preview && <GrandfatheringSummary preview={preview} />}
          <p className="sa-xs">Existing subscriptions keep their terms until their renewal or transition date. Nothing changes for restaurants until plan features are released.</p>
        </AdminDialog>
      )}
    </div>
  );
}

function GrandfatheringSummary({ preview }: { preview: GrandfatheringPreview }) {
  if (preview.grandfathered === 0) return <p>This change grandfathers no subscriptions.</p>;
  const plans = Object.entries(preview.byPlan).map(([code, n]) => `${short(code)}: ${n}`).join(', ');
  return (
    <div className="sa-warn-box">
      <p>This change grandfathers {preview.grandfathered} subscription{preview.grandfathered === 1 ? '' : 's'} ({plans}). Their plans and end dates stay as they are.</p>
      {preview.overdue > 0 && <p>Already past their end date: {preview.overdue}.</p>}
      {preview.openEndedWithoutDate > 0 && <p>No end date: {preview.openEndedWithoutDate}.</p>}
      {preview.transitionDatesNotApplying > 0 && <p>Transition dates that won't apply: {preview.transitionDatesNotApplying}.</p>}
    </div>
  );
}
