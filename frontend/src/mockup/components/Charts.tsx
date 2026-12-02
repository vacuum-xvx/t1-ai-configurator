// Графики inline SVG: с достаточным отступом по оси Y и снизу, чтобы подписи точек никогда не налезали на подписи лет.
import { num } from '../format';

interface LegendItem {
  name: string;
  color: string;
}
interface ChartSeries extends LegendItem {
  values: number[];
}

const W = 640;

function niceScale(lo, hi, ticks = 4, padBottom = false) {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
  let min = Math.floor(lo / step) * step;
  if (padBottom && (lo - min) < step * 0.35) {
    min = Math.max(0, min - step);
  }
  const max = Math.ceil(hi / step) * step;
  const values = [];
  for (let v = min; v <= max + step / 2; v += step) values.push(v);
  return { min, max, values };
}

function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="flex flex-wrap gap-4 mt-2.5 text-xs text-muted-foreground">
      {items.map((item) => (
        <span key={item.name} className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: item.color }} />
          {item.name}
        </span>
      ))}
    </div>
  );
}

export function LineChart({
  title,
  labels,
  series,
  height = 240,
  tickEvery = 1,
  digits = 0,
  yMin,
  showValues = false,
}: {
  title: string;
  labels: string[];
  series: ChartSeries[];
  height?: number;
  tickEvery?: number;
  digits?: number;
  yMin?: number;
  showValues?: boolean;
}) {
  const pad = { l: 52, r: 34, t: 24, b: 42 };
  const all = series.flatMap((s) => s.values);
  const scale = niceScale(yMin ?? Math.min(...all), Math.max(...all), 4, showValues);
  const inset = showValues ? 32 : 0;
  const x = (i) => pad.l + inset + (i * (W - pad.l - pad.r - 2 * inset)) / (labels.length - 1);
  const y = (v) =>
    height - pad.b - ((v - scale.min) * (height - pad.t - pad.b)) / (scale.max - scale.min);
  const isLowest = (s, i) => series.every((o) => o === s || o.values[i] > s.values[i]);

  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
        {scale.values.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-border" />
            <text
              x={pad.l - 10}
              y={y(v)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-muted-foreground text-[11px] tabular"
            >
              {num(v, 0)}
            </text>
          </g>
        ))}
        {labels.map(
          (label, i) =>
            i % tickEvery === 0 && (
              <text
                key={label}
                x={x(i)}
                y={height - 8}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {label}
              </text>
            )
        )}
        {series.map((s) => (
          <g key={s.name}>
            <polyline
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              fill="none"
              stroke={s.color}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {showValues &&
              s.values.map((v, i) => {
                const below = isLowest(s, i) && series.length > 1 && y(v) + 16 < height - pad.b + 12;
                return (
                  <g key={i}>
                    <circle cx={x(i)} cy={y(v)} r="3.5" fill={s.color} />
                    <text
                      x={x(i)}
                      y={below ? y(v) + 15 : y(v) - 10}
                      textAnchor="middle"
                      className="fill-foreground text-[11px] font-semibold tabular"
                    >
                      {num(v, digits)}
                    </text>
                  </g>
                );
              })}
          </g>
        ))}
      </svg>
      <Legend items={series} />
    </figure>
  );
}

export function StackedBarChart({ title, rows, parts, digits = 1, unit = '' }) {
  const pad = { l: 170, r: 120 };
  const rowH = 46;
  const height = rows.length * rowH + 8;
  const max = Math.max(...rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
  const w = (v: number) => (v * (W - pad.l - pad.r)) / max;

  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
        {rows.map((row, ri) => {
          const top = ri * rowH + 8;
          const total = row.values.reduce((a, b) => a + b, 0);
          let left = pad.l;
          return (
            <g key={row.name}>
              <text
                x={pad.l - 10}
                y={top + 15}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-foreground text-[12px] font-semibold"
              >
                {row.name.length > 22 ? `${row.name.slice(0, 21)}…` : row.name}
              </text>
              {row.values.map((v, i) => {
                const x0 = left;
                const segW = w(v);
                left += segW;
                return (
                  <g key={parts[i].name}>
                    <rect x={x0} y={top} width={segW} height="30" rx="2" fill={parts[i].color} />
                    {segW >= 36 && (
                      <text
                        x={x0 + segW / 2}
                        y={top + 15}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        className={`text-[11px] font-semibold tabular ${
                          i === 0 ? 'fill-primary-foreground' : 'fill-foreground'
                        }`}
                      >
                        {num(v, digits)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text
                x={left + 8}
                y={top + 15}
                dominantBaseline="middle"
                className="fill-muted-foreground text-[12px] tabular"
              >
                {`= ${num(total, digits)} ${unit}`}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend items={parts} />
    </figure>
  );
}
