import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Bar } from './overviewData';

// AGF-S2-51: the portal's charts, drawn without a library at the real width of their card, so text never shrinks. A chart is
// one keyboard stop: the arrow keys, Home and End read each value. The table below it holds the same values.

const fmt = (n: number) => n.toLocaleString('en-US');
const HEIGHT = 200, LEFT = 40, TOP = 16, BOTTOM = 26;
/** Whole-number grid steps, at most five lines. */
function scale(max: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  const step = Math.ceil([0.5, 1, 2, 2.5].map((s) => s * power).find((s) => s >= 1 && s * 4 >= max) ?? Math.max(1, power * 2.5));
  return { step, top: Math.max(1, Math.ceil(max / step)) * step };
}

type Props = { type: 'line' | 'columns'; title: string; sub: string; summary: string; cols: [string, string]; one: string; many: string;
  values: number[]; short: string[]; full: string[]; note?: string };

export function Chart({ type, title, sub, summary, cols, one, many, values, short, full, note }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  const [at, setAt] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry.contentRect.width))));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const line = type === 'line', n = values.length, last = n - 1;
  const { step, top } = scale(Math.max(...values) * 1.04);
  const right = line ? 14 + fmt(values[last]).length * 8 : 6;
  const slot = (width - LEFT - right) / (line ? Math.max(1, last) : n);
  const x = (k: number) => LEFT + slot * (line ? k : k + 0.5);
  const y = (v: number) => TOP + (HEIGHT - TOP - BOTTOM) * (1 - v / top);
  const every = Math.max(1, Math.ceil((line ? 34 : 58) / slot));
  const highest = values.indexOf(Math.max(...values));
  const points = values.map((v, k) => `${x(k)},${y(v)}`).join(' L');
  const bar = Math.min(24, Math.max(3, slot - 2));
  const column = (v: number, k: number) => {
    const h = y(0) - y(v), r = Math.min(4, bar / 2, h);
    return `M${x(k) - bar / 2},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`;
  };
  const value = (k: number) => `${fmt(values[k])} ${values[k] === 1 ? one : many}`;

  const onKeyDown = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key];
    if (!move) return;
    e.preventDefault();
    const k = Math.max(0, Math.min(last, (at ?? n) + move));
    setAt(k);
    setSaid(`${full[k]}: ${value(k)}`);
  };
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const from = e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT;
    setAt(Math.max(0, Math.min(last, line ? Math.round(from / slot) : Math.floor(from / slot))));
  };
  const gap = line ? 12 : slot / 2 + 6;
  const tip = at === null ? null : { top: Math.max(0, Math.min(HEIGHT - BOTTOM - 50, y(values[at]) - 20)), ...(x(at) > width / 2 ? { right: width - x(at) + gap } : { left: x(at) + gap }) };

  return (
    <>
      <p className="sa-xs">{sub}</p>
      <div ref={box} className="sa-chart" role="img" tabIndex={0} aria-label={`${title}. ${summary} The left and right arrow keys read each value.`} onKeyDown={onKeyDown} onPointerDown={onPointer}
           onPointerMove={onPointer} onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)} onBlur={() => setAt(null)}>
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {Array.from({ length: top / step + 1 }, (_, k) => k * step).map((v) => (
            <g key={v}><line className={v ? 'sa-grid' : 'sa-base'} x1={LEFT} x2={width - right} y1={y(v)} y2={y(v)} /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text></g>
          ))}
          {short.map((s, k) => (last - k) % every === 0 && (x(k) - LEFT > 12 || line) && (
            <text key={k} x={x(k) > width - 26 ? width : x(k)} y={HEIGHT - 6} textAnchor={x(k) > width - 26 ? 'end' : 'middle'}>{s}</text>
          ))}
          {line ? (
            <>
              <path className="sa-wash" d={`M${x(0)},${y(0)} L${points} L${x(last)},${y(0)}Z`} />
              <path className="sa-line" d={`M${points}`} />
              {at !== null && <line className="sa-cross" x1={x(at)} x2={x(at)} y1={TOP} y2={y(0)} />}
              <circle className="sa-dot" cx={x(at ?? last)} cy={y(values[at ?? last])} r="5" />
              <text className="sa-val" x={x(last) + 10} y={y(values[last]) + 4}>{fmt(values[last])}</text>
            </>
          ) : (
            <>
              {values.map((v, k) => v > 0 && <path key={k} className={at === null || at === k ? 'sa-col' : 'sa-col sa-dim'} d={column(v, k)} />)}
              {values[highest] > 0 && at === null && <text className="sa-val" x={Math.min(x(highest), width - 12)} y={y(values[highest]) - 5} textAnchor="middle">{fmt(values[highest])}</text>}
            </>
          )}
        </svg>
        {at !== null && tip && <div className="sa-tip" style={tip} aria-hidden="true"><b>{value(at)}</b>{full[at]}</div>}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="chart-value">{said}</p>
      {note && <p className="sa-xs">{note}</p>}
      <Details summary="Show as a table" caption={`${title}. ${sub}`} cols={cols} rows={values.map((v, k) => [full[k], v])} />
    </>
  );
}

export function Details({ summary, caption, cols, rows }: { summary: string; caption: string; cols: [string, string]; rows: [string, number][] }) {
  return (
    <details className="sa-more">
      <summary>{summary}</summary>
      <div className="sa-scroll" role="region" tabIndex={0} aria-label={`${caption} (table)`}>
        <table className="sa-table">
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{rows.map(([name, v], k) => <tr key={k}><th scope="row">{name}</th><td>{fmt(v)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

/** Horizontal bars: name, bar and number on one row, so they already read as text. */
export function Bars({ label, rows }: { label: string; rows: Bar[] }) {
  const id = useId();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="sa-bars" aria-label={label}>
      {rows.map((r, k) => (
        <li key={`${id}${k}`}>
          <span>{r.name}{r.sub && <small> {r.sub}</small>}</span>
          <i aria-hidden="true"><b className={r.gray ? 'sa-gray' : ''} style={{ width: r.value ? `${Math.max(1.5, (r.value / max) * 100)}%` : 0 }} /></i>
          <strong>{fmt(r.value)}</strong>
        </li>
      ))}
    </ul>
  );
}
