import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import TestDetailsDialog from './TestDetailsDialog';

const testChip =
  'inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-link hover:bg-muted';

const TEST_LINKS_PAGE = 6;

export default function ConfigurationTestLinks({ ids }: { ids: number[] }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(ids.length / TEST_LINKS_PAGE));
  const current = Math.min(page, pages - 1);
  const shown = ids.slice(current * TEST_LINKS_PAGE, (current + 1) * TEST_LINKS_PAGE);
  const open = (id: number) => {
    setListOpen(false);
    setOpenId(id);
  };

  return (
    <>
      {ids.length === 1 ? (
        <button
          type="button"
          onClick={() => open(ids[0])}
          aria-label={'Тест № ' + ids[0]}
          className={testChip}
        >
          <FlaskConical aria-hidden="true" className="size-3.5" />№{ids[0]}
        </button>
      ) : (
        <Popover open={listOpen} onOpenChange={setListOpen}>
          <PopoverTrigger
            type="button"
            aria-label={'Тесты: ' + ids.length}
            title={ids.length <= 12 ? ids.map((id) => '№' + id).join(', ') : undefined}
            className={testChip}
          >
            <FlaskConical aria-hidden="true" className="size-3.5" />
            {ids.length}
          </PopoverTrigger>
          <PopoverContent className="w-52 p-2">
            <ul className="flex flex-col gap-1 text-sm">
              {shown.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => open(id)}
                    className="block w-full rounded-md px-2 py-1 text-left font-medium text-link hover:bg-muted"
                  >
                    Тест № {id}
                  </button>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <div className="mt-1 flex items-center justify-between border-t border-border pt-1.5 text-xs text-muted-foreground">
                <button
                  type="button"
                  aria-label="Предыдущие тесты"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                  className="rounded-md px-2 py-0.5 hover:bg-muted disabled:opacity-30"
                >
                  ‹
                </button>
                <span className="tabular-nums">
                  {current * TEST_LINKS_PAGE + 1}–{current * TEST_LINKS_PAGE + shown.length} из{' '}
                  {ids.length}
                </span>
                <button
                  type="button"
                  aria-label="Следующие тесты"
                  disabled={current >= pages - 1}
                  onClick={() => setPage(current + 1)}
                  className="rounded-md px-2 py-0.5 hover:bg-muted disabled:opacity-30"
                >
                  ›
                </button>
              </div>
            )}
          </PopoverContent>
        </Popover>
      )}
      {openId != null && <TestDetailsDialog id={String(openId)} onClose={() => setOpenId(null)} />}
    </>
  );
}
