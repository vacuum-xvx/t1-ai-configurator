// Экран 2 «Результат подбора» — вердикт, главное по лучшему варианту, кандидаты по возрастанию TCO.
// Своя таблица вместо ResultVariantCard сайта: там подписи «Первый / Следующий токен», а нужны TTFT / TPOT.
import { Fragment, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Metric } from '../components/Panel';
import { SourceTag, SpeedBadge } from '../components/Badges';
import { Hint } from '../components/Hint';
import { go } from '../useHashRoute';
import { cards, num, onCards, rub } from '../format';
import { terms } from '../data/terms';
import { candidates, date, model, rejected, request, settingsVersion } from '../data/result';

const head = 'text-brand font-bold py-3 px-2.5';
const right = `${head} text-right`;
const cell = 'px-2.5 text-right tabular';

export default function ResultScreen() {
  const [selected, setSelected] = useState(['h200', 'h100']);
  const [open, setOpen] = useState('h200');
  const [sent, setSent] = useState({});
  const [rerun, setRerun] = useState(false);
  const best = candidates[0];

  const toggle = (id) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xl font-bold">{model}</div>
          <div className="text-sm text-muted-foreground mt-1 tabular">{request}</div>
          <div className="text-xs text-muted-foreground mt-1">
            Настройки № {settingsVersion} · {date}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" onClick={() => setRerun(true)}>
            <Icon icon="solar:restart-linear" />
            Повторить расчёт
          </Button>
          <Button variant="outline" size="lg" onClick={() => go('select')}>
            <Icon icon="solar:copy-linear" />
            Скопировать в форму
          </Button>
          <Button variant="outline" size="lg">
            <Icon icon="solar:download-linear" />
            Экспорт CSV
          </Button>
        </div>
      </div>

      {rerun && (
        <div className="text-sm px-4 py-2 rounded-lg bg-card">
          Пересчитано на настройках № {settingsVersion} и том же каталоге — результат совпал
        </div>
      )}

      <div className="flex items-center gap-3 p-4 rounded-xl bg-success/20 text-green-900">
        <Icon icon="solar:check-circle-bold" className="text-2xl text-green-700 shrink-0" />
        <span className="text-lg">
          <b>Помещается.</b> Лучший вариант — {best.servers} сервера, {cards(best.cards)} H200
        </span>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Metric
          label="Серверов"
          value={best.servers}
          hint={`${cards(best.cards)} H200, ${onCards(best.tp)}`}
        />
        <Metric label="Держит" value={`${num(best.rps, 1)} RPS`} hint="нужно 10" />
        <Metric
          label="TTFT / TPOT, p99"
          value={`${best.ttft} / ${best.tpot} мс`}
          hint="нормы 500 / 50"
        />
        <Metric label="TCO за 5 лет" value={rub(best.tco)} hint={`CAPEX ${rub(best.capex)}`} />
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg">Варианты по возрастанию TCO</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => go('compare')}>
              Сравнить два лучших
            </Button>
            <Button onClick={() => go('compare')} disabled={selected.length !== 2}>
              <Icon icon="solar:chart-2-linear" />
              Сравнить выбранные ({selected.length})
            </Button>
          </div>
        </div>
        <div className="border border-border rounded-xl overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead className="w-8 px-2.5" />
                <TableHead className={head}>
                  Конфигурация <Hint>{terms.tp}</Hint>
                </TableHead>
                <TableHead className={right}>Карт</TableHead>
                <TableHead className={right}>Серверов</TableHead>
                <TableHead className={right}>Стоек · кВт</TableHead>
                <TableHead className={right}>
                  TTFT <Hint>{terms.ttft}</Hint>
                </TableHead>
                <TableHead className={right}>
                  TPOT <Hint>{terms.tpot}</Hint>
                </TableHead>
                <TableHead className={right}>RPS</TableHead>
                <TableHead className={right}>CAPEX</TableHead>
                <TableHead className={right}>TCO 5 лет</TableHead>
                <TableHead className={head}>
                  Скорость <Hint>{terms.speed}</Hint>
                </TableHead>
                <TableHead className="px-3" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {candidates.map((c) => (
                <Fragment key={c.id}>
                  <TableRow className={open === c.id ? 'bg-muted/50' : ''}>
                    <TableCell className="px-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Выбрать ${c.gpu} для сравнения`}
                        checked={selected.includes(c.id)}
                        onChange={() => toggle(c.id)}
                        className="size-4 accent-primary align-middle"
                      />
                    </TableCell>
                    <TableCell className="px-2.5">
                      <button
                        type="button"
                        onClick={() => setOpen(open === c.id ? null : c.id)}
                        aria-expanded={open === c.id}
                        disabled={!c.breakdown}
                        className="flex items-start gap-1 text-left enabled:hover:text-primary"
                      >
                        <Icon
                          icon="solar:alt-arrow-down-linear"
                          className={`mt-0.5 transition-transform ${open === c.id ? '' : '-rotate-90'} ${c.breakdown ? '' : 'invisible'}`}
                        />
                        <span>
                          <span className="block font-semibold">{c.gpu}</span>
                          <span className="block text-xs text-muted-foreground">
                            {c.platform} · {onCards(c.tp)}
                          </span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell className={cell}>{c.cards}</TableCell>
                    <TableCell className={cell}>{c.servers}</TableCell>
                    <TableCell className={cell}>
                      {c.racks} · {num(c.power, 1)}
                    </TableCell>
                    <TableCell className={cell}>{c.ttft}</TableCell>
                    <TableCell className={cell}>{c.tpot}</TableCell>
                    <TableCell className={cell}>{num(c.rps, 1)}</TableCell>
                    <TableCell className={cell}>{num(c.capex, 1)}</TableCell>
                    <TableCell className={`${cell} font-bold`}>{num(c.tco, 1)}</TableCell>
                    <TableCell className="px-2.5">
                      <Tooltip>
                        <TooltipTrigger className="cursor-help">
                          <SpeedBadge status={c.speed} />
                        </TooltipTrigger>
                        <TooltipContent>{c.speedNote}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell className="px-2.5">
                      {sent[c.id] ? (
                        <a
                          href="#/tests"
                          className="text-xs text-link whitespace-nowrap hover:underline"
                        >
                          заявка № {sent[c.id]}
                        </a>
                      ) : (
                        c.speed !== 'test' && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon-sm"
                                aria-label="Отправить на тест"
                                onClick={() =>
                                  setSent((x) => ({ ...x, [c.id]: 15 + Object.keys(x).length }))
                                }
                              >
                                <Icon icon="solar:test-tube-linear" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Отправить на тест</TooltipContent>
                          </Tooltip>
                        )
                      )}
                    </TableCell>
                  </TableRow>
                  {c.breakdown && open === c.id && (
                    <TableRow className="hover:bg-transparent bg-muted/50">
                      <TableCell colSpan={12} className="px-4 pt-1 pb-4 whitespace-normal">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                          {c.breakdown.map((x) => (
                            <div key={x.label} className="bg-background rounded-lg p-3">
                              <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
                                {x.label} <Hint>{x.formula}</Hint>
                              </div>
                              <div className="font-bold tabular">{x.value}</div>
                              <div className="text-xs text-muted-foreground">{x.sub}</div>
                              {x.src.length > 0 && (
                                <div className="flex gap-1 mt-1.5">
                                  {x.src.map((k) => (
                                    <SourceTag key={k} kind={k} />
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                          <div className="col-span-full bg-background rounded-lg p-3">
                            <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
                              TCO накопительно, млн руб.{' '}
                              <Hint>
                                CAPEX 95,7 + электричество 3,04 в год + гарантия 9,57 в год со 2-го
                                года
                              </Hint>
                            </div>
                            <div className="grid grid-cols-5 gap-2 mt-1 tabular">
                              {c.years.map((v, i) => (
                                <div key={i}>
                                  <span className="text-xs text-muted-foreground">
                                    {i + 1}-й год{' '}
                                  </span>
                                  <b>{num(v, 1)}</b>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">
          CAPEX и TCO — млн руб.; TTFT и TPOT — p99, мс
        </p>
      </section>

      <details className="group border border-border rounded-xl p-4">
        <summary className="font-bold flex items-center gap-2 cursor-pointer list-none">
          <Icon
            icon="solar:alt-arrow-right-linear"
            className="transition-transform group-open:rotate-90"
          />
          Отсеяно: {rejected.length}
        </summary>
        <ul className="space-y-2 mt-3 ml-6">
          {rejected.map((r) => (
            <li key={r.id} className="text-sm">
              <span className="font-semibold">{r.name}</span>
              <span className="text-muted-foreground"> — {r.reason}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
