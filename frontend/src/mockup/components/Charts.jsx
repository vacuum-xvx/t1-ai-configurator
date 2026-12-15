// Графики inline SVG: с достаточным отступом по оси Y и снизу, чтобы подписи точек никогда не налезали на подписи лет.
import { num } from '../format';

const W = 640;

function niceScale(lo, hi, ticks = 4, padBottom = false) {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
  let min = Math.floor(lo / step) * step;
  if (padBottom && lo - min < step * 0.35) {
    min = Math.max(0, min - step);
  }
  const max = Math.ceil(hi / step) * step;
  const values = [];
  for (let v = min; v <= max + step / 2; v += step) values.push(v);
  return { min, max, values, digits: Math.max(0, -Math.floor(Math.log10(step))) };
}

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-4 mt-2.5 text-xs text-muted-foreground">
      {items.map((item) => (
        <span key={item.name} className="inline-flex items-center gap-1.5">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full"
            style={{ background: item.color }}
          />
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
}) {
  const pad = { l: 52, r: 34, t: 24, b: 42 };
  const all = series.flatMap((s) => s.values);
  const scale = niceScale(yMin ?? Math.min(...all), Math.max(...all), 4, showValues);
  const precision = Math.min(6, Math.max(digits, scale.digits));
  const inset = showValues ? 32 : 0;
  const x = (i) => pad.l + inset + (i * (W - pad.l - pad.r - 2 * inset)) / (labels.length - 1);
  const y = (v) =>
    height - pad.b - ((v - scale.min) * (height - pad.t - pad.b)) / (scale.max - scale.min);
  const isLowest = (s, i) =>
    series.every((o) => o === s || o.values[i] == null || o.values[i] > s.values[i]);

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
              {num(v, Math.min(6, scale.digits))}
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
                if (
                  series.some(
                    (other) =>
                      other !== s &&
                      other.values[i] === v &&
                      series.indexOf(other) < series.indexOf(s)
                  )
                )
                  return null;
                const below =
                  isLowest(s, i) && series.length > 1 && y(v) + 16 < height - pad.b + 12;
                return (
                  <g key={i}>
                    <circle cx={x(i)} cy={y(v)} r="3.5" fill={s.color} />
                    <text
                      x={x(i)}
                      y={below ? y(v) + 15 : y(v) - 10}
                      textAnchor="middle"
                      className="fill-foreground text-[11px] font-semibold tabular"
                    >
                      {num(v, precision)}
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

export function StackedBarChart({ title, rows, parts, digits = 1, unit = '', labelWidth = 170 }) {
  const pad = { l: labelWidth, r: 120 };
  const rowH = 46;
  const height = rows.length * rowH + 8;
  const max = Math.max(...rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
  const w = (v) => (max > 0 ? (v * (W - pad.l - pad.r)) / max : 0);

  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
        {rows.map((row, ri) => {
          const top = ri * rowH + 8;
          const total = row.values.reduce((a, b) => a + b, 0);
          const factor = 10 ** digits;
          const roundedSum = row.values.reduce((sum, v) => sum + Math.round(v * factor), 0);
          const sign = roundedSum === Math.round(total * factor) ? '=' : '≈';
          let left = pad.l;
          return (
            <g key={row.name}>
              <foreignObject x={8} y={top} width={pad.l - 18} height={30}>
                <div className="grid h-full min-w-0 content-center">
                  <span
                    className="truncate text-right text-[12px] font-semibold text-foreground"
                    title={row.name}
                  >
                    {row.name}
                  </span>
                </div>
              </foreignObject>
              {row.values.map((v, i) => {
                const x0 = left;
                const segW = w(v);
                left += segW;
                return (
                  <g key={parts[i].name}>
                    <title>
                      {parts[i].name} · {num(v, 6)} {unit}
                    </title>
                    <rect x={x0} y={top} width={segW} height="30" rx="2" fill={parts[i].color} />
                    {segW >= 10 + 8 * num(v, digits).length && (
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
                {`${sign} ${num(total, digits)} ${unit}`}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend items={parts} />
    </figure>
  );
}
