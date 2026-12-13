import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { getApiError } from '@/api';
import type { FavoriteKind } from '@/api-types';
import { toggleFavorite, useIsFavorite } from '@/lib/favorites';
import { cn } from '@/lib/utils';

/** Звёздочка «в избранное»: без рамки, чтобы не спорить с названием рядом. */
export default function FavoriteStar({
  kind,
  id,
  name,
  className,
}: {
  kind: FavoriteKind;
  id: number;
  name: string;
  className?: string;
}) {
  const on = useIsFavorite(kind, id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? 'Убрать из избранного: ' + name : 'В избранное: ' + name}
      title={on ? 'Убрать из избранного' : 'В избранное'}
      onClick={(event) => {
        event.stopPropagation();
        toggleFavorite(kind, id, name).catch((cause) =>
          toast.error(getApiError(cause).message || 'Не удалось изменить избранное')
        );
      }}
      className={cn(
        'inline-grid size-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-muted',
        on ? 'text-amber-500' : 'text-muted-foreground/60 hover:text-foreground',
        className
      )}
    >
      <Icon icon={on ? 'solar:star-bold' : 'solar:star-linear'} className="size-4" aria-hidden />
    </button>
  );
}
