import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw, TriangleAlert } from 'lucide-react';
import { errorMessage } from '../../utils/errorMessage';
import {
  adminApi, type PublishGateMarket, type PublishGatePage, type PublishGateRow, type PublishGateSection, type PublishGateSignOffResult,
  type PublishGateSummary,
} from '../../api/adminApi';
import AdminDialog from './AdminDialog';
import { dateTime, day, modelName, statusWord } from './adminFormat';
import { AdminTable, Card, Done, Failed, PageHead, Pager, Pill, Problem, Tabs, Waiting } from './AdminParts';

// AGF FE-4 (register §56–§58): the Super Admin reviews the read-only publishing-gate dry run (BE-6) per market and signs off
// exactly the reviewed report (U-1: the fingerprint at review start is re-checked before the dialog opens, and again by the
// server). The page reads the report, downloads the CSV and posts the sign-off; it never turns the gate or anything else on.
// AGF-S2-54: the outcome first, then the steps to a sign-off. Only the server knows the report changed and only this page knows
// which sections were opened, so a late answer (another market, section or report) must never count as reviewed.

const PAGE_SIZE = 100; // U-5
const VALIDITY_DAYS = 14; // BE-6 D-3
const MARKETS: { value: PublishGateMarket; label: string; place: string }[] = [
  { value: 'ET', label: 'Ethiopia (ET)', place: 'Ethiopia' },
  { value: 'US', label: 'United States (US)', place: 'the United States' },
];
const SECTIONS: { value: PublishGateSection; label: string; countKey: keyof PublishGateSummary['counts'] }[] = [
  { value: 'EXEMPT', label: 'Exempt', countKey: 'exempt' },
  { value: 'ALLOWED', label: 'Allowed', countKey: 'allowed' },
  { value: 'BLOCKED', label: 'Blocked', countKey: 'blocked' },
  { value: 'PUBLISHED_WITHOUT_PLAN', label: 'Published menus without a plan', countKey: 'publishedWithoutPlan' },
  { value: 'REVIEW', label: 'Needs review', countKey: 'review' },
  { value: 'NOT_GATED', label: 'Not gated', countKey: 'notGated' },
];
// U-4: these must be opened (when not empty) before signing off
const MUST_OPEN = SECTIONS.filter((s) => ['BLOCKED', 'PUBLISHED_WITHOUT_PLAN', 'REVIEW'].includes(s.value));

const BLOCKERS: Record<string, string> = {
  CUT_OVER_NOT_CONFIGURED: 'Cut-over date not configured',
  MONETIZATION_NOT_CONFIGURED: 'Monetization not configured',
  OWNER_PLANS_HIDDEN: 'Owner plans are hidden',
};
const REASONS: Record<string, string> = {
  NO_PLAN: 'No plan', PLAN_ENDED: 'Plan ended', CANCELLATION_DUE: 'Cancellation took effect', TRIAL_ENDED: 'Trial ended',
  GRACE_ENDED: 'Grace period ended', GRANDFATHERING_ENDED: 'Grandfathering ended', PERIOD_END_PASSED: 'Period ended',
  PROVIDER_WITHOUT_PERIOD: 'Paid plan without a period', STORED_EXPIRED: 'Expired', TRIAL: 'Free trial',
  ACTIVE_MANUAL: 'Active (manual record)', ACTIVE_OWNER: 'Active (started by the owner)', ACTIVE_PROVIDER: 'Active (paid)',
  GRANDFATHERED: 'Grandfathered', PAST_DUE_IN_GRACE: 'Payment overdue, in grace', DOWNGRADE_DUE: 'Downgrade took effect',
  NOT_GATED: 'Not gated',
};
const FLAGS: Record<string, string> = {
  OWNER_INACTIVE: 'Owner inactive', OWNER_MISSING: 'Owner missing', CREATED_AT_UNKNOWN: 'Creation date unknown',
  ENTITLED_ONLY_BECAUSE_PERIOD_END_OFF: 'Allowed only because period-end is off', PERIOD_END_MISSING: 'Period end missing',
  LEGACY_TRIAL_INTENT: 'Pending trial from before explicit trials', ACTIVE_PRIVATE_MENU: 'Has an active private menu',
  EVALUATION_ERROR: "Couldn't evaluate",
};
const SECTION_NAMES: Record<string, string> = { EXEMPT: 'Exempt', BLOCKED: 'Blocked', EVALUATION_ERROR: "Couldn't evaluate" };
const SESSION_ENDED = 'Your admin session ended. Sign in again.';

const words = (map: Record<string, string>, code?: string) => (code ? map[code] ?? code : '');
const onOff = (on: boolean) => (on ? 'On' : 'Off');
/** The cut-over is one moment for everyone, so it is written in UTC: a reader's own zone could show another day. */
const cutOverText = (iso?: string) => (iso ? `${new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC` : 'Not configured');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const joinList = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
/** "MODEL_2 ACTIVE" is shown as "Model 2, active" */
const planText = (plan?: string) => {
  if (!plan) return 'None';
  const [code, status = ''] = plan.split(' ');
  return /^MODEL_\d$/.test(code) ? [modelName(code), status.toLowerCase().replace(/_/g, ' ')].filter(Boolean).join(', ') : plan;
};
const Facts = ({ rows, two }: { rows: [string, ReactNode][]; two?: boolean }) => (
  <dl className={two ? 'sa-facts sa-facts-2' : 'sa-facts'}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
);

type ApiFailure = { response?: { status?: number; data?: { code?: string } }; code?: string; message?: string };
const changedOnServer = (err: unknown) => (err as ApiFailure)?.response?.data?.code === 'DRY_RUN_CHANGED';

function signOffError(err: unknown): string {
  const f = (err ?? {}) as ApiFailure;
  const status = f.response?.status;
  if (changedOnServer(err) && status === 409) return 'The report changed just now. Refresh and review again.';
  if (status === 409) return errorMessage(err, 'The dry run has blockers.');
  if (status === 401) return SESSION_ENDED;
  if (status === 403) return "Your account can't sign off.";
  if (!f.response && (f.code === 'ERR_NETWORK' || f.message === 'Network Error')) return "Couldn't reach the server; nothing was signed.";
  return errorMessage(err, "Couldn't sign off. Nothing was signed.");
}

/** One review: a report, the sections opened in it, and the section page asked for (`rows` is its answer). */
type Review = { market: PublishGateMarket; summary?: PublishGateSummary; opened: PublishGateSection[]; want?: { section: PublishGateSection; page: number }; rows?: PublishGatePage; failed?: string };
const start = (market: PublishGateMarket, summary?: PublishGateSummary): Review => ({ market, summary, opened: [] });

export default function SuperAdminPublishingGate() {
  const [review, setReview] = useState<Review>(() => start('ET'));
  const [loadError, setLoadError] = useState('');
  const [signProblem, setSignProblem] = useState('');
  const [result, setResult] = useState<PublishGateSignOffResult | null>(null);
  const [csv, setCsv] = useState<{ done?: string; problem?: string }>({});
  const [signing, setSigning] = useState<PublishGateSummary | null>(null); // the exact report the open dialog is about
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const { market, summary, opened, want, rows, failed } = review;
  const shown = useRef<PublishGateMarket>('ET');

  /** The same report again: the review stands. Any other report, or `restart`: it starts over. */
  const take = useCallback((fresh: PublishGateSummary, m: PublishGateMarket, restart = false) => {
    setReview((old) => old.market !== m ? old : !restart && old.summary?.fingerprint === fresh.fingerprint ? { ...old, summary: fresh } : start(m, fresh));
  }, []);
  const load = useCallback((m: PublishGateMarket) => adminApi.publishGateSummary(m).then(
    ({ data }) => { if (shown.current === m) { take(data, m); setLoadError(''); } },
    (err: unknown) => { if (shown.current === m) setLoadError(errorMessage(err, "Couldn't load the dry run.")); }
  ), [take]);
  useEffect(() => { void load(market); }, [market, load]);

  const choose = (m: PublishGateMarket) => {
    shown.current = m;
    setReview(start(m));
    setLoadError('');
    setSignProblem('');
    setResult(null);
    setCsv({});
  };
  const refresh = () => { setSignProblem(''); setLoadError(''); void load(market); };

  const openSection = async (section: PublishGateSection, page = 0) => {
    const asked = { section, page };
    const fingerprint = summary?.fingerprint;
    // the page before stays until the next one arrives; another section starts empty
    setReview((old) => ({ ...old, want: asked, failed: undefined, rows: old.want?.section === section ? old.rows : undefined }));
    const answer = (change: (old: Review) => Partial<Review>) =>
      setReview((old) => (old.want === asked && old.summary?.fingerprint === fingerprint ? { ...old, ...change(old) } : old));
    try {
      const { data } = await adminApi.publishGateSection(market, section, page, PAGE_SIZE);
      answer((old) => ({ rows: data, opened: old.opened.includes(section) ? old.opened : [...old.opened, section] }));
    } catch (err) {
      answer(() => ({ rows: undefined, failed: errorMessage(err, "Couldn't load this section.") }));
    }
  };

  const downloadCsv = async () => {
    setCsv({});
    try {
      const res = await adminApi.publishGateCsv(market);
      const disposition = String((res.headers as Record<string, unknown> | undefined)?.['content-disposition'] ?? '');
      const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `publish-gate-dry-run-${market}.csv`;
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      if (shown.current === market) setCsv({ done: `CSV downloaded at ${new Date().toLocaleTimeString('en-US')}.` });
    } catch (err) {
      if (shown.current === market) setCsv({ problem: errorMessage(err, "Couldn't download the CSV.") });
    }
  };

  // U-1: the report must be the one under review, right before the dialog opens
  const startSignOff = async () => {
    setSignProblem('');
    setResult(null);
    try {
      const fresh = (await adminApi.publishGateSummary(market)).data;
      if (shown.current !== market) return;
      if (fresh.fingerprint !== summary?.fingerprint || fresh.blockers.length > 0) {
        take(fresh, market, true);
        setSignProblem('The report changed since you started reviewing. Refresh and review again.');
        return;
      }
      take(fresh, market);
      setChecked(false);
      setSigning(fresh);
    } catch (err) {
      if (shown.current === market) setSignProblem(errorMessage(err, "Couldn't check the report. Nothing was signed."));
    }
  };

  const submit = async () => {
    if (!checked || busy || !signing) return;
    setBusy(true);
    try {
      setResult((await adminApi.signOffPublishGate(market, signing.fingerprint)).data);
      adminApi.publishGateSummary(market).then(({ data }) => take(data, market), () => undefined);
    } catch (err) {
      setSignProblem(signOffError(err));
      if (changedOnServer(err)) adminApi.publishGateSummary(market).then(({ data }) => take(data, market, true), () => undefined);
    } finally {
      setBusy(false);
      setSigning(null);
    }
  };

  const place = MARKETS.find((m) => m.value === market)!.place;
  return (
    <div className="sa-stack">
      <PageHead title="Publishing gate dry run" lead="Read-only report of what the publishing gate would do. Signing off records your review; it does not turn the gate on.">
        {summary && <span role="status" className="sa-xs">Generated {dateTime(summary.generatedAt)}</span>}
        <button type="button" className="sa-btn" onClick={refresh}><RefreshCw aria-hidden="true" />Refresh report</button>
      </PageHead>
      <fieldset className="sa-market">
        <legend>Market</legend>
        <div className="sa-picks">
          {MARKETS.map((m) => <label key={m.value} className="sa-choice sa-pick"><input type="radio" name="market" value={m.value} checked={market === m.value} onChange={() => choose(m.value)} />{m.label}</label>)}
        </div>
      </fieldset>

      {summary && loadError && <Problem>{loadError}</Problem>}
      {!summary && <section className="sa-card" aria-label="Report">{loadError ? <Failed text={loadError} onRetry={refresh} /> : <Waiting />}</section>}
      {summary && (
        <>
          <div className="sa-lead2">
            <Outcome summary={summary} place={place} />
            <Steps summary={summary} opened={opened} onSignOff={() => void startSignOff()}>
              {signProblem && <p role="alert" className="sa-err">{signProblem}</p>}
              {signProblem === SESSION_ENDED && <p><Link to="/super-admin/login" className="sa-link">Go to admin sign-in</Link></p>}
            </Steps>
          </div>
          {result && <Done label="Sign-off result">Signed off on {dateTime(result.signedAt)}. Valid until {dateTime(new Date(new Date(result.signedAt).getTime() + VALIDITY_DAYS * 86_400_000).toISOString())} for cut-over {cutOverText(result.cutOver)}.</Done>}
          <Warnings summary={summary} />

          <section className="sa-card" aria-label="Restaurants">
            <div className="sa-card-head">
              <h2>Restaurants</h2>
              <button type="button" className="sa-btn" onClick={() => void downloadCsv()}><Download aria-hidden="true" />Download CSV ({market})</button>
            </div>
            {csv.done && <p role="status" className="sa-xs">{csv.done}</p>}
            {csv.problem && <Problem>{csv.problem}</Problem>}
            <div className="sa-gap"><Tabs label="Sections" on={want?.section ?? ''} onChoose={(s) => void openSection(s as PublishGateSection)}
                                          tabs={SECTIONS.map((s) => ({ id: s.value, name: s.label, count: summary.counts[s.countKey] }))} /></div>
            {!want ? <p className="sa-quiet">Choose a section to see what is in it.</p>
              : failed ? <Failed text={failed} onRetry={() => void openSection(want.section, want.page)} />
              : !rows ? <Waiting /> : <SectionTable rows={rows} onPage={(p) => void openSection(want.section, p)} />}
          </section>

          <Card title="Report facts"><Facts two rows={[
            ['Generated', dateTime(summary.generatedAt)], ['Cut-over', cutOverText(summary.cutOver)],
            ['Configuration', summary.config ? `Setting ${summary.config.setting.slice(-1)} (${summary.config.models.map(modelName).join(', ')}), version ${summary.config.version}` : 'Not configured'],
            ['Owner plans', summary.ownerPlansVisible ? 'Visible' : 'Hidden'], ['Trials', onOff(summary.trialsEnabled)], ['Self-service', onOff(summary.selfServiceEnabled)],
            ['Period-end processing', onOff(summary.periodEndEnabled)], ['Billing', onOff(summary.billingEnabled)], ['Publishing gate', onOff(summary.gateEnabled)],
            ['Latest sign-off', summary.latestSignOff?.signedAt
              ? `${dateTime(summary.latestSignOff.signedAt)}${summary.latestSignOff.by ? ` by ${summary.latestSignOff.by}` : ''} (${summary.latestSignOff.valid ? 'valid' : 'no longer valid'})` : 'None'],
          ]} /></Card>
        </>
      )}

      {signing && (
        <AdminDialog title={`Sign off the ${market} dry run`} action={`Sign off ${market}`} busyText="Signing off…" busy={busy} disabled={!checked} wide onConfirm={() => void submit()} onClose={() => setSigning(null)}>
          <p>This records that you reviewed this exact report. It does not turn on publishing restrictions; that is a separate configuration change.</p>
          <Facts rows={[
            ['Market', market], ['Cut-over', cutOverText(signing.cutOver)], ['Configuration version', signing.config?.version], ['Generated', dateTime(signing.generatedAt)],
            ['Counts', `Exempt ${signing.counts.exempt} · Allowed ${signing.counts.allowed} · Blocked ${signing.counts.blocked} · Errors ${signing.counts.errors} · Published menus without a plan ${signing.counts.publishedWithoutPlan} · Needs review ${signing.counts.review}`],
            ['Report fingerprint', <><code>{signing.fingerprint.slice(0, 12)}</code><details className="sa-more"><summary>Full fingerprint</summary><code>{signing.fingerprint}</code></details></>],
          ]} />
          <label className="sa-pick"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span className="sa-strong">I have reviewed this report for {market}</span></label>
        </AdminDialog>
      )}
    </div>
  );
}

/** Every restaurant of the market is in exactly one of the four groups. */
function Outcome({ summary: { counts }, place }: { summary: PublishGateSummary; place: string }) {
  const groups = [['Exempt', counts.exempt, 'exempt'], ['Allowed', counts.allowed, 'allowed'], ['Blocked', counts.blocked, 'blocked'], ["Couldn't evaluate", counts.errors, 'errors']] as const;
  return (
    <Card title="What the gate would do">
      <p className="sa-xs">{counts.total === 0 ? `No restaurants in ${place}` : counts.total === 1 ? `The only restaurant in ${place}` : `All ${counts.total.toLocaleString('en-US')} restaurants in ${place}`}</p>
      <div className="sa-share" aria-hidden="true">{groups.map(([name, n, tone]) => n > 0 && <i key={name} className={`sa-g-${tone}`} style={{ flexGrow: n }} />)}</div>
      <ul aria-label="Outcome" className="sa-tiles">
        {groups.map(([name, n, tone]) => <li key={name}><span><i className={`sa-swatch sa-g-${tone}`} aria-hidden="true" />{name}</span> <b>{n.toLocaleString('en-US')}</b></li>)}
      </ul>
      <dl className="sa-switches sa-gap">
        <div><dt>Published menus without a plan</dt><dd>{counts.publishedWithoutPlan}</dd></div>
        <div><dt>Restaurants that need review</dt><dd>{counts.review}</dd></div>
        <div><dt>Not gated (other countries)</dt><dd>{counts.notGated}</dd></div>
      </dl>
      <p className="sa-xs sa-gap">The first figure counts menus, not restaurants. Restaurants that need review are also in the groups above; those in other countries are not.</p>
    </Card>
  );
}

function Steps({ summary, opened, onSignOff, children }: { summary: PublishGateSummary; opened: PublishGateSection[]; onSignOff: () => void; children: ReactNode }) {
  const blocked = summary.blockers.length > 0;
  const missing = MUST_OPEN.filter((s) => summary.counts[s.countKey] > 0 && !opened.includes(s.value));
  return (
    <Card title="Before you can sign off">
      <ol className="sa-steps">
        <li>
          <span className={blocked ? 'sa-no sa-bad' : 'sa-no sa-good'} aria-hidden="true">1</span>
          <div>
            <b>{blocked ? 'Clear the blockers' : 'No blockers'}</b>
            {blocked ? <div role="alert"><ul aria-label="Blockers">{summary.blockers.map((b) => <li key={b} className="sa-err"><TriangleAlert aria-hidden="true" />{words(BLOCKERS, b)}</li>)}</ul></div> : <p>Cut-over: {cutOverText(summary.cutOver)}</p>}
          </div>
        </li>
        <li>
          <span className={missing.length ? 'sa-no' : 'sa-no sa-good'} aria-hidden="true">2</span>
          <div>
            <b>Open each section</b>
            <ul aria-label="Sections to open" className="sa-opened">
              {MUST_OPEN.map((s) => (
                <li key={s.value}><span>{s.label} ({summary.counts[s.countKey]})</span> {summary.counts[s.countKey] === 0 ? <Pill tone="none">Nothing to open</Pill>
                  : opened.includes(s.value) ? <Pill tone="good">Opened</Pill> : <Pill tone="none">Not opened</Pill>}</li>
              ))}
            </ul>
          </div>
        </li>
        <li>
          <span className="sa-no" aria-hidden="true">3</span>
          <div>
            <b>Sign off</b>
            <p>Records your review for {VALIDITY_DAYS} days.</p>
            <button type="button" className="sa-btn sa-primary" disabled={blocked || missing.length > 0}
                    onClick={(e) => { e.currentTarget.focus(); onSignOff(); }} /* Safari doesn't focus a clicked button, and the dialog gives the focus back */>Sign off {summary.market}…</button>
            {blocked ? <p>Resolve the blockers above before signing off.</p> : missing.length > 0 && <p>Open {joinList(missing.map((s) => s.label))} before signing off.</p>}
            {children}
          </div>
        </li>
      </ol>
    </Card>
  );
}

function Warnings({ summary: { counts, periodEndEnabled, latestSignOff } }: { summary: PublishGateSummary }) {
  const warnings: string[] = [];
  if (counts.errors > 0) warnings.push(`${plural(counts.errors, 'restaurant', 'restaurants')} couldn't be evaluated.`);
  if (counts.review > 0) warnings.push(`${plural(counts.review, 'restaurant needs', 'restaurants need')} review.`);
  if (!periodEndEnabled) warnings.push('Period-end processing is off: some restaurants may be allowed only because of it (see Needs review).');
  if (latestSignOff && !latestSignOff.valid) warnings.push(`The latest sign-off is no longer valid (older than ${VALIDITY_DAYS} days or for another cut-over).`);
  if (warnings.length === 0) return null;
  return <section aria-label="Warnings" className="sa-note sa-caution"><TriangleAlert aria-hidden="true" /><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></section>;
}

function SectionTable({ rows, onPage }: { rows: PublishGatePage; onPage: (page: number) => void }) {
  const label = SECTIONS.find((s) => s.value === rows.section)?.label ?? rows.section;
  const menus = rows.section === 'PUBLISHED_WITHOUT_PLAN';
  const review = rows.section === 'REVIEW';
  if (rows.total === 0) return <p className="sa-quiet">{menus ? 'No published menus in this section.' : 'No restaurants in this section.'}</p>;
  const reason = (r: PublishGateRow) => [
    words(REASONS, r.reason),
    r.pendingRequest ? 'Pending plan request' : '',
    r.openCheckout ? 'Open checkout' : '',
    r.paymentUnderReview ? 'Payment under review' : '',
  ].filter(Boolean).join(' · ');
  return (
    <>
      {menus ? (
        <AdminTable label={label} cols={['Menu', 'Restaurant', 'Restaurant status']} rows={rows.items.map((r, i) => ({ id: r.menuId ?? String(i), cells: [r.menuName, r.name, words(SECTION_NAMES, r.restaurantSection)] }))} />
      ) : (
        <AdminTable label={label} look="wide" cols={['Restaurant', 'Country', 'Created', 'Owner', 'Published menus', 'Plan', review ? 'Flags' : 'Reason']} rows={rows.items.map((r, i) => ({ id: r.businessId ?? String(i), cells: [
          r.name, r.country, day(r.createdAt) || '–', `${r.ownerStatus ? statusWord(r.ownerStatus) : '–'}${r.emailVerified === false ? ' (email not verified)' : ''}`, r.publishedMenus ?? '–', planText(r.plan),
          review ? <ul className="sa-flags">{(r.flags ?? []).map((f) => <li key={f}><Pill tone="warn">{words(FLAGS, f)}</Pill></li>)}</ul> : reason(r) || '–'] }))} />
      )}
      <Pager page={rows.page} size={rows.size} total={rows.total} onGo={onPage} names={['Previous page', 'Next page']} />
    </>
  );
}
