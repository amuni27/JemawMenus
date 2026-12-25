import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { adminApi, type AdImpressions, type AdminAuditItem, type AdminBusiness, type AdminSummary, type AgafariAd, type BillingExceptionSummary, type PublishGateSummary, type TrialIntentOverview } from '../../api/adminApi';
import type { RestaurantAd } from '../../api/restaurantAdsApi';
import { Bars, Chart } from './AdminChart';
import { Card, Empty, Failed, PageHead, Pill, Waiting } from './AdminParts';
import { attention, configText, dailySeries, daysOld, growth, planBars, planCounts, plural, recentActivity, signOffText, type Requests } from './overviewData';

// AGF-S2-51: the approved "Overview B+". Reads only, from existing APIs. Each source loads and fails by itself; the publishing
// gate report, the heaviest request, is asked for last.

type Data = { restaurants: AdminBusiness[]; requests: Requests; exceptions: BillingExceptionSummary; trials: TrialIntentOverview; ads: AgafariAd[];
  deliveries: { name: string; days: AdImpressions['days'][] }; restaurantAds: RestaurantAd[]; activity: AdminAuditItem[]; gate: PublishGateSummary[] };
type Key = keyof Data;
type Sources = { [K in Key]?: { data?: Data[K]; failed?: boolean } };

const PAGE = 100; // the largest page the API allows
const LOADERS: { [K in Key]: () => Promise<Data[K]> } = {
  restaurants: async () => {
    const first = (await adminApi.businesses('', 0, PAGE)).data;
    const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / PAGE) - 1) }, (_, k) => adminApi.businesses('', k + 1, PAGE)));
    return [...new Map([first, ...rest.map((r) => r.data)].flatMap((p) => p.items).map((b) => [b.id, b])).values()];
  },
  requests: async () => { // newest first, so the oldest is the last one on the last page
    let page = (await adminApi.planRequests('PENDING', 0, PAGE)).data;
    if (page.total > PAGE) page = (await adminApi.planRequests('PENDING', Math.ceil(page.total / PAGE) - 1, PAGE)).data;
    return { waiting: page.total, oldest: page.items.at(-1)?.requestedAt ?? null };
  },
  exceptions: async () => (await adminApi.exceptionSummary()).data,
  trials: async () => (await adminApi.trialIntents()).data,
  ads: async () => (await adminApi.ads()).data,
  deliveries: async () => ({ name: '', days: [] }), // see loadDeliveries: it needs the ads
  restaurantAds: async () => (await adminApi.restaurantAds()).data,
  activity: async () => (await adminApi.auditEvents(0, 50)).data.items,
  gate: async () => (await Promise.all((['ET', 'US'] as const).map((m) => adminApi.publishGateSummary(m)))).map((r) => r.data),
};
const loadDeliveries = async (ads: AgafariAd[]): Promise<Data['deliveries']> => {
  const active = ads.filter((a) => a.status === 'ACTIVE');
  const reports = await Promise.all(active.map((a) => adminApi.adImpressions(a.id)));
  return { name: active.length === 1 ? `“${active[0].title}” was` : active.length ? `${active.length} active ads were` : '', days: reports.map((r) => r.data.days) };
};
const STATUSES = [['ACTIVE', 'Active', 'good'], ['PAUSED', 'Paused', 'none'], ['SUSPENDED', 'Suspended', 'bad'], ['ARCHIVED', 'Archived', 'none']] as const;
const OnOff = ({ on }: { on: boolean }) => <Pill tone={on ? 'good' : 'none'}>{on ? 'On' : 'Off'}</Pill>;

export default function SuperAdminOverview() {
  const admin = useOutletContext<AdminSummary>();
  const [s, setS] = useState<Sources>({});
  const [updated, setUpdated] = useState<Date | null>(null);

  const read = useCallback(<K extends Key>(key: K, load: () => Promise<Data[K]> = LOADERS[key]): Promise<Data[K] | null> => load().then(
    (data) => { setS((old) => ({ ...old, [key]: { data } })); return data; },
    () => { setS((old) => ({ ...old, [key]: { failed: true } })); return null; }
  ), []);
  const readAds = useCallback(() => read('ads').then((ads) => read('deliveries', () => (ads ? loadDeliveries(ads) : Promise.reject(new Error('no ads'))))), [read]);
  const readAll = useCallback(() => Promise.all([read('restaurants'), read('requests'), read('exceptions'), read('trials'), read('restaurantAds'), read('activity'), readAds()])
    .then(() => read('gate')).then(() => setUpdated(new Date())), [read, readAds]);
  useEffect(() => { void readAll(); }, [readAll]);

  const refresh = () => { setUpdated(null); void readAll(); };
  const retry = (key: Key) => () => {
    setS((old) => ({ ...old, [key]: undefined }));
    void (key === 'ads' || key === 'deliveries' ? readAds() : read(key));
  };
  /** What a part shows: its content once loaded, otherwise that it is loading or failed */
  const when = <K extends Key>(key: K, what: string, content: (data: Data[K]) => ReactNode) => {
    const source = s[key];
    return source?.data !== undefined ? content(source.data as Data[K]) : source?.failed ? <Failed text={`Couldn't load the ${what}.`} onRetry={retry(key)} /> : <Waiting />;
  };
  const figure = <K extends Key>(key: K, title: string, to: string, content: (data: Data[K]) => [number, ReactNode]) => {
    const source = s[key];
    const [n, sub] = source?.data !== undefined ? content(source.data as Data[K]) : ['–', source?.failed ? "Couldn't load" : 'Loading…'];
    return (
      <section className="sa-figure" aria-label={title}>
        <h2><Link to={`/super-admin/${to}`}>{title}</Link></h2>
        <p className="sa-big">{n.toLocaleString('en-US')}</p>
        <p>{sub}</p>
      </section>
    );
  };

  const now = new Date();
  const oldest = (r: Requests) => (r.oldest ? daysOld(r.oldest, now) : 0);
  const checks: [Key, string][] = [['exceptions', 'the exceptions'], ['requests', 'the plan requests'], ['trials', 'the trials'], ['gate', 'the publishing gate']];
  const unchecked = checks.filter(([k]) => s[k]?.failed).map(([, name]) => name);
  const checking = checks.some(([k]) => !s[k]);
  const todo = attention({ exceptions: s.exceptions?.data, requests: s.requests?.data, trials: s.trials?.data, gate: s.gate?.data }, now);
  const count = (list: { status: string }[] | undefined, status: string) => (list ? list.filter((a) => a.status === status).length : '–');

  return (
    <div className="sa-stack">
      <PageHead title="Overview" lead={`Signed in as ${admin?.email}.`}>
        <p className="sa-xs" role="status">{updated ? `Updated ${updated.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : 'Loading…'}</p>
        <button type="button" className="sa-btn" onClick={refresh} disabled={!updated}><RefreshCw aria-hidden="true" />Refresh</button>
      </PageHead>

      <div className="sa-figures">
        {figure('restaurants', 'Restaurants', 'subscriptions', (list) => [list.length, list.length ? `${growth(list, now).newThisMonth} new in ${now.toLocaleDateString('en-US', { month: 'long' })}` : 'None registered yet'])}
        {figure('restaurants', 'On a plan', 'subscriptions', (list) => { const c = planCounts(list); return [c.onPlan, `${c.trial} on a trial, ${c.none} without a plan`]; })}
        {figure('requests', 'Plan requests waiting', 'plan-requests', (r) => [r.waiting, r.waiting === 0 ? 'None waiting' : `Oldest: ${oldest(r) ? plural(oldest(r), 'day', 'days') : 'today'}`])}
        {figure('exceptions', 'Unresolved exceptions', 'exceptions', (e) => [e.unresolved, e.overdue ? <span className="sa-alarm"><TriangleAlert aria-hidden="true" />{e.overdue} overdue</span> : 'None overdue'])}
      </div>

      <div className="sa-lead2">
        <Card title="Needs attention">
          {unchecked.length > 0 && <p role="alert" className="sa-note"><TriangleAlert aria-hidden="true" />Couldn't check {unchecked.join(', ')}, so this list may be incomplete.</p>}
          {todo.length > 0 && (
            <ul className="sa-todo">
              {todo.map((t) => <li key={t.label}><Pill tone={t.tone}>{t.label}</Pill><div><b>{t.title}</b><p>{t.text}</p></div><Link className="sa-link" to={`/super-admin/${t.to}`}>{t.link}</Link></li>)}
            </ul>
          )}
          {checking ? <p className="sa-mid">{todo.length ? 'Still checking…' : 'Loading…'}</p> : todo.length === 0 && unchecked.length === 0 && <Empty>Nothing needs attention right now.</Empty>}
        </Card>
        <Card title="What's switched on" to="monetization" link="Monetization">
          {when('gate', 'switches', (gate) => {
            const g = gate[0];
            const rows: [string, ReactNode][] = [['Configuration', configText(g.config)], ['Plans shown to owners', <OnOff on={g.ownerPlansVisible} />], ['Trials', <OnOff on={g.trialsEnabled} />], ['Self-service', <OnOff on={g.selfServiceEnabled} />],
              ['Period-end processing', <OnOff on={g.periodEndEnabled} />], ['Billing', <OnOff on={g.billingEnabled} />], ['Publishing gate', <OnOff on={g.gateEnabled} />], ['Gate sign-off', signOffText(gate)]];
            return <dl className="sa-switches">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
          })}
        </Card>
      </div>

      <div className="sa-half">
        <Card title="Restaurants over time">
          {when('restaurants', 'restaurants', (list) => {
            if (!list.length) return <Empty>No restaurants yet.</Empty>;
            const g = growth(list, now);
            return <Chart type="line" title="Restaurants over time" sub={`Registered restaurants at the end of each month, ${g.period}`} cols={['Month', 'Restaurants']} one="restaurant" many="restaurants"
              summary={`Line chart. ${plural(g.values[0], 'restaurant', 'restaurants')} at the end of ${g.full[0]}, ${g.values[11].toLocaleString('en-US')} today.`} values={g.values} short={g.short} full={g.full}
              note={`${now.toLocaleDateString('en-US', { month: 'long' })} is not complete.${g.unknown ? ` ${plural(g.unknown, 'restaurant has', 'restaurants have')} no registration date and ${g.unknown === 1 ? 'is' : 'are'} not in this chart.` : ''}`} />;
          })}
        </Card>
        <Card title="Restaurants by plan" to="subscriptions" link="View subscriptions">
          {when('restaurants', 'plans', (list) => {
            if (!list.length) return <Empty>No restaurants yet.</Empty>;
            const { grandfathered } = planCounts(list);
            return (
              <>
                <p className="sa-xs">{list.length === 1 ? 'The only registered restaurant' : `All ${list.length.toLocaleString('en-US')} registered restaurants`}, today</p>
                <Bars label="Number of restaurants by plan" rows={planBars(list)} />
                {grandfathered > 0 && <p className="sa-xs">{plural(grandfathered, 'subscription is grandfathered: its plan is', 'subscriptions are grandfathered: their plan is')} no longer offered.</p>}
              </>
            );
          })}
        </Card>
      </div>

      <div className="sa-half">
        <Card title="Ad deliveries" to="ads" link="View Agafari ads">
          {when('deliveries', 'deliveries', ({ name, days }) => {
            if (!name) return <Empty sub="Agafari ads has the results of every ad.">No active ads.</Empty>;
            const d = dailySeries(days, now);
            return <Chart type="columns" title="Ad deliveries" sub={`Times ${name} sent with a guest menu, per day, ${d.period}`} cols={['Day', 'Deliveries']} one="delivery" many="deliveries"
              summary={`Column chart. ${plural(d.total, 'delivery', 'deliveries')} in 30 days.`} values={d.values} short={d.short} full={d.full} note="Counted when the ad is sent with a menu. This doesn't confirm a guest saw it." />;
          })}
        </Card>
        <Card title="Ads by status" to="restaurant-ads" link="View restaurant ads">
          {(['ads', 'restaurantAds'] as const).filter((k) => s[k]?.failed).map((k) => <Failed key={k} text={`Couldn't load the ${k === 'ads' ? 'Agafari' : 'restaurant'} ads.`} onRetry={retry(k)} />)}
          <table className="sa-table sa-wide">
            <caption className="sr-only">Number of ads by status, today</caption>
            <thead><tr><th scope="col">Status</th><th scope="col">Agafari ads</th><th scope="col">Restaurant ads</th></tr></thead>
            <tbody>
              {STATUSES.map(([code, name, tone]) => (
                <tr key={code}><th scope="row"><Pill tone={tone}>{name}</Pill></th><td>{code === 'SUSPENDED' ? '–' : count(s.ads?.data, code)}</td><td>{count(s.restaurantAds?.data, code)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="sa-xs">Restaurants manage their own ads. Agafari doesn't count deliveries for them.</p>
        </Card>
      </div>

      <Card title="Recent admin activity" to="audit" link="Audit log">
        {when('activity', 'activity', (items) => {
          const rows = recentActivity(items, { ads: s.ads?.data, restaurantAds: s.restaurantAds?.data });
          if (!rows.length) return <p className="sa-quiet">Nothing but sign-ins in the latest 50 entries.</p>;
          return (
            <>
              <ul className="sa-recent">
                {rows.map((r) => <li key={r.id}><b>{r.what}</b><span>{r.about}</span><time dateTime={r.at}>{new Date(r.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></li>)}
              </ul>
              <p className="sa-xs">From the latest 50 entries. Successful sign-ins are left out.</p>
            </>
          );
        })}
      </Card>
    </div>
  );
}
