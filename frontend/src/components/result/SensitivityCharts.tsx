// Графики чувствительности (ТЗ 4.2): как меняются память, первый токен и стоимость, если
// изменить один параметр нагрузки, а GPU и сервер оставить те же. Точки считаются тем же
// движком без записи в историю (POST /calculations/preview).
import { useEffect, useState } from 'react';
import { api } from '@/api';
import type { CalculationInput } from '@/api-types';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import InfoHint from '@/components/ui/info-hint';
import { resultRows, type CandidateRow } from './result-data';

type Param = 'input' | 'output' | 'rps' | 'sessions';
const params: { id: Param; label: string; unit: string }[] = [
  { id: 'input', label: 'Длина запроса', unit: 'ток.' },
  { id: 'output', label: 'Длина ответа', unit: 'ток.' },
  { id: 'rps', label: 'Запросов в секунду', unit: 'запр/с' },
  { id: 'sessions', label: 'Батч', unit: 'сессий' },
];
const FACTORS = [0.25, 0.5, 1, 2, 4];

type Point = {
  x: number;
  base: boolean;
  fits: boolean;
  failed?: boolean;
  reason?: string;
  needGb?: number | null;
  haveGb?: number | null;
  ttftMs?: number | null;
  tcoMln?: number | null;
  servers?: number | null;
};

const fmt = (value?: number | null, digits = 1) =>
  value == null ? '–' : value.toLocaleString('ru-RU', { maximumFractionDigits: digits });

function baseValue(input: CalculationInput, param: Param) {
  const load = input.load ?? {};
  if (param === 'input') return load.inputTokens;
  if (param === 'output') return load.outputTokens;
  if (param === 'rps') return load.targetRps;
  return load.sessionsPerCopy;
}

function withValue(
  input: CalculationInput,
  param: Param,
  value: number,
  gpuId?: number | null,
  platformId?: number | null
) {
  const load = { ...input.load };
  if (param === 'input') load.inputTokens = value;
  if (param === 'output') load.outputTokens = value;
  if (param === 'rps') load.targetRps = value;
  if (param === 'sessions') {
    load.sessionsPerCopy = value;
    load.autoBatch = false;
  }
  // Контекст должен вмещать запрос и ответ
  const need = (load.inputTokens ?? 0) + (load.outputTokens ?? 0);
  if (load.contextTokens != null && load.contextTokens < need) load.contextTokens = need;
  const next: CalculationInput = { ...input, load };
  // Новый подбор – держим ту же GPU и тот же сервер, иначе график сравнивал бы разное железо
  if (input.scenario !== 'OWN_EQUIPMENT') {
    if (gpuId != null) next.gpuId = gpuId;
    if (platformId != null) next.platformId = platformId;
  }
  return next;
}

/** Линия одного показателя; ref – вторая, пунктирная линия-ориентир (например, «есть памяти»). */
function LineChart({
  title,
  unit,
  points,
  value,
  refValue,
  refLabel,
  valueLabel,
  xUnit,
}: {
  title: string;
  unit: string;
  points: Point[];
  value: (p: Point) => number | null | undefined;
  refValue?: (p: Point) => number | null | undefined;
  refLabel?: string;
  /** Подпись основной линии в легенде, когда на графике есть и линия-ориентир. */
  valueLabel?: string;
  xUnit: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 320;
  const H = 150;
  const L = 44;
  const R = 23;
  const T = 12;
  const B = 26;
  const ys = points.flatMap((p) => [value(p), refValue?.(p)]).filter((v): v is number => v != null);
  const max = (Math.max(0, ...ys) || 1) * 1.1;
  // Точки идут в 0,25…4 раза от значения – на логарифмической шкале они встают через равный шаг
  const pos = (v: number) => Math.log(Math.max(v, Number.EPSILON));
  const span = pos(points[points.length - 1].x) - pos(points[0].x);
  const x = (i: number) =>
    L + (W - L - R) * (span ? (pos(points[i].x) - pos(points[0].x)) / span : 0.5);
  const boundary = (i: number) => (i <= 0 ? 0 : i >= points.length ? W : (x(i - 1) + x(i)) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const path = (get: (p: Point) => number | null | undefined) =>
    points
      .map((p, i) => {
        const v = get(p);
        if (v == null) return '';
        return (i && get(points[i - 1]) != null ? 'L' : 'M') + x(i) + ',' + y(v);
      })
      .join(' ');
  const ticks = [0, max / 2, max];
  const shown = hover == null ? null : points[hover];

  return (
    <figure className="min-w-0 rounded-xl border bg-background p-3">
      <figcaption className="flex items-baseline justify-between gap-2 text-sm font-medium">
        {title}
        <span className="text-xs font-normal text-muted-foreground">{unit}</span>
      </figcaption>
      {((refValue && refLabel && valueLabel) || points.some((p) => !p.fits)) && (
        // Подписи линий и контура, чтобы было понятно, где «нужно», «есть» и «не укладывается»
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {refValue && refLabel && valueLabel && (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-[var(--chart-1)]" aria-hidden />
                {valueLabel}
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="w-4 border-t-[1.5px] border-dashed border-muted-foreground"
                  aria-hidden
                />
                {refLabel}
              </span>
            </>
          )}
          {points.some((p) => !p.fits) && (
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block size-2.5 rounded-full border-2 border-rose-600 bg-background"
                aria-hidden
              />
              не укладывается
            </span>
          )}
        </p>
      )}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text
                x={L - 6}
                y={y(t) + 4}
                textAnchor="end"
                fontSize={10}
                fill="var(--muted-foreground)"
              >
                {fmt(t, t < 1 ? 4 : t < 10 ? 2 : 1)}
              </text>
            </g>
          ))}
          {points.map((p, i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 8}
              textAnchor="middle"
              fontSize={10}
              fill="var(--muted-foreground)"
              fontWeight={p.base ? 700 : 400}
            >
              {fmt(p.x, 3)}
            </text>
          ))}
          {refValue && (
            <path
              d={path(refValue)}
              fill="none"
              stroke="var(--muted-foreground)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
          )}
          <path d={path(value)} fill="none" stroke="var(--chart-1)" strokeWidth={2} />
          {hover != null && (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={T}
              y2={H - B}
              stroke="var(--muted-foreground)"
              strokeWidth={1}
            />
          )}
          {points.map((p, i) => {
            const v = value(p);
            return (
              <g key={i}>
                {v != null && (
                  <circle
                    cx={x(i)}
                    cy={y(v)}
                    r={p.base ? 5 : 4}
                    fill={p.fits ? 'var(--chart-1)' : 'var(--background)'}
                    stroke={p.fits ? 'var(--background)' : 'rgb(225 29 72)'}
                    strokeWidth={2}
                  />
                )}
                <rect
                  x={boundary(i)}
                  y={0}
                  width={boundary(i + 1) - boundary(i)}
                  height={H}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>
        {shown && hover != null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-md"
            style={{
              left: `${(x(hover) / W) * 100}%`,
              transform: x(hover) > W / 2 ? 'translateX(-105%)' : 'translateX(5%)',
            }}
          >
            <p className="font-medium whitespace-nowrap">
              {fmt(shown.x, 3)} {xUnit}
              {shown.base && ' · сейчас'}
            </p>
            <p className="whitespace-nowrap tabular-nums">
              {fmt(value(shown), 3)} {unit}
              {refValue && refLabel && ` · ${refLabel} ${fmt(refValue(shown))} ${unit}`}
            </p>
            {!shown.fits && (
              <p className="text-rose-600">
                {shown.failed ? 'Ошибка расчёта' : shown.reason || 'Не укладывается'}
              </p>
            )}
          </div>
        )}
      </div>
    </figure>
  );
}

export default function SensitivityCharts({
  input,
  row,
}: {
  input: CalculationInput;
  row: CandidateRow;
}) {
  const [param, setParam] = useState<Param>('input');
  const [state, setState] = useState<{ key: string; points?: Point[]; error?: string } | null>(
    null
  );
  const meta = params.find(({ id }) => id === param)!;
  const base =
    param === 'sessions'
      ? (row.sessionsPerCopy ?? baseValue(input, param))
      : baseValue(input, param);
  // Строки результата пересобираются при каждом рендере – зависим от чисел, а не от объекта
  const { gpuId, platformId } = row;
  const key = JSON.stringify([param, base, input, gpuId, platformId]);

  useEffect(() => {
    if (base == null) return;
    const controller = new AbortController();
    const values = [
      ...new Set(
        FACTORS.map((f) =>
          f === 1
            ? base
            : param === 'rps'
              ? Math.round(base * f * 10000) / 10000
              : Math.max(1, Math.round(base * f))
        )
      ),
    ];
    api
      .previewCalculationBatch(
        values.map((value) => withValue(input, param, value, gpuId, platformId)),
        controller.signal
      )
      .then(
        (responses) => {
          if (controller.signal.aborted) return;
          const points = responses.map((response, idx): Point => {
            const value = values[idx];
            const candidates = resultRows(response);
            const best = candidates.find((row) => row.isSelected) ?? candidates[0];
            const details = best ?? response.result;
            const own = input.scenario === 'OWN_EQUIPMENT';
            const memory = details?.memory;
            const tco = best?.totalTcoRub ?? details?.cost?.totalTcoRub;
            const fits = own ? details?.placement?.equipmentSufficient === true : best != null;
            const status = details?.performance?.speedStatus;
            return {
              x: value,
              base: value === base,
              fits,
              reason: fits ? undefined : status && status !== 'Не укладывается' ? status : 'Не укладывается',
              needGb: memory?.totalGb,
              haveGb: memory?.availableGb,
              ttftMs: best?.ttftMs ?? details?.performance?.ttftMs,
              tcoMln: tco == null ? null : tco / 1e6,
              servers: best?.servers ?? details?.placement?.servers,
            };
          });
          setState({ key, points });
        },
        () => !controller.signal.aborted && setState({ key, error: 'Не удалось посчитать' })
      );
    return () => controller.abort();
  }, [base, input, param, gpuId, platformId, key]);

  const current = state?.key === key ? state : null;
  const points = current?.points;

  return (
    <section className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-1 font-semibold">
          Что будет, если изменить нагрузку
          <InfoHint label="Как считается">
            Тот же расчёт для этой же GPU и этого же сервера, меняется только один параметр: от
            четверти до четырёх текущих значений. Используются текущие настройки. При автоматическом
            подборе батч может меняться. На вкладке «Батч» задаём его вручную. В историю точки не
            сохраняются. Пустая точка – не укладывается в память, задержку или имеющееся
            оборудование.
          </InfoHint>
        </h3>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={param}
          onValueChange={(value) => value && setParam(value as Param)}
        >
          {params.map(({ id, label }) => (
            <ToggleGroupItem key={id} value={id}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {base == null ? (
        <p className="text-sm text-muted-foreground">В расчёте не задан этот параметр.</p>
      ) : current?.error ? (
        <p role="alert" className="text-sm text-destructive-text">
          {current.error}
        </p>
      ) : !points ? (
        <p role="status" className="text-sm text-muted-foreground">
          Считаем {FACTORS.length} вариантов…
        </p>
      ) : (
        <>
          {points.some((p) => p.failed) && (
            <p role="alert" className="text-sm text-destructive-text">
              Не удалось рассчитать часть значений. Пропуски на графиках не означают, что сервер не
              справится.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-3">
            <LineChart
              title="Видеопамять"
              unit="ГБ"
              xUnit={meta.unit}
              points={points}
              value={(p) => p.needGb}
              refValue={(p) => p.haveGb}
              refLabel="есть на картах"
              valueLabel="нужно модели"
            />
            <LineChart
              title="Первый токен (TTFT)"
              unit="мс"
              xUnit={meta.unit}
              points={points}
              value={(p) => p.ttftMs}
            />
            <LineChart
              title="Владение (TCO)"
              unit="млн ₽"
              xUnit={meta.unit}
              points={points}
              value={(p) => (p.fits ? p.tcoMln : null)}
            />
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Таблица</summary>
            <table className="mt-2 w-full max-w-2xl text-left tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  {[
                    `${meta.label}, ${meta.unit}`,
                    'Нужно, ГБ',
                    'Есть, ГБ',
                    'TTFT, мс',
                    'Серверов',
                    'TCO, млн ₽',
                  ].map((h) => (
                    <th key={h} className="py-1 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.x} className={p.base ? 'font-semibold' : undefined}>
                    <td className="py-1 pr-4">{fmt(p.x, 3)}</td>
                    <td className="py-1 pr-4">{fmt(p.needGb)}</td>
                    <td className="py-1 pr-4">{fmt(p.haveGb)}</td>
                    <td className="py-1 pr-4">{fmt(p.ttftMs, 0)}</td>
                    <td className="py-1 pr-4">{fmt(p.servers, 0)}</td>
                    <td className="py-1 pr-4">
                      {p.failed ? 'Ошибка расчёта' : p.fits ? fmt(p.tcoMln, 3) : 'не укладывается'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
