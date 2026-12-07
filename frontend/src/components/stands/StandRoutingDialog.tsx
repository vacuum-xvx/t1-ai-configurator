import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, getApiError } from '@/api';
import type { StandJobRouting } from '@/api-types';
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
import { standStatusMeta } from './standUtils';

interface RoutingState {
  jobId: number;
  attempt: number;
  data?: StandJobRouting;
  error?: string;
}

export default function StandRoutingDialog({
  jobId,
  onClose,
}: {
  jobId: number | null;
  onClose: () => void;
}) {
  const [state, setState] = useState<RoutingState | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (jobId == null) return;
    const controller = new AbortController();

    api.getStandJobRouting(jobId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ jobId, attempt, data });
        }
      },
      (cause) => {
        if (!controller.signal.aborted) {
          const error = getApiError(cause);
          setState({
            jobId,
            attempt,
            error: error.message || 'Не удалось загрузить диагностику маршрутизации',
          });
        }
      }
    );

    return () => controller.abort();
  }, [jobId, attempt]);

  const current =
    jobId != null && state?.jobId === jobId && state.attempt === attempt ? state : null;
  const stands = current?.data?.stands ?? [];

  return (
    <Dialog open={jobId != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Маршрутизация заявки №{jobId}</DialogTitle>
          <DialogDescription>
            Оценка совместимости и текущей загрузки стендов для выполнения заявки.
          </DialogDescription>
        </DialogHeader>

        {!current && (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">
            Проверяем доступные стенды…
          </p>
        )}

        {current?.error && (
          <div className="space-y-3 py-2">
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive"
            >
              {current.error}
            </p>
            <Button variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>
              Повторить
            </Button>
          </div>
        )}

        {current?.data && (
          <div className="min-w-0 overflow-hidden rounded-xl border border-border">
            <Table aria-label="Диагностика маршрутизации по стендам">
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                    Стенд
                  </TableHead>
                  <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                    Статус
                  </TableHead>
                  <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                    Тип
                  </TableHead>
                  <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                    Нагрузка
                  </TableHead>
                  <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                    Вердикт
                  </TableHead>
                  <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                    Причина
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stands.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      Нет зарегистрированных стендов
                    </TableCell>
                  </TableRow>
                ) : (
                  stands.map((candidate) => {
                    const statusMeta = standStatusMeta({
                      status: candidate.status,
                      acceptingJobs: candidate.acceptingJobs,
                    });
                    return (
                      <TableRow key={candidate.standId}>
                        <TableCell className="px-3 py-2.5 font-medium whitespace-normal">
                          {candidate.standName}
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <Badge variant="outline" className={statusMeta.className}>
                            <span
                              aria-hidden="true"
                              className={`size-1.5 rounded-full ${statusMeta.dotClassName}`}
                            />
                            {statusMeta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <Badge
                            variant="outline"
                            className={
                              candidate.isSimulator
                                ? 'border-gray-200 bg-gray-100 text-gray-700'
                                : 'border-green-200 bg-green-50 text-green-900'
                            }
                          >
                            {candidate.isSimulator ? 'Симулятор' : 'Реальный GPU'}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 tabular-nums">
                          {candidate.runningJobsCount} / {candidate.maxConcurrentJobs}
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <Badge
                            variant="outline"
                            className={
                              candidate.eligible
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                            }
                          >
                            {candidate.eligible ? 'Подходит' : 'Отклонён'}
                          </Badge>
                        </TableCell>
                        <TableCell className="min-w-44 px-3 py-2.5 whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
                          {candidate.reason}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setAttempt((value) => value + 1)}
            disabled={!current}
          >
            <RefreshCw aria-hidden="true" />
            Обновить
          </Button>
          <Button type="button" onClick={onClose}>
            Закрыть
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
