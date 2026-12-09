import { useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { getApiError } from '@/api';
import { Button } from '@/components/ui/button';
import type { LookupItem } from '@/lib/catalogLookup';

export interface CatalogLookupProps<T> {
  query: string;
  /** Есть ли уже совпадения в каталоге – меняет текст кнопки поиска. */
  hasCatalogMatches: boolean;
  sourceLabel: string;
  search: (query: string) => Promise<LookupItem<T>[]>;
  /** Сохраняет позицию в каталог и выбирает её. */
  /** Сохраняет позицию в каталог и выбирает её. false – не добавили сразу (например, открыли форму дополнить). */
  onAdd: (item: LookupItem<T>) => Promise<void | boolean>;
  addLabel?: string;
  /** Данных не хватает для расчёта – кнопка «Дополнить и добавить» вместо добавления как есть. */
  needsCompletion?: (item: LookupItem<T>) => boolean;
}

type LookupState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; items: LookupItem<T>[] };

/**
 * Поиск во внешнем источнике, когда нужной позиции нет в каталоге.
 * В каталог попадает только то, что пользователь выбрал, – база не растёт сама по себе.
 * Родитель задаёт key={query}, чтобы при новом запросе состояние сбрасывалось.
 */
export default function CatalogLookup<T>({
  query,
  hasCatalogMatches,
  sourceLabel,
  search,
  onAdd,
  addLabel = 'Добавить и выбрать',
  needsCompletion,
}: CatalogLookupProps<T>) {
  const [state, setState] = useState<LookupState<T>>({ status: 'idle' });
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const trimmed = query.trim();
  if (!trimmed) return null;

  async function runSearch() {
    setState({ status: 'loading' });
    try {
      setState({ status: 'done', items: await search(trimmed) });
    } catch {
      setState({
        status: 'error',
        message: `${sourceLabel} недоступен – нет выхода в интернет из браузера или сервис не отвечает.`,
      });
    }
  }

  async function add(item: LookupItem<T>) {
    if (addingKey) return;
    setAddingKey(item.key);
    try {
      const added = await onAdd(item);
      if (added === false) return;
      toast.success(`Добавлено в каталог: ${item.title}`, {
        description: item.missing.length ? `Нет данных: ${item.missing.join(', ')}` : undefined,
      });
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось добавить в каталог');
    } finally {
      setAddingKey(null);
    }
  }

  if (state.status === 'idle') {
    return (
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={runSearch}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted/50"
      >
        <Icon
          icon="solar:magnifier-linear"
          className="size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <span>
          {hasCatalogMatches ? 'Не то? ' : 'Нет в каталоге. '}Найти «<b>{trimmed}</b>» в{' '}
          {sourceLabel}
        </span>
      </button>
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="flex items-center justify-center gap-2 px-3 py-3 text-xs text-muted-foreground">
        <Icon icon="solar:refresh-linear" className="size-4 animate-spin" aria-hidden="true" />
        Ищем в {sourceLabel}…
      </div>
    );
  }

  if (state.status === 'error') {
    return <p className="px-3 py-3 text-center text-xs text-muted-foreground">{state.message}</p>;
  }

  if (state.items.length === 0) {
    return (
      <p className="px-3 py-3 text-center text-xs text-muted-foreground">
        В {sourceLabel} «{trimmed}» не найдено – проверьте название.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-0.5">
      <div className="px-3 pt-1.5 pb-0.5 text-[11px] text-muted-foreground">
        Найдено в {sourceLabel}
      </div>
      {state.items.map((item) => (
        <div
          key={item.key}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 hover:bg-muted/40"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-foreground">
              {item.title}
              {item.gated && (
                <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                  нужен HF-токен
                </span>
              )}
              {item.missing.length > 0 && !item.blocked && (
                <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                  неполные данные
                </span>
              )}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {item.blocked ?? item.summary}
            </span>
          </span>
          <Button
            type="button"
            size="xs"
            disabled={Boolean(item.blocked) || addingKey != null}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => add(item)}
          >
            {addingKey === item.key
              ? 'Добавляем…'
              : needsCompletion?.(item)
                ? 'Дополнить и добавить'
                : addLabel}
          </Button>
        </div>
      ))}
    </div>
  );
}
