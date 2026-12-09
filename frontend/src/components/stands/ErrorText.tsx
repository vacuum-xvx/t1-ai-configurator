import { useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { displayText } from '@/lib/utils';
import { summarizeError } from '@/lib/errorSummary';

/**
 * Ошибка стенда одной строкой: понятная суть + «Подробнее».
 * Полный текст (логи Docker, SSH, vLLM) – во всплывающем окне с кнопкой «Копировать».
 */
export default function ErrorText({
  error,
  className = '',
}: {
  error: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { short, hasDetails } = summarizeError(
    displayText(error) ?? 'Подробности ошибки недоступны'
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(error);
      toast.success('Текст ошибки скопирован');
    } catch {
      toast.error('Не удалось скопировать');
    }
  }

  return (
    <span
      className={`flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs ${className}`}
    >
      <span className="font-medium text-destructive-text">{short}</span>
      {hasDetails && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="shrink-0 font-medium text-link underline-offset-2 hover:underline"
            >
              Подробнее
            </button>
          </PopoverTrigger>
          <PopoverContent>
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="font-semibold text-foreground">{short}</span>
              <button
                type="button"
                onClick={copy}
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Icon icon="solar:copy-linear" className="size-3.5" aria-hidden="true" />
                Копировать
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-lg bg-muted/60 p-3 font-mono text-xs whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
              {error}
            </pre>
          </PopoverContent>
        </Popover>
      )}
    </span>
  );
}
