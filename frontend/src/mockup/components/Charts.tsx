// Графики обычным inline SVG — без библиотек. Ширина тянется по блоку (viewBox).
import { num } from '../format';

interface LegendItem {
  name: string;
  color: string;
}
interface ChartSeries extends LegendItem {
  values: number[];
}

const W = 640;

// Удобная шкала: круглый шаг 1/2/5 × 10^n и границы, кратные шагу
function niceScale(lo: number, hi: number, ticks = 4) {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const values = [];
  for (let v = min; v <= max + step / 2; v += step) values.push(v);
  return { min, max, values };
}

function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="flex flex-wrap gap-4 mt-2 text-sm text-muted-foreground">
      {items.map((item) => (
        <span key={item.name} className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-sm" style={{ background: item.color }} />
          {item.name}
        </span>
      ))}
    </div>
  );
}

// Линейный график. series: [{ name, color, values }], labels — подписи по оси X.
// showValues — подписать значения в точках (для коротких рядов).
export function LineChart({
  title,
  labels,
  series,
  height = 220,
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
  const pad = { l: 44, r: 28, t: 18, b: 26 };
  const all = series.flatMap((s) => s.values);
  const scale = niceScale(yMin ?? Math.min(...all), Math.max(...all));
  // Отступ точек от оси: подписи крайних значений не налезают на шкалу
  const inset = showValues ? 28 : 0;
  const x = (i: number) =>
    pad.l + inset + (i * (W - pad.l - pad.r - 2 * inset)) / (labels.length - 1);
  const y = (v: number) =>
    height - pad.b - ((v - scale.min) * (height - pad.t - pad.b)) / (scale.max - scale.min);
  // У нижней линии подпись под точкой, у остальных — над ней
  const isLowest = (s: ChartSeries, i: number) =>
    series.every((o) => o === s || o.values[i] > s.values[i]);

  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
        {scale.values.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-border" />
            <text
              x={pad.l - 8}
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
                y={height - 6}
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
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {showValues &&
              s.values.map((v, i) => (
                <g key={i}>
                  <circle cx={x(i)} cy={y(v)} r="3.5" fill={s.color} />
                  <text
                    x={x(i)}
                    y={isLowest(s, i) && series.length > 1 ? y(v) + 18 : y(v) - 9}
                    textAnchor="middle"
                    className="fill-foreground text-[11px] font-semibold tabular"
                  >
                    {num(v, digits)}
                  </text>
                </g>
              ))}
          </g>
        ))}
      </svg>
      <Legend items={series} />
    </figure>
  );
}

// Горизонтальные столбцы с накоплением. rows: [{ name, values: [часть1, часть2] }],
// parts: [{ name, color }] — части столбца в том же порядке.
export function StackedBarChart({
  title,
  rows,
  parts,
  digits = 1,
  unit = '',
}: {
  title: string;
  rows: Pick<ChartSeries, 'name' | 'values'>[];
  parts: LegendItem[];
  digits?: number;
  unit?: string;
}) {
  const pad = { l: 150, r: 120 };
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
                {row.name}
              </text>
              {row.values.map((v, i) => {
                const x0 = left;
                left += w(v);
                return (
                  <g key={parts[i].name}>
                    <rect x={x0} y={top} width={w(v)} height="30" fill={parts[i].color} />
                    <text
                      x={x0 + w(v) / 2}
                      y={top + 15}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className={`text-[12px] font-semibold tabular ${i === 0 ? 'fill-primary-foreground' : 'fill-foreground'}`}
                    >
                      {num(v, digits)}
                    </text>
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
