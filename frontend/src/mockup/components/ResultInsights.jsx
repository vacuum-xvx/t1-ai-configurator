// Две карточки под результатом подбора:
// - «Рост нагрузки»: когда текущих серверов перестанет хватать и сколько докупить по годам;
// - «Своё, облако или API»: TCO своего кластера против аренды тех же карт и оплаты API за токены.
// Тарифы облака и API — примеры, их можно поправить прямо в карточке.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Card } from '@/components/ui/card';
import { Hint } from './Hint';
import { num } from '../format';
import { plural } from '../screens/stands/utils';

const YEARS = 5;
const HOURS_IN_YEAR = 24 * 365;
const SECONDS_IN_YEAR = HOURS_IN_YEAR * 3600;

function Segmented({ value, options, onChange, format = (v) => v }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`h-7 px-2.5 rounded-md text-[13px] tabular-nums ${
            value === o ? 'bg-white shadow-sm font-semibold text-slate-900' : 'text-slate-600'
          }`}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}

// Опекс в год и стоимость одного сервера — из TCO и CAPEX выбранного варианта
function unitCosts(v) {
  const opexYear = (v.tco - v.capex) / YEARS;
  return { serverCapex: v.capex / v.servers, serverOpex: opexYear / v.servers, opexYear };
}

function Stat({ label, value, sub, warn }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3.5 py-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums leading-tight">
        {value}
      </div>
      {sub && (
        <div className={`text-xs tabular-nums ${warn ? 'text-amber-700' : 'text-slate-500'}`}>
          {sub}
        </div>
      )}
    </div>
  );
}

export function GrowthCard({ variant, targetRps }) {
  const [growth, setGrowth] = useState(30);
  if (!variant?.servers || variant.tco == null || variant.capex == null) return null;

  const { serverCapex, serverOpex } = unitCosts(variant);
  const perServer = variant.rps / variant.servers;
  let servers = variant.servers;
  let total = 0;
  const rows = [];
  for (let y = 1; y <= YEARS; y += 1) {
    const need = targetRps * (1 + growth / 100) ** (y - 1);
    const next = Math.max(servers, Math.ceil(need / perServer));
    const buy = next - servers;
    servers = next;
    total += (y === 1 ? variant.capex : 0) + buy * serverCapex + servers * serverOpex;
    rows.push({ y, need, servers, buy, total });
  }
  const buys = rows.filter((r) => r.buy > 0);
  const extra = total - variant.tco;

  return (
    <Card className="h-full rounded-2xl border border-slate-200 p-5 shadow-none gap-4 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
          Рост нагрузки
          <Hint>
            Поток растёт на выбранный процент каждый год. Не хватает мощности – докупаем такие же
            серверы в начале года по той же цене.
          </Hint>
        </h2>
        <Segmented
          value={growth}
          options={[0, 20, 30, 50, 100]}
          onChange={setGrowth}
          format={(v) => `+${v}%`}
        />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Stat
          label="Хватит текущих"
          value={
            buys.length
              ? `${buys[0].y - 1} ${plural(buys[0].y - 1, 'год', 'года', 'лет')}`
              : `${YEARS} лет`
          }
        />
        <Stat
          label={`Серверов к ${YEARS}-му году`}
          value={
            <span className="inline-flex items-center gap-1.5">
              {variant.servers}
              <Icon icon="solar:alt-arrow-right-linear" className="text-base text-slate-400" />
              {rows[YEARS - 1].servers}
            </span>
          }
        />
        <Stat
          label={`TCO за ${YEARS} лет`}
          value={`${num(total, 1)} млн ₽`}
          sub={extra > 0.05 ? `+${num(extra, 1)} к расчёту` : 'как в расчёте'}
          warn={extra > 0.05}
        />
      </div>

      {/* Столбики: высота – нужный поток, жёлтым – годы с докупкой */}
      <div className="mt-auto grid grid-cols-5 gap-2 items-end">
        {rows.map((r) => (
          <div key={r.y} className="flex flex-col items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-900 tabular-nums">
              {num(r.need, 1)}
            </span>
            <div className="w-full h-20 flex items-end">
              <div
                className={`w-full rounded-md ${r.buy ? 'bg-amber-300' : 'bg-sky-200'}`}
                style={{ height: `${Math.max(8, (r.need / rows[YEARS - 1].need) * 100)}%` }}
              />
            </div>
            <span className="text-xs text-slate-500">{r.y}-й год</span>
            <span
              className={`text-[11px] tabular-nums ${r.buy ? 'text-amber-700 font-medium' : 'text-slate-400'}`}
            >
              {r.servers} серв.{r.buy ? ` +${r.buy}` : ''}
            </span>
          </div>
        ))}
      </div>
      <div className="text-[11px] text-slate-400 -mt-2">RPS в пике по годам</div>
    </Card>
  );
}

// Примеры тарифов аренды за карту-час, ₽ — для наглядности; заменить на актуальные
const CLOUD_RATE = [
  [/b200/i, 1400],
  [/h200/i, 950],
  [/h100/i, 750],
  [/a100/i, 450],
  [/l40s/i, 300],
];
const cloudRateOf = (gpu) => CLOUD_RATE.find(([re]) => re.test(gpu))?.[1] ?? 500;

function PriceInput({ value, onChange, suffix }) {
  return (
    <label className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 h-6 focus-within:border-sky-400">
      <input
        type="number"
        min="0"
        step="any"
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value)))}
        className="w-12 bg-transparent text-right text-[13px] tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span className="text-xs text-slate-500">{suffix}</span>
    </label>
  );
}

export function AltCostCard({ variant, params }) {
  const gpu = variant?.gpuName || variant?.gpu || '';
  const [rate, setRate] = useState(() => cloudRateOf(gpu));
  const [priceIn, setPriceIn] = useState(0.15);
  const [priceOut, setPriceOut] = useState(0.45);
  const [load, setLoad] = useState(50);
  if (!variant?.cards || variant.tco == null || variant.capex == null) return null;

  const { opexYear } = unitCosts(variant);
  const cloudYear = (variant.cards * rate * HOURS_IN_YEAR) / 1e6;
  const tokensPerSec = Number(params.rps) * (load / 100);
  const apiYear =
    ((tokensPerSec * (Number(params.tokensIn) * priceIn + Number(params.tokensOut) * priceOut)) /
      1000) *
    (SECONDS_IN_YEAR / 1e6);

  const rows = [
    { key: 'own', label: 'Свой кластер', total: variant.tco, color: 'bg-emerald-500' },
    {
      key: 'cloud',
      label: 'Аренда в облаке',
      total: cloudYear * YEARS,
      color: 'bg-sky-500',
      how: (
        <>
          {variant.cards} {plural(variant.cards, 'карта', 'карты', 'карт')} ×{' '}
          <PriceInput value={rate} onChange={setRate} suffix="₽/ч" /> × 24/7 = {num(cloudYear, 1)}{' '}
          млн ₽ в год
        </>
      ),
    },
    {
      key: 'api',
      label: 'API за токены',
      total: apiYear * YEARS,
      color: 'bg-violet-500',
      how: (
        <>
          <PriceInput value={priceIn} onChange={setPriceIn} suffix="₽" /> /{' '}
          <PriceInput value={priceOut} onChange={setPriceOut} suffix="₽" /> за 1 000 токенов запроса
          / ответа = {num(apiYear, 1)} млн ₽ в год
        </>
      ),
    },
  ];
  const max = Math.max(...rows.map((r) => r.total));
  const cheapest = rows.reduce((a, b) => (b.total < a.total ? b : a));
  // Когда покупка обгоняет аренду: CAPEX окупается разницей ежемесячных платежей
  const payback = cloudYear > opexYear ? (variant.capex / (cloudYear - opexYear)) * 12 : null;

  return (
    <Card className="h-full rounded-2xl border border-slate-200 p-5 shadow-none gap-4 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
          Своё, облако или API · {YEARS} лет
          <Hint>
            Тарифы – примеры, впишите свои. Облако: те же карты арендованы круглосуточно. API:
            платим только за реально отправленные токены, поэтому важна средняя загрузка.
          </Hint>
        </h2>
        <span className="flex items-center gap-2 text-[13px] text-slate-500">
          загрузка
          <Segmented
            value={load}
            options={[25, 50, 100]}
            onChange={setLoad}
            format={(v) => `${v}%`}
          />
        </span>
      </div>

      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-slate-900">
                {r.label}
                {r.key === cheapest.key && (
                  <span className="ml-1.5 text-xs font-medium text-emerald-700">дешевле всего</span>
                )}
              </span>
              <b className="tabular-nums text-slate-900">{num(r.total, 1)} млн ₽</b>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${r.color}`}
                style={{ width: `${max ? (r.total / max) * 100 : 0}%` }}
              />
            </div>
            {r.how && (
              <div className="mt-1.5 text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-1">
                {r.how}
              </div>
            )}
          </div>
        ))}
      </div>

      {payback != null && (
        <div className="mt-auto flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
          <span>Покупка окупается против аренды за</span>
          <b className="tabular-nums">
            {payback < 12 ? `${Math.ceil(payback)} мес` : `${num(payback / 12, 1)} года`}
          </b>
        </div>
      )}
    </Card>
  );
}
