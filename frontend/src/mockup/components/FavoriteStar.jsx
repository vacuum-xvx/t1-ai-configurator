// Звёздочка «В избранное» для сборок и тестов. Избранное видно в профиле пользователя.
import { Icon } from '@iconify/react';
import { useMockup } from '../store/MockupContext';

export function FavoriteStar({ kind, id, label = '' }) {
  const { favorites, toggleFavorite } = useMockup();
  const on = (favorites[kind] || []).includes(id);
  const text = on
    ? `Убрать из избранного${label ? `: ${label}` : ''}`
    : `В избранное${label ? `: ${label}` : ''}`;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={text}
      title={text}
      onClick={(e) => {
        e.stopPropagation();
        toggleFavorite(kind, id);
      }}
      className={`size-8 rounded-lg grid place-items-center transition-colors shrink-0 ${
        on
          ? 'text-amber-500 hover:bg-amber-50'
          : 'text-slate-300 hover:text-amber-500 hover:bg-slate-100'
      }`}
    >
      <Icon icon={on ? 'solar:star-bold' : 'solar:star-linear'} className="text-lg" />
    </button>
  );
}
