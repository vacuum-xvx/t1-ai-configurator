import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

/** Панель страниц (по мотивам мокапа): «Показано 1–20 из 135» и переключатель страниц. */
export default function PaginationBar({ page, pageSize, total, onPageChange }: PaginationBarProps) {
  if (total <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);

  const pages: (number | 'gap')[] = [];
  for (let i = 1; i <= totalPages; i += 1) {
    if (i === 1 || i === totalPages || Math.abs(i - current) <= 1) pages.push(i);
    else if (pages[pages.length - 1] !== 'gap') pages.push('gap');
  }

  return (
    <nav
      aria-label="Страницы"
      className="flex flex-wrap items-center justify-between gap-3 pt-3 text-sm text-muted-foreground"
    >
      <span className="tabular-nums">
        Показано{' '}
        <b className="text-foreground">
          {from}–{to}
        </b>{' '}
        из <b className="text-foreground">{total}</b>
      </span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          disabled={current <= 1}
          aria-label="Предыдущая страница"
          onClick={() => onPageChange(current - 1)}
        >
          <Icon icon="solar:alt-arrow-left-linear" aria-hidden="true" />
        </Button>
        {pages.map((item, index) =>
          item === 'gap' ? (
            <span key={`gap-${index}`} className="px-1.5">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              aria-current={item === current ? 'page' : undefined}
              onClick={() => onPageChange(item)}
              className={`h-8 min-w-8 rounded-md px-2.5 text-sm font-semibold tabular-nums transition-colors ${
                item === current
                  ? 'bg-primary text-primary-foreground'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              {item}
            </button>
          )
        )}
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          disabled={current >= totalPages}
          aria-label="Следующая страница"
          onClick={() => onPageChange(current + 1)}
        >
          <Icon icon="solar:alt-arrow-right-linear" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
