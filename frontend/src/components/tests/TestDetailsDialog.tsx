import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api } from '@/api';
import type { BenchmarkTest, GpuConfiguration } from '@/api-types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { displayText } from '@/lib/utils';
import TestSourceBadge from './TestSourceBadge';
import ShareLinkButton from '@/components/ui/ShareLinkButton';
import {
  executionModeLabel,
  formatTestDate,
  formatTestNumber as number,
  testSourceLabel,
} from './testFields';

const percentileRows = [
  ['TTFT', ['ttftP50Ms', 'ttftP90Ms', 'ttftP99Ms']],
  ['TPOT', ['tpotP50Ms', 'tpotP90Ms', 'tpotP99Ms']],
  ['ITL', ['itlP50Ms', 'itlP90Ms', 'itlP99Ms']],
  ['E2E', ['e2eP50Ms', 'e2eP90Ms', 'e2eP99Ms']],
] as const;

function SourceLink({ url }: { url?: string | null }) {
  // stand://jobs/26 – внутренняя метка бэкенда для теста, снятого нашим сервисом: не ссылка
  const job = url?.match(/^stand:\/\/jobs\/(\w+)$/)?.[1];
  if (job) {
    return <span>{/^\d+$/.test(job) ? `Заявка №${job} на стенде` : 'Заявка на стенде'}</span>;
  }
  let href;
  try {
    const parsed = new URL(url ?? '');
    if (['http:', 'https:'].includes(parsed.protocol)) href = parsed.href;
  } catch {
    href = null;
  }

  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="break-all text-link underline">
      {url}
    </a>
  ) : (
    <span className="break-all">{testSourceLabel(url) ?? '–'}</span>
  );
}

export function TestPassport({ test }: { test: BenchmarkTest }) {
  const execution = executionModeLabel(test.executionMode);
  const rows: [string, ReactNode][] = [
    ['Модель', test.modelName],
    ['GPU', test.gpuName],
    ['Платформа', test.platformName],
    ['Количество карт', number(test.gpuCount)],
    ['TP', number(test.tp)],
    ['Рантайм', test.runtime],
    ['Версия рантайма', test.runtimeVersion],
    ['Точность весов', test.weightsPrecision],
    ['Точность KV-кэша', test.kvPrecision],
    ['Запрос, токенов', number(test.inputTokens)],
    ['Ответ, токенов', number(test.outputTokens)],
    ['Параллельных запросов', number(test.concurrency)],
    ['Заданная частота запросов, запр/с', number(test.requestRate)],
    ['Количество запросов', number(test.numRequests)],
    ['Прогревочных запросов', number(test.numWarmups)],
    ['Генерация, токенов/с', number(test.outputThroughput)],
    ['RPS, запр/с', number(test.requestThroughput)],
    ...(test.successRate != null
      ? ([['Успешных запросов, %', number(test.successRate)]] as [string, ReactNode][])
      : []),
    ...(test.networkRttMs != null
      ? ([['Сетевой RTT, мс', number(test.networkRttMs)]] as [string, ReactNode][])
      : []),
    ['Пиковая VRAM, ГБ', number(test.peakVramGb)],
    ...(test.gpuUtilizationPct != null
      ? ([['Загрузка GPU, %', number(test.gpuUtilizationPct)]] as [string, ReactNode][])
      : []),
    ...(test.gpuPowerWatts != null
      ? ([['Энергопотребление GPU, Вт', number(test.gpuPowerWatts)]] as [string, ReactNode][])
      : []),
    ...(execution ? ([['Способ исполнения', execution]] as [string, ReactNode][]) : []),
    ...(test.cpuOffloadGb
      ? ([
          [
            'Выгрузка весов в ОЗУ',
            number(test.cpuOffloadGb * (test.tp ?? 1)) +
              ' ГБ' +
              ((test.tp ?? 1) > 1
                ? ` (по ${number(test.cpuOffloadGb)} с каждой из ${test.tp} карт)`
                : '') +
              ' – в расчёт не идёт',
          ],
        ] as [string, ReactNode][])
      : []),
    ['Тип источника', <TestSourceBadge source={test.sourceType} />],
    ['Источник', <SourceLink url={test.sourceUrl} />],
    ['Дата и время замера', formatTestDate(test.measuredAt, true)],
  ];
  const comment = displayText(test.comment)?.replace(
    /^\s*«оценка»\s*\(([^()\r\n]+)\)\s*$/i,
    'Оценка для $1'
  );
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Паспорт прогона</h3>
      <dl className="grid gap-x-5 gap-y-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words font-medium">
              {(typeof value === 'string' ? displayText(value) : value) ?? 'нет данных'}
            </dd>
          </div>
        ))}
      </dl>
      {comment && <p className="whitespace-pre-wrap break-words text-sm">{comment}</p>}
      {test.rawJson != null && (
        <details className="rounded-xl border border-border p-3">
          <summary className="cursor-pointer font-medium">Исходные данные (JSON)</summary>
          <pre className="mt-2 max-h-60 overflow-auto text-xs">
            {JSON.stringify(test.rawJson, null, 2)}
          </pre>
        </details>
      )}
    </section>
  );
}

export function TestLatencies({ test }: { test: BenchmarkTest }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Перцентили задержек, мс</h3>
      <div className="overflow-hidden rounded-xl border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              {['Метрика', 'p50', 'p90', 'p99'].map((label) => (
                <TableHead key={label} scope="col">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {percentileRows.map(([label, fields]) => (
              <TableRow key={label}>
                <th scope="row" className="px-2.5 text-left font-medium">
                  {label}
                </th>
                {fields.map((field) => (
                  <TableCell key={field}>{number(test[field])}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

export default function TestDetailsDialog({
  id,
  onClose,
  onEdit,
}: {
  id: string;
  onClose: () => void;
  onEdit?: (test: BenchmarkTest) => void;
}) {
  const [details, setDetails] = useState<{ test?: BenchmarkTest; error?: string } | null>(null);
  const [builds, setBuilds] = useState<{ items?: GpuConfiguration[]; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api.getTest(id).then(
      (test) => {
        if (active) setDetails({ test });
      },
      (error) => {
        if (active) setDetails({ error: error.message });
      }
    );
    api.getConfigurations().then(
      (items) => {
        if (active) {
          setBuilds({
            items: items.filter(
              (item) =>
                item.configurationType === 'BUILD' &&
                item.testIds?.some((testId) => String(testId) === id)
            ),
          });
        }
      },
      (error) => {
        if (active) setBuilds({ error: error.message });
      }
    );
    return () => {
      active = false;
    };
  }, [id, attempt]);

  const test = details?.test;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            Тест №{id}
            {test ? ' · ' + test.modelName : ''}
          </DialogTitle>
        </DialogHeader>
        {!details && (
          <p role="status" className="text-muted-foreground">
            Загрузка теста…
          </p>
        )}
        {details?.error && (
          <div className="space-y-3">
            <p role="alert" className="text-destructive">
              {details.error}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setDetails(null);
                setBuilds(null);
                setAttempt(attempt + 1);
              }}
            >
              Повторить
            </Button>
          </div>
        )}
        {test && (
          <div className="space-y-5">
            <TestPassport test={test} />
            <TestLatencies test={test} />
            <section className="space-y-2">
              <h3 className="font-semibold">Используется в сборках</h3>
              {!builds ? (
                <p role="status" className="text-sm text-muted-foreground">
                  Загружаем сборки…
                </p>
              ) : builds.error ? (
                <p role="alert" className="text-sm text-destructive">
                  Не удалось загрузить сборки. {builds.error}
                </p>
              ) : builds.items?.length ? (
                <ul className="space-y-1 text-sm">
                  {builds.items?.map((build) => (
                    <li key={build.id}>
                      <Link
                        to={'/catalog?tab=config&build=' + build.id}
                        className="text-link underline"
                      >
                        {build.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Тест не привязан к сборкам.</p>
              )}
            </section>
            <div className="flex flex-wrap gap-2">
              {onEdit && (
                <Button variant="outline" onClick={() => onEdit(test)}>
                  Редактировать
                </Button>
              )}
              <ShareLinkButton kind="tests" id={id} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
