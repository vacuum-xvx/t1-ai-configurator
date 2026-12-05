import { Button } from '@/components/ui/button';

export default function HistoryPagination({
  label,
  page,
  totalPages,
  goToPage,
}: {
  label: string;
  page: number;
  totalPages: number;
  goToPage: (page: number) => void;
}) {
  if (page === 0 && totalPages <= 1) return null;

  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm text-muted-foreground">
        {page < totalPages ? (
          <>
            Страница {page + 1} из {totalPages}
          </>
        ) : (
          'Страница не найдена'
        )}
      </span>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={page === 0}
          onClick={() => goToPage(page >= totalPages ? 0 : page - 1)}
        >
          Назад
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={page + 1 >= totalPages}
          onClick={() => goToPage(page + 1)}
        >
          Вперёд
        </Button>
      </div>
    </nav>
  );
}
