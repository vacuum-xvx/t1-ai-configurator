import { Button } from '@/components/ui/button';

const pageSizes = [6, 10, 20];

export default function CatalogPagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  if (total === 0) return null;

  const pageCount = Math.ceil(total / pageSize);
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const pages = [...new Set([1, page - 1, page, page + 1, pageCount])].filter(
    (number) => number > 0 && number <= pageCount
  );

  return (
    <nav
      aria-label="Страницы каталога"
      className="flex flex-wrap items-center justify-between gap-3 pt-1 text-sm text-muted-foreground"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums">
          Показано{' '}
          <strong className="text-foreground">
            {first}–{last}
          </strong>{' '}
          из <strong className="text-foreground">{total}</strong>
        </span>
        <label className="flex items-center gap-2 text-xs">
          На странице:
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="h-7 rounded-lg border border-border bg-background px-2 font-medium text-foreground"
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>
      {pageCount > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={page === 1}
            aria-label="Предыдущая страница"
            onClick={() => onPageChange(page - 1)}
          >
            ‹
          </Button>
          {pages.map((number, index) => (
            <div key={number} className="flex items-center gap-1">
              {index > 0 && number - pages[index - 1] > 1 && (
                <span aria-hidden="true" className="px-1">
                  …
                </span>
              )}
              <Button
                type="button"
                variant={page === number ? 'default' : 'ghost'}
                className="min-w-8 tabular-nums"
                aria-label={`Страница ${number}`}
                aria-current={page === number ? 'page' : undefined}
                onClick={() => onPageChange(number)}
              >
                {number}
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={page === pageCount}
            aria-label="Следующая страница"
            onClick={() => onPageChange(page + 1)}
          >
            ›
          </Button>
        </div>
      )}
    </nav>
  );
}
