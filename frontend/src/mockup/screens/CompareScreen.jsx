// Экран 3 «Сравнение» — вариант A против варианта B: таблица и два графика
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

const head = 'text-brand font-bold py-3 px-4';
const colorA = 'var(--primary)';
const colorB = 'var(--muted-foreground)';

function winner(row) {
  if (!row.best || row.a === row.b) return null;
  const aBetter = row.best === 'min' ? row.a < row.b : row.a > row.b;
  return aBetter ? 'a' : 'b';
}

function Value({ row, side }) {
  const best = winner(row) === side;
  return (
    <TableCell className={`px-4 text-right tabular ${best ? 'bg-success/25 font-bold' : ''}`}>
      {num(row[side], row.digits)} {row.unit}
    </TableCell>
  );
}

export default function CompareScreen() {
  const { a, b } = variants;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xl font-bold">
            A: {a.name}, {a.servers} · B: {b.name}, {b.servers}
          </div>
          <div className="text-sm text-muted-foreground mt-1">
            Llama 3.3 70B Instruct · 10 RPS · настройки № 3
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg">
            <Icon icon="solar:link-linear" />
            Скопировать ссылку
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

      <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-5">
        <Panel title="Показатели">
          <div className="border border-border rounded-xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead className={head}>Показатель</TableHead>
                  <TableHead className={`${head} text-right`}>A · {a.name}</TableHead>
                  <TableHead className={`${head} text-right`}>B · {b.name}</TableHead>
                  <TableHead className={`${head} text-right`}>Разница A − B</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="px-4 font-medium">{row.label}</TableCell>
                    <Value row={row} side="a" />
                    <Value row={row} side="b" />
                    <TableCell className="px-4 text-right tabular text-muted-foreground">
                      {diff(
                        Math.round((row.a - row.b) * 10 ** row.digits) / 10 ** row.digits,
                        row.digits
                      )}{' '}
                      {row.unit}
                    </TableCell>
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
