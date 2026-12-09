import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, getApiError } from '@/api';
import type { BenchmarkTest } from '@/api-types';
import {
  formatTestDate,
  formatTestNumber as number,
  formatTestGpu,
  formatTestPrecisions,
  testSourceMeta,
} from '@/components/tests/testFields';
import { displayText } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface LoadedState {
  testId: number;
  test?: BenchmarkTest;
  error?: string;
}

const PERCENTILE_ROWS = [
  ['TTFT', ['ttftP50Ms', 'ttftP90Ms', 'ttftP99Ms']],
  ['TPOT', ['tpotP50Ms', 'tpotP90Ms', 'tpotP99Ms']],
  ['ITL', ['itlP50Ms', 'itlP90Ms', 'itlP99Ms']],
  ['E2E', ['e2eP50Ms', 'e2eP90Ms', 'e2eP99Ms']],
] as const;

function fmtMetric(value?: number | null, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return '–';
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(value);
}

export default function StandTestResultDialog({
  testId,
  onClose,
}: {
  testId: number | null;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<LoadedState | null>(null);

  useEffect(() => {
    if (testId == null) return;
    let active = true;
    api.getTest(String(testId)).then(
      (test) => {
        if (active) setLoaded({ testId, test });
      },
      (cause) => {
        if (active) {
          setLoaded({
            testId,
            error: getApiError(cause).message || 'Не удалось загрузить результат теста',
          });
        }
      }
    );
    return () => {
      active = false;
    };
  }, [testId]);

  const current = testId != null && loaded?.testId === testId ? loaded : null;
  const test = current?.test;
  const source = testSourceMeta(test?.sourceType);

  const visiblePercentiles = test
    ? PERCENTILE_ROWS.filter(([label, fields]) => {
        if (label === 'TTFT' || label === 'TPOT') return true;
        return fields.some((field) => test[field] != null);
      })
    : [];

  return (
    <Dialog open={testId != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto [--dialog-pad:2rem] sm:max-w-3xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle>Результат теста №{testId}</DialogTitle>
            {source && (
              <Badge variant="outline" className={source.color}>
                {source.label}
              </Badge>
            )}
          </div>
          <DialogDescription>
            {test
              ? `${displayText(test.modelName) ?? 'Модель не указана'} · ${formatTestDate(test.measuredAt, true)}`
              : 'Основные показатели скорости прогона.'}
          </DialogDescription>
        </DialogHeader>

        {!current && (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">
            Загрузка результата…
          </p>
        )}

        {current?.error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive"
          >
            {current.error}
          </p>
        )}

        {test && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-border bg-muted/25 p-3">
                <div className="text-xs text-muted-foreground">TTFT p50</div>
                <div className="mt-1 text-lg font-bold text-foreground tabular-nums">
                  {fmtMetric(test.ttftP50Ms)} <span className="text-xs font-normal">мс</span>
                </div>
                <div className="text-[11px] text-muted-foreground">первый токен</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/25 p-3">
                <div className="text-xs text-muted-foreground">TPOT p50</div>
                <div className="mt-1 text-lg font-bold text-foreground tabular-nums">
                  {fmtMetric(test.tpotP50Ms)} <span className="text-xs font-normal">мс</span>
                </div>
                <div className="text-[11px] text-muted-foreground">между токенами</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/25 p-3">
                <div className="text-xs text-muted-foreground">Скорость</div>
                <div className="mt-1 text-lg font-bold text-foreground tabular-nums">
                  {fmtMetric(test.outputThroughput)}{' '}
                  <span className="text-xs font-normal">ток/с</span>
                </div>
                <div className="text-[11px] text-muted-foreground">генерация</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/25 p-3">
                <div className="text-xs text-muted-foreground">Пропускная</div>
                <div className="mt-1 text-lg font-bold text-foreground tabular-nums">
                  {fmtMetric(test.requestThroughput, 2)}{' '}
                  <span className="text-xs font-normal">запр/с</span>
                </div>
                <div className="text-[11px] text-muted-foreground">RPS</div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl border border-border bg-muted/20 p-3.5 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Ускоритель</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {test.sourceType?.trim().toUpperCase() === 'SIMULATOR'
                    ? 'Симулятор'
                    : formatTestGpu(test.gpuName, test.gpuCount)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Нагрузка</dt>
                <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                  {number(test.inputTokens)} / {number(test.outputTokens)} ток. ·{' '}
                  {number(test.concurrency)} паралл.
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Запросов</dt>
                <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                  {number(test.numRequests)}
                  {test.successRate != null ? ` (${fmtMetric(test.successRate)}%)` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Точность</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {formatTestPrecisions(test.weightsPrecision, test.kvPrecision)}
                </dd>
              </div>
            </dl>

            <div className="overflow-hidden rounded-xl border border-border">
              <Table aria-label="Перцентили задержек">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="px-3 py-2 text-xs">
                      Задержка, мс
                    </TableHead>
                    <TableHead scope="col" className="px-3 py-2 text-right text-xs">
                      p50
                    </TableHead>
                    <TableHead scope="col" className="px-3 py-2 text-right text-xs">
                      p90
                    </TableHead>
                    <TableHead scope="col" className="px-3 py-2 text-right text-xs">
                      p99
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiblePercentiles.map(([label, fields]) => (
                    <TableRow key={label}>
                      <TableCell className="px-3 py-2 text-xs font-medium">{label}</TableCell>
                      {fields.map((field) => (
                        <TableCell
                          key={field}
                          className="px-3 py-2 text-right text-xs tabular-nums"
                        >
                          {fmtMetric(test[field])}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {test.rawJson != null && (
              <details className="rounded-xl border border-border px-3.5 py-2.5 text-xs">
                <summary className="cursor-pointer font-medium text-muted-foreground">
                  Технические детали
                </summary>
                <div className="mt-2.5 space-y-2">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                    {displayText(test.runtime) && (
                      <span>
                        Рантайм: <strong className="text-foreground">{test.runtime}</strong>
                        {displayText(test.runtimeVersion)
                          ? ` ${displayText(test.runtimeVersion)}`
                          : ''}
                      </span>
                    )}
                    {test.networkRttMs != null && (
                      <span>
                        Сетевой RTT:{' '}
                        <strong className="text-foreground">
                          {fmtMetric(test.networkRttMs)} мс
                        </strong>
                      </span>
                    )}
                  </div>
                  <pre className="max-h-48 overflow-auto rounded-lg bg-muted/40 p-2.5 font-mono text-[11px]">
                    {JSON.stringify(test.rawJson, null, 2)}
                  </pre>
                </div>
              </details>
            )}
          </div>
        )}

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          {testId != null ? (
            <Link
              to={`/tests/${encodeURIComponent(testId)}`}
              className="text-xs font-medium text-link hover:underline"
              onClick={onClose}
            >
              Открыть полный паспорт в «Тестах»
            </Link>
          ) : (
            <span />
          )}
          <Button type="button" onClick={onClose}>
            Закрыть
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
