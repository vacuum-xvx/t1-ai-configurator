// «Диск и модели» в карточке стенда: сколько места свободно там, куда движок качает веса,
// и какие модели уже лежат на стенде. Удаление и обновление – задачи воркеру по SSH.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { Stand, StandCachedModel, StandTask } from '@/api-types';
import ModelLogo from '@/components/ModelLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InfoHint } from '@/components/ui/info-hint';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const gbFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const timeFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

/** Ждём, пока воркер выполнит задачу: он забирает задачи раз в пару секунд. */
async function waitForTask(task: StandTask): Promise<StandTask> {
  let current = task;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (current.status === 'DONE' || current.status === 'FAILED') return current;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    current = await api.getStandTask(task.id);
  }
  throw new Error('Сервис запуска тестов не ответил за 3 минуты – проверьте в «Сервисе», что он запущен');
}

export default function StandStorage({
  stand,
  busy,
  canDeleteModel = true,
  onChanged,
}: {
  stand: Stand;
  /** На стенде идёт тест – удалять нельзя (бэкенд тоже не даст). */
  busy: boolean;
  canDeleteModel?: boolean;
  onChanged?: (stand: Stand) => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<StandCachedModel | null>(null);
  const storage = stand.storage;
  const canDelete = Boolean(stand.ssh?.autoManage) && canDeleteModel;

  async function reload() {
    onChanged?.(await api.getStand(stand.id));
  }

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const task = await waitForTask(await api.inspectStandSsh(stand.id));
      if (task.status === 'FAILED') throw new Error(task.error ?? 'Не удалось проверить стенд');
      await reload();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось проверить стенд');
    } finally {
      setRefreshing(false);
    }
  }

  async function remove(model: StandCachedModel) {
    setDeleting(model.hfId);
    try {
      const task = await waitForTask(await api.deleteStandCachedModel(stand.id, model.hfId));
      if (task.status === 'FAILED') throw new Error(task.error ?? 'Не удалось удалить модель');
      const freed = Number(task.result?.freedGb ?? 0);
      toast.success(
        freed > 0
          ? `${model.hfId} удалена, освобождено ${gbFormat.format(freed)} ГБ`
          : `${model.hfId}: на стенде её уже не было`
      );
      await reload();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось удалить модель');
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          Диск и модели
          <InfoHint label="Про диск стенда">
            Свободное место там, куда движок качает веса{storage?.path ? ` (${storage.path})` : ''},
            и модели, уже скачанные на стенд. Перед тестом сервис сверяет размер весов с Hugging
            Face со свободным местом и не начинает загрузку, если не влезет.
          </InfoHint>
        </h3>
        <Button type="button" variant="ghost" size="xs" disabled={refreshing} onClick={refresh}>
          <Icon
            icon="solar:refresh-linear"
            className={refreshing ? 'animate-spin' : undefined}
            aria-hidden="true"
          />
          {refreshing ? 'Проверяем…' : 'Обновить'}
        </Button>
      </div>

      {!storage ? (
        <p className="text-xs text-muted-foreground">
          Сведений пока нет – нажмите «Обновить», сервис зайдёт на стенд по SSH.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-background">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2 text-sm">
            <span>
              Свободно{' '}
              <span className="font-semibold tabular-nums">
                {storage.freeGb != null ? `${gbFormat.format(storage.freeGb)} ГБ` : '–'}
              </span>
            </span>
            {storage.checkedAt && (
              <span className="text-xs text-muted-foreground">
                проверено {timeFormat.format(new Date(storage.checkedAt))}
              </span>
            )}
          </div>
          {storage.models.length ? (
            <ul className="divide-y divide-border">
              {storage.models.map((model) => (
                <li key={model.hfId} className="flex items-center gap-2 px-3.5 py-2 text-sm">
                  <ModelLogo name={model.hfId} size={16} />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={model.hfId}>
                    {model.hfId}
                  </span>
                  {!model.complete && (
                    <Badge
                      variant="outline"
                      className="font-normal text-amber-800"
                      title="Загрузка оборвалась: файлы занимают место, а запустить модель из них нельзя"
                    >
                      не докачана
                    </Badge>
                  )}
                  <span className="w-20 text-right text-xs text-muted-foreground tabular-nums">
                    {model.sizeGb != null ? `${gbFormat.format(model.sizeGb)} ГБ` : '–'}
                  </span>
                  {canDelete && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="hover:text-destructive"
                      aria-label={'Удалить со стенда ' + model.hfId}
                      title={busy ? 'Идёт тест – удалить можно после него' : 'Удалить со стенда'}
                      disabled={busy || deleting != null}
                      onClick={() => setToDelete(model)}
                    >
                      <Icon
                        icon={
                          deleting === model.hfId
                            ? 'solar:refresh-linear'
                            : 'solar:trash-bin-trash-linear'
                        }
                        className={deleting === model.hfId ? 'animate-spin' : undefined}
                      />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3.5 py-2 text-xs text-muted-foreground">Скачанных моделей нет</p>
          )}
        </div>
      )}

      <AlertDialog open={toDelete != null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить {toDelete?.hfId} со стенда?</AlertDialogTitle>
            <AlertDialogDescription>
              Файлы весов будут удалены с диска стенда
              {toDelete?.sizeGb != null ? ` (${gbFormat.format(toDelete.sizeGb)} ГБ)` : ''}. Для
              следующего теста этой модели их придётся скачать заново. Если движок сервиса сейчас
              держит эту модель, он будет остановлен.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (toDelete) void remove(toDelete);
                setToDelete(null);
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
