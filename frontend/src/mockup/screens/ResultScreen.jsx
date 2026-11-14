// Экран 2 «Результат» — вердикт, метрики, кандидаты по возрастанию TCO и отсеянные варианты.
// Своя таблица вместо ResultVariantCard сайта: там подписи «Первый / Следующий токен», а нужны TTFT / TPOT.
import { Fragment, useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Metric, Panel } from '../components/Panel';
import { SpeedBadge } from '../components/Badges';
import { go } from '../useHashRoute';
import { kw, num, rub } from '../format';
import { candidates, rejected, request, settingsVersion } from '../data/result';

const head = 'text-brand font-bold py-3 px-3';

export default function ResultScreen() {
  const [selected, setSelected] = useState(['h200', 'h100']);
  const [open, setOpen] = useState('h200');
  const best = candidates[0];

  const toggle = (id) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl mb-2">Результат подбора</h1>
            <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-2">
              {request}
              <Badge variant="outline">настройки № {settingsVersion}</Badge>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline">
              <Icon icon="solar:restart-linear" />
              Повторить расчёт
            </Button>
            <Button variant="outline" onClick={() => go('select')}>
              <Icon icon="solar:copy-linear" />
              Скопировать в форму
            </Button>
            <Button variant="outline">
              <Icon icon="solar:download-linear" />
              Экспорт CSV
            </Button>
            <Button onClick={() => go('compare')} disabled={selected.length < 2}>
              <Icon icon="solar:chart-2-linear" />
              Сравнить выбранные
            </Button>
          </div>
        </div>
      </Panel>

      <div className="p-4 rounded-xl font-bold text-xl bg-success/20 text-green-800">
        Помещается. Лучший вариант — {best.servers} сервера с {best.cards} × H200: TCO за 5 лет{' '}
        {rub(best.tco)}
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Metric
          label="Серверов"
          value={best.servers}
          hint={`${best.cards} × H200, TP = ${best.tp}`}
        />
        <Metric
          label="Пропускная способность"
          value={`${num(best.rps, 1)} RPS`}
          hint="при цели 10"
        />
        <Metric
          label="TTFT / TPOT p99"
          value={`${best.ttft} / ${best.tpot} мс`}
          hint="нормы 500 / 50 мс"
        />
        <Metric label="TCO за 5 лет" value={rub(best.tco)} hint={`CAPEX ${num(best.capex, 1)}`} />
      </div>

      <Panel title={`Кандидаты: ${candidates.length} · по возрастанию TCO`}>
        <div className="border border-border rounded-xl overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead className="w-10 px-3" />
                <TableHead className={head}>GPU</TableHead>
                <TableHead className={head}>Платформа</TableHead>
                <TableHead className={`${head} text-right`}>TP</TableHead>
                <TableHead className={`${head} text-right`}>Карт</TableHead>
                <TableHead className={`${head} text-right`}>Серверов</TableHead>
                <TableHead className={`${head} text-right`}>Стоек</TableHead>
                <TableHead className={`${head} text-right`}>Мощность</TableHead>
                <TableHead className={`${head} text-right`}>TTFT p99</TableHead>
                <TableHead className={`${head} text-right`}>TPOT p99</TableHead>
                <TableHead className={`${head} text-right`}>RPS</TableHead>
                <TableHead className={`${head} text-right`}>CAPEX, млн руб.</TableHead>
                <TableHead className={`${head} text-right`}>TCO 5 лет, млн руб.</TableHead>
                <TableHead className={head}>Скорость</TableHead>
                <TableHead className="px-3" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {candidates.map((c) => (
                <Fragment key={c.id}>
                  <TableRow className={c.id === best.id ? 'bg-success/10' : ''}>
                    <TableCell className="px-3">
                      <input
                        type="checkbox"
                        aria-label={`Выбрать ${c.gpu} для сравнения`}
                        checked={selected.includes(c.id)}
                        onChange={() => toggle(c.id)}
                        className="size-4 accent-primary align-middle"
                      />
                    </TableCell>
                    <TableCell className="px-3 font-semibold">
                      {c.details ? (
                        <button
                          type="button"
                          onClick={() => setOpen(open === c.id ? null : c.id)}
                          aria-expanded={open === c.id}
                          className="inline-flex items-center gap-1 hover:text-primary"
                        >
                          <Icon
                            icon="solar:alt-arrow-down-linear"
                            className={`transition-transform ${open === c.id ? '' : '-rotate-90'}`}
                          />
                          {c.gpu}
                        </button>
                      ) : (
                        <span className="pl-5">{c.gpu}</span>
                      )}
                    </TableCell>
                    <TableCell className="px-3">{c.platform}</TableCell>
                    <TableCell className="px-3 text-right tabular">{c.tp}</TableCell>
                    <TableCell className="px-3 text-right tabular">{c.cards}</TableCell>
                    <TableCell className="px-3 text-right tabular">{c.servers}</TableCell>
                    <TableCell className="px-3 text-right tabular">{c.racks}</TableCell>
                    <TableCell className="px-3 text-right tabular">{kw(c.power)}</TableCell>
                    <TableCell className="px-3 text-right tabular">{c.ttft} мс</TableCell>
                    <TableCell className="px-3 text-right tabular">{c.tpot} мс</TableCell>
                    <TableCell className="px-3 text-right tabular">{num(c.rps, 1)}</TableCell>
                    <TableCell className="px-3 text-right tabular">{num(c.capex, 1)}</TableCell>
                    <TableCell className="px-3 text-right tabular font-bold">
                      {num(c.tco, 1)}
                    </TableCell>
                    <TableCell className="px-3">
                      <SpeedBadge status={c.speed} />
                    </TableCell>
                    <TableCell className="px-3">
                      <Button variant="outline" size="sm">
                        <Icon icon="solar:test-tube-linear" />
                        На тест
                      </Button>
                    </TableCell>
                  </TableRow>
                  {c.details && open === c.id && (
                    <TableRow className="hover:bg-transparent bg-card/60">
                      <TableCell colSpan={15} className="px-4 py-3 whitespace-normal">
                        <dl className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-x-6 gap-y-2">
                          {c.details.map(([k, v]) => (
                            <div key={k}>
                              <dt className="text-xs text-muted-foreground">{k}</dt>
                              <dd className="font-medium tabular">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>

      <details className="group bg-destructive/10 border border-destructive/20 rounded-xl p-4">
        <summary className="font-bold text-destructive-text flex items-center gap-2 cursor-pointer list-none">
          <Icon
            icon="solar:alt-arrow-right-linear"
            className="transition-transform group-open:rotate-90"
          />
          Отсеяно: {rejected.length}
        </summary>
        <ul className="space-y-1 mt-3 ml-6">
          {rejected.map((r) => (
            <li key={r.id} className="text-sm">
              <span className="font-semibold">{r.name}</span> — {r.reason}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
