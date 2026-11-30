// Экран 2 «Результат подбора» — вердикт, главное по лучшему варианту, кандидаты по возрастанию TCO.
// Своя таблица вместо ResultVariantCard сайта: там подписи «Первый / Следующий токен», а нужны TTFT / TPOT.
import { Fragment, useEffect, useRef, useState } from 'react';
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
import { RequestBadge, SourceTag, SpeedBadge, type RequestStatus } from '../components/Badges';
import { Hint } from '../components/Hint';
import { go } from '../useHashRoute';
import { cards, num, onCards, rub } from '../format';
import { terms } from '../data/terms';
import {
  candidates,
  date,
  model,
  rejected,
  request,
  settingsVersion,
  snapshot,
  stalePrices,
  type MockCandidate,
} from '../data/result';
import { requests } from '../data/tests';
import { allowNotify, notify } from '../notify';
import { Bell } from '../components/Bell';
import { Tuner } from '../components/Tuner';
import { calc, gpus, type TuningConfig } from '../data/tuner';

// Активная заявка на похожую сборку — тогда вторую не создаём
const activeRequest = (key?: string) =>
  requests.find((q) => q.target === key && ['queued', 'running'].includes(q.status));

const head = 'text-brand font-bold py-3 px-2.5';
const right = `${head} text-right`;
const cell = 'px-2.5 text-right tabular';

// Последняя колонка строки: похожая уже в тесте → ссылка; отправили → статус и колокольчик; иначе кнопка
type SentRequest = { no: number; status: RequestStatus; watch?: boolean };

function TestAction({
  c,
  q,
  onSend,
  onWatch,
}: {
  c: MockCandidate;
  q?: SentRequest;
  onSend: () => void;
  onWatch: () => void;
}) {
  const similar = activeRequest(c.testKey);
  if (similar) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <a href="#/tests" className="text-xs text-link whitespace-nowrap hover:underline">
            похожая в тесте
          </a>
        </TooltipTrigger>
        <TooltipContent className="max-w-64">
          Заявка № {similar.id}. {terms.similar}
        </TooltipContent>
      </Tooltip>
    );
  }
  if (q) {
    return (
      <span className="flex items-center gap-1 whitespace-nowrap">
        <a href="#/tests" className="text-xs text-link hover:underline">
          № {q.no}
        </a>
        <RequestBadge status={q.status} />
        {q.status !== 'done' && <Bell on={!!q.watch} onClick={onWatch} />}
      </span>
    );
  }
  if (c.speed === 'test') return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label="Отправить на тест" onClick={onSend}>
          <Icon icon="solar:test-tube-linear" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Отправить на тест</TooltipContent>
    </Tooltip>
  );
}

export default function ResultScreen() {
  const [selected, setSelected] = useState(['h200', 'h100']);
  const [open, setOpen] = useState<string | null>('h200');
  const [sent, setSent] = useState<Record<string, SentRequest>>({});
  const [rerun, setRerun] = useState(false);
  const [copied, setCopied] = useState(false);
  // Свои варианты из ручной настройки добавляются к кандидатам; исходные не меняются
  const [rows, setRows] = useState(candidates);
  const [tuning, setTuning] = useState<{
    title: string;
    tune: TuningConfig;
    baseTco?: number | null;
  } | null>(null); // { title, tune, baseTco }
  const [snoozed, setSnoozed] = useState(false);

  // Мок стенда: раз в 10 с заявка идёт дальше — «ждёт агента» → «выполняется» → «готово».
  // Текущее состояние читаем из ref: уведомление — вне setState (StrictMode вызывает его дважды)
  const sentRef = useRef(sent);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useEffect(() => {
    sentRef.current = sent;
  }, [sent]);
  useEffect(() => {
    const timer = setInterval(() => {
      const all = sentRef.current;
      const next = { ...all };
      for (const [id, q] of Object.entries(all)) {
        if (q.status === 'done') continue;
        next[id] = { ...q, status: q.status === 'queued' ? 'running' : 'done' };
        if (next[id].status === 'done' && q.watch) {
          notify(`Тест № ${q.no} готов`, rowsRef.current.find((c) => c.id === id)?.testKey ?? '');
        }
      }
      setSent(next);
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Сохранить настройку как новый вариант (оценка по формуле); test — сразу отправить на тест
  const saveTuned = (cfg: TuningConfig, res: ReturnType<typeof calc>, test: boolean) => {
    const id = `custom${rows.length}`;
    const cards = res.instances * cfg.tp;
    const row: MockCandidate = {
      id,
      gpu: `${cfg.gpu} · вручную`,
      platform: `${gpus[cfg.gpu].platform} · ${cfg.w}`,
      tp: cfg.tp,
      cards,
      servers: res.servers,
      racks: res.racks,
      power: res.power,
      ttft: Math.round(res.tpot * 9),
      tpot: Math.round(res.tpot),
      rps: res.holds,
      capex: res.capex,
      tco: res.tco,
      speed: 'estimate',
      speedNote: 'Ручная настройка — по формуле',
      testKey: `Llama 3.3 70B · ${cards} карт ${cfg.gpu} · ${cfg.w}`,
      tune: cfg,
    };
    setRows((x) => [...x, row]);
    if (test) send(id);
    setTuning(null);
  };

  const send = (id: string) =>
    setSent((x) => ({ ...x, [id]: { no: 15 + Object.keys(x).length, status: 'queued' } }));
  const watch = async (id: string) => {
    await allowNotify();
    setSent((x) => ({ ...x, [id]: { ...x[id], watch: !x[id].watch } }));
  };
  const best = candidates[0];
  const sorted = [...rows].sort((a, b) => Number(a.tco) - Number(b.tco));

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xl font-bold">{model}</div>
          <div className="text-sm text-muted-foreground mt-1 tabular">{request}</div>
          <div className="text-xs text-muted-foreground mt-1 tabular">
            Расчёт № {snapshot.id} · настройки № {settingsVersion} · каталог от {snapshot.catalog} ·{' '}
            {snapshot.app} · {date}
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
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="lg" onClick={() => setCopied(true)}>
                <Icon icon={copied ? 'solar:check-circle-linear' : 'solar:link-linear'} />
                {copied ? 'Скопировано' : 'Ссылка'}
              </Button>
            </TooltipTrigger>
            <TooltipContent className="max-w-64">{terms.link}</TooltipContent>
          </Tooltip>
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Metric label="Держит" value={`${num(best.rps, 1)} RPS`} hint="нужно 10" />
        <Metric
          label="TTFT / TPOT, p99"
          value={`${best.ttft} / ${best.tpot} мс`}
          hint="нормы 500 / 50"
        />
        <Metric
          label="TCO за 5 лет"
          value={rub(Number(best.tco))}
          hint={`CAPEX ${rub(Number(best.capex))}`}
        />
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg">Варианты по возрастанию TCO</h2>
          <div className="flex flex-wrap gap-2">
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
              {sorted.map((c) => (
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
                      {c.racks ?? '—'} · {num(c.power, 1)}
                    </TableCell>
                    <TableCell className={cell}>{c.ttft}</TableCell>
                    <TableCell className={cell}>{c.tpot}</TableCell>
                    <TableCell className={cell}>{num(c.rps, 1)}</TableCell>
                    <TableCell className={cell}>{num(Number(c.capex), 1)}</TableCell>
                    <TableCell className={`${cell} font-bold`}>{num(Number(c.tco), 1)}</TableCell>
                    <TableCell className="px-2.5">
                      <Tooltip>
                        <TooltipTrigger className="cursor-help">
                          <SpeedBadge status={c.speed} />
                        </TooltipTrigger>
                        <TooltipContent>{c.speedNote}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell className="px-2.5">
                      <span className="flex items-center gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Настроить вручную"
                              onClick={() =>
                                setTuning({ title: c.gpu, tune: c.tune, baseTco: c.tco })
                              }
                            >
                              <Icon icon="solar:tuning-2-linear" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-64">{terms.tune}</TooltipContent>
                        </Tooltip>
                        <TestAction
                          c={c}
                          q={sent[c.id]}
                          onSend={() => send(c.id)}
                          onWatch={() => watch(c.id)}
                        />
                      </span>
                    </TableCell>
                  </TableRow>
                  {c.breakdown && open === c.id && (
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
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
                              {c.years?.map((v, i) => (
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
        {stalePrices.map((p) =>
          snoozed ? (
            <p key={p.name} className="text-xs text-muted-foreground">
              Цена {p.name} подтверждена — следующая проверка 14.12.2026
            </p>
          ) : (
            <p
              key={p.name}
              className="text-sm text-yellow-800 inline-flex flex-wrap items-center gap-x-3 gap-y-1"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon icon="solar:danger-triangle-linear" />
                Цена {p.name} от {p.date} — старше 90 дней
              </span>
              <a href="#/catalog" className="text-link hover:underline">
                Обновить в каталоге
              </a>
              <button
                type="button"
                className="text-link hover:underline"
                onClick={() => setSnoozed(true)}
              >
                Цена актуальна — напомнить через 30 дней
              </button>
            </p>
          )
        )}
      </section>

      {tuning && (
        <Tuner
          title={tuning.title}
          initial={tuning.tune}
          baseTco={tuning.baseTco}
          onClose={() => setTuning(null)}
          onSave={(cfg, res) => saveTuned(cfg, res, false)}
          onTest={(cfg, res) => saveTuned(cfg, res, true)}
        />
      )}

      <details className="group border border-border rounded-xl p-4">
        <summary className="font-bold flex items-center gap-2 cursor-pointer list-none">
          <Icon
            icon="solar:alt-arrow-right-linear"
            className="transition-transform group-open:rotate-90"
          />
          Отсеяно: {rejected.length}
        </summary>
        <ul className="space-y-2 mt-3">
          {rejected.map((r) => (
            <li key={r.id} className="flex items-start gap-2 text-sm">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="-mt-1 shrink-0"
                    aria-label={`Настроить вручную: ${r.name}`}
                    onClick={() => setTuning({ title: r.name, tune: r.tune })}
                  >
                    <Icon icon="solar:tuning-2-linear" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="max-w-64">{terms.tune}</TooltipContent>
              </Tooltip>
              <span>
                <span className="font-semibold">{r.name}</span>
                <span className="text-muted-foreground"> — {r.reason}. </span>
                <span className="text-primary">Что поменять: {r.fix}</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
