import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useService, type Problem } from '@/lib/serviceHealth';
import { cn } from '@/lib/utils';

const READ_KEY = 'aic-read-notifications';
const PAGE = 5;
/** Длиннее – прячем под «Подробнее» (две строки в окне ~ 90 знаков). */
const LONG_DETAIL = 90;

// Уведомление – это текущая проблема, а не письмо: «прочитано» действует, пока проблема та же.
// Изменилась (другое число заявок, другая ошибка) – снова непрочитанное.
const signature = ({ key, title, detail }: Problem) => [key, title, detail ?? ''].join('|');

function loadRead(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** Колокольчик: что сейчас мешает работать. Уведомления только здесь, без почты и мессенджеров. */
export default function ServiceBell() {
  const service = useService();
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(loadRead);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const problems = service?.problems ?? [];
  const unread = problems.filter((problem) => !read.has(signature(problem)));
  const unreadErrors = unread.some(({ level }) => level === 'error');
  const pages = Math.max(1, Math.ceil(problems.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = problems.slice(current * PAGE, current * PAGE + PAGE);

  // Открыли уведомление – значит, прочитали
  function markRead(problem: Problem) {
    const next = new Set([...read].filter((item) => problems.some((p) => signature(p) === item)));
    next.add(signature(problem));
    localStorage.setItem(READ_KEY, JSON.stringify([...next]));
    setRead(next);
  }

  function markAllRead() {
    // Храним только подписи текущих проблем: решённые сами уходят из списка
    const next = new Set(problems.map(signature));
    localStorage.setItem(READ_KEY, JSON.stringify([...next]));
    setRead(next);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setPage(0);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="relative"
          aria-label={unread.length ? `Непрочитанных уведомлений: ${unread.length}` : 'Уведомления'}
        >
          <Icon icon="solar:bell-linear" className="size-[18px]" aria-hidden />
          {unread.length > 0 && (
            <span
              className={cn(
                'absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white',
                unreadErrors ? 'bg-rose-500' : 'bg-amber-500'
              )}
            >
              {unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[400px] p-0">
        <div className="flex items-center justify-between gap-4 border-b px-4 py-3">
          <span className="font-semibold">Уведомления</span>
          {unread.length > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="text-sm text-link hover:underline"
            >
              Прочитать все
            </button>
          )}
        </div>
        {problems.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            Всё работает
          </p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto">
            {shown.map((problem) => {
              const isRead = read.has(signature(problem));
              return (
                <li
                  key={problem.key}
                  className={cn('flex gap-3 px-4 py-3', isRead && 'opacity-60')}
                >
                  <span
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      isRead
                        ? 'bg-slate-300'
                        : problem.level === 'error'
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    {/* Заголовок ведёт в раздел, где это чинится */}
                    <Link
                      to={problem.to}
                      onClick={() => {
                        markRead(problem);
                        setOpen(false);
                      }}
                      className="block text-sm font-medium hover:underline"
                    >
                      {problem.title}
                    </Link>
                    {problem.detail && (
                      // Длинное – две строки и «Подробнее»: раскрывается здесь же, без перехода
                      <p
                        className={cn(
                          'text-xs break-words whitespace-pre-line text-muted-foreground',
                          expanded !== problem.key && 'line-clamp-2'
                        )}
                      >
                        {problem.detail}
                      </p>
                    )}
                    {problem.detail && problem.detail.length > LONG_DETAIL && (
                      <button
                        type="button"
                        className="mt-0.5 text-xs text-link hover:underline"
                        onClick={() => {
                          markRead(problem);
                          setExpanded(expanded === problem.key ? null : problem.key);
                        }}
                      >
                        {expanded === problem.key ? 'Свернуть' : 'Подробнее'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {current * PAGE + 1}–{Math.min(problems.length, current * PAGE + PAGE)} из{' '}
              {problems.length}
            </span>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Предыдущие"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <Icon icon="solar:alt-arrow-left-linear" aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Следующие"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                <Icon icon="solar:alt-arrow-right-linear" aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
