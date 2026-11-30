// Экран 3 «Сравнение» — вариант A против варианта B: таблица и два графика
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
import { LineChart, StackedBarChart } from '../components/Charts';
import { diff, num } from '../format';
import { conclusion, costSplit, rows, tcoByYear, variants } from '../data/compare';

const head = 'text-brand font-bold py-3 px-3';
const colorA = 'var(--primary)';
const colorB = 'var(--muted-foreground)';

type ComparisonRow = (typeof rows)[number];

function winner(row: ComparisonRow) {
  if (!row.best || row.a === row.b) return null;
  const aBetter = row.best === 'min' ? row.a < row.b : row.a > row.b;
  return aBetter ? 'a' : 'b';
}

// Заголовок столбца в две строки: буква варианта и его состав — чтобы таблица помещалась рядом с графиками
function VariantHead({ letter, name }: { letter: string; name: string }) {
  return (
    <TableHead className={`${head} text-right h-auto`}>
      <span className="block">{letter}</span>
      <span className="block text-xs font-normal text-muted-foreground">{name}</span>
    </TableHead>
  );
}

// Разница в %: зелёная — A лучше, красная — хуже, серая — не сравниваем
function Percent({ row }: { row: ComparisonRow }) {
  if (row.a === row.b)
    return <TableCell className="px-3 text-right text-muted-foreground">—</TableCell>;
  const w = winner(row);
  const color =
    w === 'a' ? 'text-green-700' : w === 'b' ? 'text-destructive-text' : 'text-muted-foreground';
  return (
    <TableCell className={`px-3 text-right tabular font-semibold ${color}`}>
      {diff(Math.round(((row.a - row.b) / row.b) * 100))} %
    </TableCell>
  );
}

function Value({ row, side }: { row: ComparisonRow; side: 'a' | 'b' }) {
  const best = winner(row) === side;
  return (
    <TableCell className={`px-3 text-right tabular ${best ? 'bg-success/25 font-bold' : ''}`}>
      {num(row[side], row.digits)}
    </TableCell>
  );
}

export default function CompareScreen() {
  const { a, b } = variants;
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xl font-bold">
            A: {a.name}, {a.servers} · B: {b.name}, {b.servers}
          </div>
          <div className="text-sm text-muted-foreground mt-1">
            Llama 3.3 70B Instruct · BF16 · 10 RPS · настройки № 3
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" onClick={() => setCopied(true)}>
            <Icon icon={copied ? 'solar:check-circle-linear' : 'solar:link-linear'} />
            {copied ? 'Скопировано' : 'Скопировать ссылку'}
          </Button>
          <Button variant="outline" size="lg">
            <Icon icon="solar:download-linear" />
            Экспорт CSV
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3 p-4 rounded-xl bg-success/20 text-green-900">
        <Icon icon="solar:check-circle-bold" className="text-2xl text-green-700 shrink-0" />
        <span className="text-lg">{conclusion}</span>
      </div>

      <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5">
        <Panel title="Показатели">
          <div className="border border-border rounded-xl overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead className={head}>Показатель</TableHead>
                  <VariantHead letter="A" name={a.name} />
                  <VariantHead letter="B" name={b.name} />
                  <TableHead className={`${head} text-right`}>A − B</TableHead>
                  <TableHead className={`${head} text-right`}>%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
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

        <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-1 gap-5 min-w-0 content-start">
          <Panel title="TCO накопительно по годам, млн руб.">
            <LineChart
              title="TCO накопительно по годам"
              labels={tcoByYear.labels}
              digits={1}
              showValues
              series={[
                { name: `A · ${a.name}`, color: colorA, values: tcoByYear.a },
                { name: `B · ${b.name}`, color: colorB, values: tcoByYear.b },
              ]}
            />
          </Panel>
          <Panel title="CAPEX и эксплуатация за 5 лет, млн руб.">
            <StackedBarChart
              title="CAPEX и эксплуатация за 5 лет"
              rows={costSplit}
              unit="млн руб."
              parts={[
                { name: 'CAPEX', color: 'var(--primary)' },
                { name: 'Эксплуатация за 5 лет', color: 'var(--brand-sky)' },
              ]}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}
