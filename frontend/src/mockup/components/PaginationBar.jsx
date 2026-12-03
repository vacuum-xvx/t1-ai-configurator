// Переиспользуемая панель пагинации в стиле Т1: счётчик строк, выбор размера страницы и переключение страниц.
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';

export function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizes = [5, 8, 15],
}) {
  if (total === 0) return null;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);

  const pages = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - safePage) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== '...') {
      pages.push('...');
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular">
          Показано{' '}
          <b className="text-foreground">
            {from}–{to}
          </b>{' '}
          из <b className="text-foreground">{total}</b>
        </span>
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-xs">
            <span>На странице:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              className="h-7 rounded-md border border-border bg-background px-2 font-medium text-foreground outline-none focus:border-primary"
            >
              {pageSizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            disabled={safePage <= 1}
            aria-label="Предыдущая страница"
            onClick={() => onPageChange(safePage - 1)}
          >
            <Icon icon="solar:alt-arrow-left-linear" />
          </Button>
          {pages.map((p, idx) =>
            p === '...' ? (
              <span key={`dots-${idx}`} className="px-1.5 text-muted-foreground">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`h-8 min-w-8 px-2.5 rounded-md text-sm font-semibold tabular transition-colors ${
                  p === safePage
                    ? 'bg-primary text-primary-foreground'
                    : 'hover:bg-card text-foreground'
                }`}
              >
                {p}
              </button>
            )
          )}
          <Button
            variant="outline"
            size="icon-sm"
            disabled={safePage >= totalPages}
            aria-label="Следующая страница"
            onClick={() => onPageChange(safePage + 1)}
          >
            <Icon icon="solar:alt-arrow-right-linear" />
          </Button>
        </div>
      )}
    </div>
  );
}
