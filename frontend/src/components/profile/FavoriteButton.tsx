import { Icon } from '@iconify/react';
import { useOutletContext } from 'react-router';
import type { LayoutContext } from '@/components/ui/Layout';
import { Button } from '@/components/ui/button';
import type { FavoriteKind } from '@/lib/profilePreferences';

export default function FavoriteButton({
  kind,
  id,
  label,
}: {
  kind: FavoriteKind;
  id: number;
  label: string;
}) {
  const { profilePreferences } = useOutletContext<LayoutContext>();
  const marked = profilePreferences.favorites[kind].includes(id);
  const title = (marked ? 'Убрать из избранного: ' : 'В избранное: ') + label;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={title}
      aria-pressed={marked}
      title={title}
      className={
        marked ? 'shrink-0 text-amber-700 hover:text-amber-800' : 'shrink-0 text-muted-foreground'
      }
      onClick={() => profilePreferences.toggleFavorite(kind, id)}
    >
      <Icon icon={marked ? 'solar:star-bold' : 'solar:star-linear'} aria-hidden="true" />
    </Button>
  );
}
