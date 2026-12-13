import { Link } from 'react-router';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useService } from '@/lib/serviceHealth';
import { cn } from '@/lib/utils';

/** Колокольчик: что сейчас мешает работать. Уведомления только здесь, без почты и мессенджеров. */
export default function ServiceBell() {
  const service = useService();
  const problems = service?.problems ?? [];
  const errors = problems.filter(({ level }) => level === 'error').length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="relative"
          aria-label={problems.length ? `Уведомления: ${problems.length}` : 'Уведомлений нет'}
        >
          <Icon icon="solar:bell-linear" className="size-[18px]" aria-hidden />
          {problems.length > 0 && (
            <span
              className={cn(
                'absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white',
                errors ? 'bg-rose-500' : 'bg-amber-500'
              )}
            >
              {problems.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="font-semibold">Уведомления</span>
          <Link to="/service" className="text-sm text-link hover:underline">
            Сервис
          </Link>
        </div>
        {problems.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            Всё работает
          </p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {problems.map((problem) => (
              <li key={problem.key}>
                <Link to={problem.to} className="flex gap-3 px-4 py-3 hover:bg-muted/60">
                  <span
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      problem.level === 'error' ? 'bg-rose-500' : 'bg-amber-500'
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{problem.title}</span>
                    {problem.detail && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {problem.detail}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
