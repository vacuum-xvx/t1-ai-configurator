import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { priceFeed, type ComponentKind, type PriceOffer } from '@/lib/priceFeed';
import { componentPresets, componentTitles as titles, shortTitle } from '@/lib/componentTitle';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

const rub = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

function params(kind: ComponentKind, { extra }: PriceOffer) {
  const list: (string | false | undefined)[] =
    kind === 'cpu'
      ? [
          extra.cores != null && extra.cores + ' ядер',
          extra.tdpW != null && extra.tdpW + ' Вт',
          extra.socket,
        ]
      : kind === 'ram'
        ? [extra.moduleGb != null && extra.moduleGb + ' ГБ', extra.standard]
        : kind === 'disk'
          ? [
              extra.capacityTb != null &&
                extra.capacityTb.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ТБ',
              extra.interface,
            ]
          : kind === 'nic'
            ? [extra.ports != null && extra.portSpeed && extra.ports + ' × ' + extra.portSpeed]
            : [];
  return list.filter((value): value is string => Boolean(value));
}

export type PickedComponent = { kind: ComponentKind; offer: PriceOffer; quantity: number };

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; offers: PriceOffer[] };

/**
 * Поиск детали в прайсах поставщиков (сервис цен). Выбранное подставляется в поля сборки,
 * а цена × количество идёт в цену сервера без GPU.
 */
export default function ComponentPriceDialog({
  kind,
  defaultQuery = '',
  defaultQuantity = 1,
  maxQuantity = 64,
  onPick,
  onClose,
}: {
  kind: ComponentKind;
  defaultQuery?: string;
  defaultQuantity?: number;
  maxQuantity?: number;
  onPick: (picked: PickedComponent) => void;
  onClose: () => void;
}) {
  const { title, placeholder } = titles[kind];
  // Сразу показываем первый типовой вариант, а не пустое окно
  const [query, setQuery] = useState(defaultQuery || componentPresets[kind][0]?.[1] || '');
  const [quantity, setQuantity] = useState(defaultQuantity);
  const [state, setState] = useState<State>({ status: 'idle' });
  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    // Ждём паузу в наборе, чтобы не дёргать сервис на каждую букву
    const timer = window.setTimeout(() => {
      setState({ status: 'loading' });
      priceFeed.offers(kind, trimmed, controller.signal).then(
        (offers) => !controller.signal.aborted && setState({ status: 'done', offers }),
        (cause: Error) =>
          !controller.signal.aborted && setState({ status: 'error', message: cause.message })
      );
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [kind, trimmed]);

  const showQuantity = kind !== 'platform';
  const results = trimmed.length < 2 ? null : state;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md" className="flex flex-col">
        <DialogHeader>
          <DialogTitle>{title} из прайса</DialogTitle>
          <DialogDescription>
            Цены без НДС из прайс-листов поставщиков. Параметры детали встанут в поля сборки.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-3">
          <div className="relative flex-1">
            <Icon
              icon="solar:magnifer-linear"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={placeholder}
              aria-label={'Поиск: ' + title.toLowerCase()}
              className="pl-9"
            />
          </div>
          {showQuantity && (
            <label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
              Количество
              <Input
                type="number"
                min={1}
                max={maxQuantity}
                value={quantity}
                onChange={(event) =>
                  setQuantity(Math.min(maxQuantity, Math.max(1, Number(event.target.value) || 1)))
                }
                className="w-20"
              />
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Быстрый выбор">
          {componentPresets[kind].map(([label, value]) => (
            <button
              key={value}
              type="button"
              aria-pressed={trimmed.toLowerCase() === value}
              onClick={() => setQuery(value)}
              className="h-8 rounded-full border px-3 text-sm transition-colors hover:border-primary/50 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-link"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-48 flex-1 overflow-y-auto rounded-xl border" aria-live="polite">
          {results == null ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Введите модель или параметр – хотя бы два символа.
            </p>
          ) : results.status === 'loading' || results.status === 'idle' ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Ищем в прайсах…</p>
          ) : results.status === 'error' ? (
            <p role="alert" className="p-6 text-center text-sm text-destructive-text">
              {results.message}
            </p>
          ) : results.offers.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Ничего не нашлось. Попробуйте короче: только модель, без бренда.
            </p>
          ) : (
            <ul className="divide-y">
              {results.offers.map((offer) => (
                <li key={offer.source + offer.sku}>
                  <button
                    type="button"
                    disabled={offer.price_rub == null}
                    onClick={() => onPick({ kind, offer, quantity: showQuantity ? quantity : 1 })}
                    className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {shortTitle(kind, offer.title)}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                        {params(kind, offer).map((value) => (
                          <span key={value} className="rounded-md bg-muted px-1.5 py-0.5">
                            {value}
                          </span>
                        ))}
                        {offer.availability && <span>{offer.availability}</span>}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                      {offer.price_rub == null ? (
                        <span className="font-normal text-muted-foreground">по запросу</span>
                      ) : (
                        <>
                          {rub.format(offer.price_rub)} ₽
                          {showQuantity && quantity > 1 && (
                            <span className="block text-xs font-normal text-muted-foreground">
                              × {quantity} = {rub.format(offer.price_rub * quantity)} ₽
                            </span>
                          )}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Отмена
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
