// Экран «Сравнение вариантов» — динамически сравнивает любые 2 выбранных варианта из результатов (включая настроенные ползунками и добавленные через API).
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Panel } from '../components/Panel';
import { Choice } from '../components/Fields';
import { LineChart, StackedBarChart } from '../components/Charts';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';
import { diff, num } from '../format';

const head = 'text-xs font-semibold text-slate-600 py-3 px-3.5';

function winner(row) {
  if (!row.best || row.a === row.b) return null;
  const aBetter = row.best === 'min' ? row.a < row.b : row.a > row.b;
  return aBetter ? 'a' : 'b';
}

function VariantHead({ letter, name }) {
  return (
    <TableHead className={`${head} text-right h-auto`}>
      <span className="block">{letter}</span>
      <span className="block text-xs font-normal text-muted-foreground">{name}</span>
    </TableHead>
  );
}

function Percent({ row }) {
  if (row.a === row.b || !row.b)
    return <TableCell className="px-3.5 text-right text-muted-foreground">—</TableCell>;
  const w = winner(row);
  const color =
    w === 'a' ? 'text-emerald-700' : w === 'b' ? 'text-rose-700' : 'text-muted-foreground';
  return (
    <TableCell className={`px-3.5 text-right tabular font-semibold ${color}`}>
      {diff(Math.round(((row.a - row.b) / row.b) * 100))} %
    </TableCell>
  );
}

function Value({ row, side }) {
  const best = winner(row) === side;
  return (
    <TableCell
      className={`px-3.5 text-right tabular ${
        best ? 'bg-emerald-50/70 text-emerald-950 font-bold' : ''
      }`}
    >
      {num(row[side], row.digits)}
    </TableCell>
  );
}

export default function CompareScreen() {
  const {
    resultCandidates,
    compareSelection,
    setCompareSelection,
    calcParams,
    catalogData,
    runCalculation,
    pushNotification,
  } = useMockup();
  const [copied, setCopied] = useState(false);

  const a = resultCandidates.find((c) => c.id === compareSelection[0]) || resultCandidates[0];
  const b =
    resultCandidates.find((c) => c.id === compareSelection[1]) ||
    resultCandidates[1] ||
    resultCandidates[0];

  if (!a || !b) {
    return (
      <Panel className="max-w-lg mx-auto my-12 text-center">
        <p className="text-muted-foreground mb-3">Нет вариантов для сравнения</p>
        <Button onClick={() => go('result')}>Перейти к результатам</Button>
      </Panel>
    );
  }

  const deltaTco = Math.round((b.tco - a.tco) * 10) / 10;
  const cheaper =
    a.tco <= b.tco
      ? { win: 'A', item: a, other: b, save: deltaTco }
      : { win: 'B', item: b, other: a, save: -deltaTco };
  const savePct = cheaper.other.tco
    ? Math.round((cheaper.save / cheaper.other.tco) * 1000) / 10
    : 0;

  const comparisonRows = [
    { label: 'TTFT p99', a: a.ttft, b: b.ttft, unit: 'мс', digits: 0, best: 'min' },
    { label: 'TPOT p99', a: a.tpot, b: b.tpot, unit: 'мс', digits: 0, best: 'min' },
    { label: 'Держит поток (RPS)', a: a.rps, b: b.rps, unit: '', digits: 1, best: 'max' },
    { label: 'Ускорителей GPU', a: a.cards, b: b.cards, unit: 'шт.', digits: 0, best: 'min' },
    { label: 'Серверов', a: a.servers, b: b.servers, unit: 'шт.', digits: 0, best: 'min' },
    { label: 'Стоек ЦОД', a: a.racks, b: b.racks, unit: 'шт.', digits: 0, best: 'min' },
    { label: 'Энергопотребление', a: a.power, b: b.power, unit: 'кВт', digits: 1, best: 'min' },
    { label: 'CAPEX (закупка)', a: a.capex, b: b.capex, unit: 'млн ₽', digits: 1, best: 'min' },
    { label: 'TCO за 5 лет', a: a.tco, b: b.tco, unit: 'млн ₽', digits: 1, best: 'min' },
  ];

  const makeYears = (c) => {
    if (c.years?.length === 5) return c.years;
    const opexPerYear = (c.tco - c.capex) / 5;
    return [1, 2, 3, 4, 5].map((y) => Math.round((c.capex + opexPerYear * y) * 10) / 10);
  };

  const yearsA = makeYears(a);
  const yearsB = makeYears(b);

  const costSplit = [
    {
      name: `A · ${a.gpu}`,
      values: [a.capex, Math.max(0.1, Math.round((a.tco - a.capex) * 10) / 10)],
    },
    {
      name: `B · ${b.gpu}`,
      values: [b.capex, Math.max(0.1, Math.round((b.tco - b.capex) * 10) / 10)],
    },
  ];

  return (
    <div className="mockup-fade-up flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ModelLogo name={calcParams.model} size={40} />
          <div>
            <h1 className="text-xl font-bold">
              A: {a.cards}× {a.gpu} vs B: {b.cards}× {b.gpu}
            </h1>
            <div className="text-sm text-muted-foreground mt-0.5">
              {calcParams.rps} RPS · горизонт 5 лет
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Смена модели: пересчитывает варианты с теми же нагрузкой и SLA */}
          <div className="w-[260px]">
            <Choice
              id="cmp-model"
              options={catalogData.models.map((m) => ({ value: m.name, note: `${m.n}B` }))}
              value={calcParams.model}
              renderPrefix={(val) => <ModelLogo name={val} size={18} />}
              onChange={(val) => {
                if (!val || val === calcParams.model) return;
                runCalculation({ model: val });
                pushNotification({
                  title: 'Варианты пересчитаны',
                  body: `${val} · ${calcParams.rps} RPS`,
                  kind: 'info',
                });
              }}
            />
          </div>
          <span className="h-6 w-px bg-slate-200 mx-1 hidden sm:block" />
          {/* Чистый выбор пары вариантов с SVG логотипами GPU и поиском */}
          <div className="w-[272px]">
            <Choice
              id="cmp-a"
              options={resultCandidates.map((c) => ({
                value: c.gpu,
                note: `${num(c.tco, 1)} млн`,
              }))}
              value={a.gpu}
              renderPrefix={(val) => <GpuVendorLogo vendorOrName={val} size={18} />}
              onChange={(val) => {
                const found = resultCandidates.find((c) => c.gpu === val);
                if (found) setCompareSelection([found.id, b.id]);
              }}
            />
          </div>
          <span className="text-xs font-semibold text-muted-foreground px-0.5">vs</span>
          <div className="w-[272px]">
            <Choice
              id="cmp-b"
              options={resultCandidates.map((c) => ({
                value: c.gpu,
                note: `${num(c.tco, 1)} млн`,
              }))}
              value={b.gpu}
              renderPrefix={(val) => <GpuVendorLogo vendorOrName={val} size={18} />}
              onChange={(val) => {
                const found = resultCandidates.find((c) => c.gpu === val);
                if (found) setCompareSelection([a.id, found.id]);
              }}
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-10 rounded-lg px-3.5"
            onClick={() => {
              setCopied(true);
              pushNotification({
                title: 'Ссылка на сравнение скопирована',
                body: `${a.gpu} против ${b.gpu}`,
                kind: 'info',
              });
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            <Icon icon={copied ? 'solar:check-circle-linear' : 'solar:link-linear'} />
            {copied ? 'Скопировано' : 'Ссылка'}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3 p-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/80 text-emerald-950">
        <Icon icon="solar:check-circle-bold" className="text-2xl text-emerald-600 shrink-0" />
        <span className="text-base sm:text-lg">
          {cheaper.save === 0 ? (
            <>Оба варианта имеют одинаковый TCO ({num(a.tco, 1)} млн ₽)</>
          ) : (
            <>
              Вариант <b>{cheaper.win}</b> ({cheaper.item.gpu}) выгоднее на{' '}
              <b>{num(cheaper.save, 1)} млн ₽</b> за 5 лет (−{num(savePct, 1)}%)
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-5">
        <Panel title="Сводная таблица показателей">
          <div className="border border-border rounded-xl overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 border-b border-border hover:bg-slate-50">
                  <TableHead className={head}>Показатель</TableHead>
                  <VariantHead letter="A" name={a.gpu} />
                  <VariantHead letter="B" name={b.gpu} />
                  <TableHead className={`${head} text-right`}>A − B</TableHead>
                  <TableHead className={`${head} text-right`}>%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparisonRows.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="px-3 font-medium">
                      {row.label}
                      {row.unit && <span className="text-muted-foreground">, {row.unit}</span>}
                    </TableCell>
                    <Value row={row} side="a" />
                    <Value row={row} side="b" />
                    <TableCell className="px-3 text-right tabular text-muted-foreground">
                      {diff(
                        Math.round((row.a - row.b) * 10 ** row.digits) / 10 ** row.digits,
                        row.digits
                      )}
                    </TableCell>
                    <Percent row={row} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Panel>

        <div className="grid grid-cols-1 gap-5 min-w-0 content-start">
          <Panel title="TCO накопительно по годам, млн ₽">
            <LineChart
              title="TCO накопительно по годам"
              labels={['1-й год', '2-й год', '3-й год', '4-й год', '5-й год']}
              digits={1}
              showValues
              series={[
                { name: `A · ${a.gpu}`, color: 'var(--primary)', values: yearsA },
                { name: `B · ${b.gpu}`, color: 'var(--muted-foreground)', values: yearsB },
              ]}
            />
          </Panel>
          <Panel title="Структура CAPEX и OPEX за 5 лет, млн ₽">
            <StackedBarChart
              title="CAPEX и эксплуатация за 5 лет"
              rows={costSplit}
              unit="млн ₽"
              parts={[
                { name: 'CAPEX (оборудование)', color: 'var(--primary)' },
                { name: 'Эксплуатация за 5 лет', color: 'var(--brand-sky)' },
              ]}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}
