import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { adminApi, type MonetizationModel, type PlanPriceVersion, type PriceInterval, type PriceMarket } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import AdminDialog from './AdminDialog';
import { dateTime } from './adminFormat';
import { AdminTable, Done, Empty, Failed, Field, PageHead, Pill, Problem, Waiting, type Tone } from './AdminParts';

// AGF SA-P1 (register §88, Route C): paid-plan prices over the existing SUB-R3-01 API. Versions are never edited or deleted: a new
// version is added inactive and activated separately (activation adds an active copy). The currency follows the market (the
// approved rule); intervals are monthly or yearly. Owners see prices only where the market's price display is on; nothing here
// charges anyone or turns on payment. The backend validates everything again and stays the authority on the amount.
// AGF-S2-53: what is in effect per market comes first; a version is added in a dialog.

const PAID_PLANS: { code: MonetizationModel; name: string }[] = [
  { code: 'MODEL_3', name: 'Model 3 · Business Ads' },
  { code: 'MODEL_4', name: 'Model 4 · Ad-Free' },
];
const MARKETS: { code: PriceMarket; currency: string; name: string }[] = [{ code: 'US', currency: 'USD', name: 'United States' }, { code: 'ET', currency: 'ETB', name: 'Ethiopia' }];
const INTERVALS: { code: PriceInterval; label: string }[] = [{ code: 'MONTH', label: 'Monthly' }, { code: 'YEAR', label: 'Yearly' }];

const planName = (code: string) => PAID_PLANS.find((p) => p.code === code)?.name ?? code;
const intervalLabel = (code: string) => INTERVALS.find((i) => i.code === code)?.label ?? code;
const money = (minor: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);

type Status = 'In effect' | 'Active (replaced)' | 'Scheduled' | 'Not active';
const TONES: Record<Status, Tone> = { 'In effect': 'good', 'Active (replaced)': 'none', Scheduled: 'info', 'Not active': 'none' };

/** The same rule as the backend: per plan, market and interval, the highest active version already valid is in effect. */
function statuses(rows: PlanPriceVersion[], now: number): Map<string, Status> {
  const current = new Map<string, PlanPriceVersion>();
  for (const r of rows) {
    if (!r.active || Date.parse(r.validFrom) > now) continue;
    const key = `${r.planCode}|${r.market}|${r.interval}`;
    const best = current.get(key);
    if (!best || r.version > best.version) current.set(key, r);
  }
  const out = new Map<string, Status>();
  for (const r of rows) {
    if (!r.active) out.set(r.id, 'Not active');
    else if (Date.parse(r.validFrom) > now) out.set(r.id, 'Scheduled');
    else out.set(r.id, current.get(`${r.planCode}|${r.market}|${r.interval}`)?.id === r.id ? 'In effect' : 'Active (replaced)');
  }
  return out;
}

/** Main units ("25", "25.5", "25.50") to minor units; null with a message when it isn't a positive amount with ≤ 2 decimals. */
function toMinor(text: string): { minor: number } | { error: string } {
  const t = text.trim();
  if (!t) return { error: 'Enter an amount.' };
  if (/^-/.test(t)) return { error: 'Enter an amount above zero.' };
  if (!/^\d+(\.\d+)?$/.test(t)) return { error: 'Enter an amount, like 25.00.' };
  const [whole, frac = ''] = t.split('.');
  if (frac.length > 2) return { error: 'Use at most two decimal places.' };
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) return { error: 'Enter an amount, like 25.00.' };
  if (minor <= 0) return { error: 'Enter an amount above zero.' };
  return { minor };
}

function serverMessage(err: unknown, fallback: string): string {
  const fields = (err as { response?: { data?: { fieldErrors?: { field?: string; message?: string }[] } } })?.response?.data?.fieldErrors;
  if (Array.isArray(fields) && fields.length) return fields.map((f) => f.message).filter(Boolean).join(' ');
  return errorMessage(err, fallback);
}

export default function SuperAdminPrices() {
  const [rows, setRows] = useState<PlanPriceVersion[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<PlanPriceVersion | null>(null);
  const [actionError, setActionError] = useState('');

  const load = useCallback(() => adminApi.prices().then((res) => { setRows(res.data); setLoadError(''); },
    (err: unknown) => { setRows(null); setLoadError(errorMessage(err, "Couldn't load the prices.")); }), []);
  useEffect(() => { void load(); }, [load]);

  const activate = async (row: PlanPriceVersion) => {
    setBusy(true);
    setNotice('');
    try {
      await adminApi.activatePrice(row.id);
      setActionError('');
      await load();
    } catch (err) {
      setActionError(serverMessage(err, "Couldn't activate the version."));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const state = rows ? statuses(rows, Date.now()) : new Map<string, Status>();
  const inEffect = (plan: string, market: string, interval: string) => {
    const row = rows?.find((r) => r.planCode === plan && r.market === market && r.interval === interval && state.get(r.id) === 'In effect');
    return row ? <b>{money(row.amountMinor, row.currency)}</b> : 'No price';
  };
  const describe = (r: PlanPriceVersion) => `${planName(r.planCode)}, ${r.market}, ${intervalLabel(r.interval).toLowerCase()}: ${money(r.amountMinor, r.currency)}`;

  return (
    <div className="sa-stack">
      <PageHead title="Plan prices" lead="Prices for paid plans, per market. Versions are never changed: add a new version, then activate it. Nothing here charges anyone.">
        <button type="button" className="sa-btn sa-primary" onClick={() => { setNotice(''); setAdding(true); }}><Plus aria-hidden="true" />Add a price version</button>
      </PageHead>
      {actionError && <Problem>{actionError}</Problem>}
      {notice && <Done>{notice}</Done>}

      {rows && (
        <div>
          <div className="sa-half">
            {MARKETS.map((m) => (
              <section key={m.code} className="sa-card" aria-label={`In effect: ${m.name}`}>
                <h2>In effect: {m.name} ({m.currency})</h2>
                <table className="sa-prices" aria-label={`Prices in effect, ${m.name} (${m.currency})`}>
                  <thead><tr><th scope="col">Plan</th>{INTERVALS.map((i) => <th key={i.code} scope="col">{i.label}</th>)}</tr></thead>
                  <tbody>
                    {PAID_PLANS.map((p) => <tr key={p.code}><th scope="row">{p.name}</th>{INTERVALS.map((i) => <td key={i.code}>{inEffect(p.code, m.code, i.code)}</td>)}</tr>)}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
          <p className="sa-quiet">Where there is no price, owners see “Price not available”. Owners see prices only where the market's price display is on.</p>
        </div>
      )}

      <section className="sa-card" aria-label="All price versions">
        <h2>Price versions</h2>
        {loadError ? <Failed text={loadError} onRetry={() => { setLoadError(''); void load(); }} /> : !rows ? <Waiting /> : rows.length === 0 ? <Empty sub="Owners see “Price not available” for every paid plan.">No prices yet.</Empty> : (
          <AdminTable label="Price versions" look="wide" cols={['Plan', 'Market', 'Interval', 'Amount', 'Version', 'Status', 'Valid from', 'Stripe price ID', '']} rows={rows.map((r) => {
            const status = state.get(r.id) ?? 'Not active';
            return { id: r.id, cells: [planName(r.planCode), r.market, intervalLabel(r.interval), <span className="sa-money">{money(r.amountMinor, r.currency)}</span>, r.version, <Pill tone={TONES[status]}>{status}</Pill>, dateTime(r.validFrom),
              r.providerPriceRef ? <code>{r.providerPriceRef}</code> : '–',
              !r.active && (
                <button type="button" className="sa-btn" disabled={busy} onClick={() => setConfirm(r)}
                        aria-label={`Activate ${planName(r.planCode)} ${r.market} ${intervalLabel(r.interval).toLowerCase()} version ${r.version}`}>Activate</button>
              )] };
          })} />
        )}
      </section>

      {adding && <NewVersion onClose={() => setAdding(false)} onAdded={() => { setAdding(false); setNotice('Version added. Activate it to make it the price in effect.'); void load(); }} />}
      {confirm && (
        <AdminDialog title="Activate this price?" action="Activate" busyText="Activating…" busy={busy} onClose={() => setConfirm(null)} onConfirm={() => void activate(confirm)}>
          <p>{describe(confirm)} (version {confirm.version}).</p>
          <p>It becomes the price in effect from its start date. Owners see it only where the market's price display is on. It doesn't charge anyone or turn on payment.</p>
        </AdminDialog>
      )}
    </div>
  );
}

function NewVersion({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [plan, setPlan] = useState<MonetizationModel | ''>('');
  const [market, setMarket] = useState<PriceMarket | ''>('');
  const [interval, setInterval] = useState<PriceInterval | ''>('');
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [error, setError] = useState<{ amount?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const currency = MARKETS.find((m) => m.code === market)?.currency;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!plan || !market || !interval) return setError({ form: 'Choose a plan, a market and a billing interval.' });
    const parsed = toMinor(amount);
    if ('error' in parsed) return setError({ amount: parsed.error });
    setError({});
    setBusy(true);
    try {
      await adminApi.createPrice({ planCode: plan, market, interval, amountMinor: parsed.minor, providerPriceRef: ref.trim() || null,
        validFrom: validFrom ? new Date(validFrom).toISOString() : null });
      onAdded();
    } catch (err) {
      setError({ form: serverMessage(err, "Couldn't add the version.") });
      setBusy(false);
    }
  };

  return (
    <AdminDialog title="Add a price version" action="Add version" busyText="Saving…" busy={busy} wide form="price-form" onConfirm={() => undefined} onClose={onClose}>
      <form id="price-form" noValidate onSubmit={submit} className="sa-form">
        <Field label="Plan">{(c) => (
          <select {...c} value={plan} onChange={(e) => setPlan(e.target.value as MonetizationModel)}>
            <option value="">Choose a plan</option>
            {PAID_PLANS.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        )}</Field>
        <fieldset>
          <legend>Market</legend>
          <div className="sa-picks">
            {MARKETS.map((m) => <label key={m.code} className="sa-choice sa-pick"><input type="radio" name="price-market" checked={market === m.code} onChange={() => setMarket(m.code)} />{m.code} ({m.currency})</label>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>Billing interval</legend>
          <div className="sa-picks">
            {INTERVALS.map((i) => <label key={i.code} className="sa-choice sa-pick"><input type="radio" name="price-interval" checked={interval === i.code} onChange={() => setInterval(i.code)} />{i.label}</label>)}
          </div>
        </fieldset>
        <div className="sa-pair">
          <Field label={currency ? `Amount (${currency})` : 'Amount'} help={currency && `Currency: ${currency}`} error={error.amount}>{(c) => <input {...c} inputMode="decimal" autoComplete="off" placeholder="25.00" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          <Field label="Valid from (optional)" help="Blank means now.">{(c) => <input {...c} type="datetime-local" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />}</Field>
        </div>
        <Field label="Stripe price ID (optional)">{(c) => <input {...c} autoComplete="off" placeholder="price_…" value={ref} onChange={(e) => setRef(e.target.value)} />}</Field>
        {error.form && <p role="alert" className="sa-err">{error.form}</p>}
        <p className="sa-xs">The new version isn't active until you activate it.</p>
      </form>
    </AdminDialog>
  );
}
