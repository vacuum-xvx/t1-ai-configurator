// «Удешевить сервер»: заменить детали сервера заказчика на другие из прайса и сразу увидеть,
// сколько стоит вариант. Исходный сервер не меняется – сохраняется новая сборка «… · вариант».
import { useState } from 'react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { ServerPlatform } from '@/api-types';
import ComponentPriceDialog, {
  type PickedComponent,
} from '@/components/catalog/ComponentPriceDialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import InfoHint from '@/components/ui/info-hint';
import {
  buildPriceNote,
  componentDefaultQuantity,
  componentFields,
  componentLabels,
  parsePriceNote,
  shortTitle,
  withPriceNote,
  type PriceLine,
} from '@/lib/componentTitle';
import type { ComponentKind } from '@/lib/priceFeed';
import { cn } from '@/lib/utils';

type Part = Exclude<ComponentKind, 'platform'>;
const PARTS: Part[] = ['cpu', 'ram', 'disk', 'nic'];
// Характеристики в скобках – в подсказке, в строке только модель: «AMD EPYC 7552 × 2»
const brief = (title: string) => title.replace(/\s*\([^)]*\)/g, '').trim() || title;
const rub = (value: number) => Math.round(value).toLocaleString('ru-RU') + ' ₽';

/** Что стоит сейчас: из заметки о цене, иначе из полей сборки (без цены). */
function currentParts(server: ServerPlatform) {
  const lines = parsePriceNote(server.comment);
  const byKind = (kind: ComponentKind) => lines.find((line) => line.kind === kind);
  const fromFields: Record<Part, string | null> = {
    cpu: server.cpuModel
      ? server.cpuModel + (server.cpuCount ? ' × ' + server.cpuCount : '')
      : null,
    ram: server.ramGb ? server.ramGb + ' ГБ' : null,
    disk: server.storage ?? (server.storageTb ? server.storageTb + ' ТБ' : null),
    nic: server.network ?? null,
  };
  const parts = Object.fromEntries(
    PARTS.map((kind) => {
      const line = byKind(kind);
      return [
        kind,
        line ?? {
          kind,
          title: fromFields[kind] ?? '',
          quantity: kind === 'cpu' ? (server.cpuCount ?? 1) : 1,
          totalRub: null,
        },
      ];
    })
  ) as Record<Part, PriceLine>;
  // Сумма по заметке – чтобы заметить, если цену сборки потом перезаписали
  const noteSum =
    lines.length && lines.every(({ totalRub }) => totalRub != null)
      ? lines.reduce((sum, { totalRub }) => sum + (totalRub ?? 0), 0)
      : null;
  return { parts, platform: byKind('platform'), noteSum };
}

const differs = (sum: number | null, price: number) =>
  sum != null && Math.abs(sum - price) > Math.max(1, price * 0.02);

export default function ServerVariantDialog({
  server,
  onClose,
  onSaved,
}: {
  server: ServerPlatform;
  onClose: () => void;
  onSaved: (created: ServerPlatform) => void;
}) {
  const [{ parts, platform, noteSum }] = useState(() => currentParts(server));
  // Цена в каталоге разошлась с составом (раньше прайсы записывали в сборку цену одного шасси) –
  // сразу считаем от состава: так «было» равно сумме строк, которые видно в окне
  const [fromParts, setFromParts] = useState(() =>
    differs(noteSum, server.priceWithoutGpuRub ?? 0)
  );
  const [picked, setPicked] = useState<Partial<Record<Part, PickedComponent>>>({});
  const [picking, setPicking] = useState<Part | null>(null);
  const [name, setName] = useState(server.name + ' · вариант');
  const [priceEdit, setPriceEdit] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const savedPrice = server.priceWithoutGpuRub ?? 0;
  const mismatch = differs(noteSum, savedPrice);
  const oldPrice = fromParts && noteSum != null ? noteSum : savedPrice;
  const replaced = Object.entries(picked) as [Part, PickedComponent][];
  const unknownOld = replaced.some(([kind]) => parts[kind].totalRub == null);
  const newTotal = (p: PickedComponent) => (p.offer.price_rub ?? 0) * p.quantity;
  const computed =
    oldPrice +
    replaced.reduce((sum, [kind, p]) => sum - (parts[kind].totalRub ?? 0) + newTotal(p), 0);
  const price =
    priceEdit != null && priceEdit.trim() !== '' ? Number(priceEdit.replace(',', '.')) : computed;
  const diff = price - oldPrice;

  async function save() {
    if (!replaced.length || saving) return;
    setSaving(true);
    try {
      // id и поля карты из каталога – не часть сборки
      const base: Partial<ServerPlatform> = { ...server };
      delete base.id;
      delete base.gpuName;
      delete base.gpuPriceRub;
      const changes = Object.assign(
        {},
        ...replaced.map(([kind, p]) => componentFields(kind, p.offer, p.quantity))
      );
      const lines: PriceLine[] = [
        ...(platform ? [platform] : []),
        ...PARTS.flatMap((kind): PriceLine[] => {
          const p = picked[kind];
          if (p)
            return [
              {
                kind,
                title: shortTitle(kind, p.offer.title),
                quantity: p.quantity,
                totalRub: p.offer.price_rub == null ? null : newTotal(p),
              },
            ];
          return parts[kind].title ? [parts[kind]] : [];
        }),
      ];
      const created = (await api.createItem('platform', {
        ...base,
        ...changes,
        name: name.trim() || server.name + ' · вариант',
        priceWithoutGpuRub: Math.round(price * 100) / 100,
        sourceDate: new Date().toISOString().slice(0, 10),
        comment: withPriceNote(server.comment, buildPriceNote(lines)),
      })) as ServerPlatform;
      onSaved(created);
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось сохранить вариант');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={!picking} onOpenChange={(open) => !open && onClose()}>
        <DialogContent size="md" onOpenAutoFocus={(event) => event.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Удешевить сервер</DialogTitle>
            <DialogDescription>
              Замените детали на другие из прайса – дешёвые наверху. Сервер заказчика не меняется:
              вариант сохранится отдельной сборкой и сразу пересчитается.
            </DialogDescription>
          </DialogHeader>

          <ul className="divide-y rounded-xl border">
            <li className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem_9.5rem] items-center gap-3 px-4 py-3">
              <span className="text-sm text-muted-foreground">Платформа</span>
              <p className="min-w-0 truncate text-sm" title={platform?.title ?? server.name}>
                {brief(platform?.title ?? server.name)}
              </p>
              <span className="text-right text-sm text-muted-foreground tabular-nums">
                {platform?.totalRub != null ? rub(platform.totalRub) : ''}
              </span>
              <span className="flex items-center justify-end gap-1 text-sm text-muted-foreground">
                основа
                <InfoHint label="Почему платформу не меняем">
                  Корпус с материнской платой задаёт слоты под GPU, их тип, высоту и питание. Другой
                  корпус – это другая сборка: добавьте её в каталоге.
                </InfoHint>
              </span>
            </li>
            {PARTS.map((kind) => {
              const now = parts[kind];
              const next = picked[kind];
              return (
                <li
                  key={kind}
                  className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem_9.5rem] items-center gap-3 px-4 py-3"
                >
                  <span className="text-sm text-muted-foreground">{componentLabels[kind]}</span>
                  <div className="min-w-0 text-sm">
                    <p
                      className={cn('truncate', next && 'text-muted-foreground line-through')}
                      title={now.title}
                    >
                      {now.title ? brief(now.title) : 'не указано'}
                      {now.quantity > 1 && !/×/.test(now.title) && ' × ' + now.quantity}
                    </p>
                    {next && (
                      <p className="truncate font-medium" title={next.offer.title}>
                        {brief(shortTitle(kind, next.offer.title))}
                        {next.quantity > 1 && ' × ' + next.quantity}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <p className={cn('text-muted-foreground', next && 'line-through')}>
                      {now.totalRub != null ? rub(now.totalRub) : '–'}
                    </p>
                    {next && <p className="font-medium">{rub(newTotal(next))}</p>}
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    {next && (
                      <button
                        type="button"
                        className="text-sm text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          const rest = { ...picked };
                          delete rest[kind];
                          setPicked(rest);
                          setPriceEdit(null);
                        }}
                      >
                        Вернуть
                      </button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPicking(kind)}
                    >
                      Заменить
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="grid gap-3 rounded-xl bg-muted/60 p-4 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">
                Сервер без GPU: было{fromParts && ' (сумма строк выше)'}
              </p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{rub(oldPrice)}</p>
              {mismatch && (
                <p className="mt-1 text-xs text-muted-foreground">
                  В каталоге записано {rub(savedPrice)}
                  {fromParts && ' – это цена без части деталей'}.{' '}
                  <button
                    type="button"
                    className="text-link hover:underline"
                    onClick={() => {
                      setFromParts(!fromParts);
                      setPriceEdit(null);
                    }}
                  >
                    {fromParts ? 'Считать от неё' : 'Считать по составу'}
                  </button>
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="variant-price"
                className="flex items-center gap-1 text-sm text-muted-foreground"
              >
                станет
                <InfoHint label="Как считается">
                  Было минус цены заменённых деталей плюс цены новых. Если цены старой детали в
                  сборке нет, она не вычитается – поправьте итог вручную.
                </InfoHint>
              </label>
              <div className="mt-1 flex items-center gap-2">
                <Input
                  id="variant-price"
                  inputMode="decimal"
                  className="h-9 w-40 tabular-nums"
                  value={priceEdit ?? String(Math.round(computed))}
                  onChange={(event) => setPriceEdit(event.target.value)}
                />
                {replaced.length > 0 && Number.isFinite(diff) && diff !== 0 && (
                  <span
                    className={cn(
                      'text-sm font-medium tabular-nums',
                      diff < 0 ? 'text-emerald-700' : 'text-rose-600'
                    )}
                  >
                    {diff < 0 ? '−' : '+'}
                    {rub(Math.abs(diff))}
                  </span>
                )}
              </div>
            </div>
            {unknownOld && (
              <p className="text-sm text-amber-700 sm:col-span-2">
                У части заменённых деталей нет старой цены – она не вычтена из итога.
              </p>
            )}
          </div>

          <label className="grid gap-1.5 text-sm">
            Название варианта
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </label>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Отмена
            </Button>
            <Button
              type="button"
              disabled={!replaced.length || saving || !Number.isFinite(price) || price <= 0}
              onClick={() => void save()}
            >
              {saving ? 'Сохраняем…' : 'Сохранить и пересчитать'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {picking && (
        <ComponentPriceDialog
          kind={picking}
          defaultQuantity={
            picked[picking]?.quantity ??
            (parts[picking].totalRub != null || picking === 'cpu'
              ? parts[picking].quantity
              : null) ??
            componentDefaultQuantity[picking]
          }
          maxQuantity={picking === 'cpu' ? 2 : 64}
          onPick={(next) => {
            setPicked({ ...picked, [picking]: next });
            setPriceEdit(null);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}
