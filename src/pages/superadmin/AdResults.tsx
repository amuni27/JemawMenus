import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdImpressions, type AgafariAd } from '../../api/adminApi';
import { Bars, Chart, Details } from './AdminChart';
import { Card, Empty, Failed, Pill, Waiting } from './AdminParts';
import { dailySeries, plural } from './overviewData';

// AGF-S2-51: how often one Agafari ad was delivered, per day and per restaurant. Deliveries with a guest menu, not views (C5).

const TOP = 6;

/** Give it `key={ad.id}`: another ad starts afresh. */
export default function AdResults({ ad }: { ad: AgafariAd }) {
  const [report, setReport] = useState<AdImpressions | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => adminApi.adImpressions(ad.id).then((res) => setReport(res.data), () => setFailed(true)), [ad.id]);
  useEffect(() => { void load(); }, [load]);

  const retry = () => { setFailed(false); void load(); };
  const daily = report && dailySeries([report.days]);
  const restaurants = report?.restaurants ?? [];
  return (
    <section aria-label={`Results of ${ad.title}`} className="sa-lead2">
      <Card title={`Deliveries: ${ad.title}`}>
        <p><Pill tone={ad.status === 'ACTIVE' ? 'good' : 'none'}>{ad.status === 'ACTIVE' ? 'Active' : ad.status === 'PAUSED' ? 'Paused' : 'Archived'}</Pill></p>
        {failed ? <Failed text="Couldn't load the deliveries." onRetry={retry} /> : !daily ? <Waiting /> : report.total === 0 ? <Empty>No deliveries yet.</Empty> : (
          <Chart type="columns" title={`Deliveries: ${ad.title}`} sub={`Times this ad was sent with a guest menu, per day, ${daily.period}`} cols={['Day', 'Deliveries']} one="delivery" many="deliveries"
                 summary={`Column chart. ${plural(daily.total, 'delivery', 'deliveries')} in 30 days.`} values={daily.values} short={daily.short} full={daily.full} />
        )}
      </Card>
      <Card title="Where it was shown">
        {failed ? <p className="sa-quiet">Not loaded.</p> : !report ? <Waiting /> : restaurants.length === 0 ? <p className="sa-quiet">No restaurants yet.</p> : (
          <>
            <p className="sa-xs">{restaurants.length > TOP ? `Top ${TOP} of ${restaurants.length} restaurants` : plural(restaurants.length, 'restaurant', 'restaurants')}, all time: {plural(report.total, 'delivery', 'deliveries')}</p>
            <Bars label="Deliveries by restaurant" rows={restaurants.slice(0, TOP).map((r) => ({ name: r.businessName, value: r.served }))} />
            {restaurants.length > TOP && <Details summary={`Show all ${restaurants.length}`} caption="Deliveries by restaurant, all time" cols={['Restaurant', 'Deliveries']} rows={restaurants.map((r) => [r.businessName, r.served])} />}
          </>
        )}
      </Card>
    </section>
  );
}
