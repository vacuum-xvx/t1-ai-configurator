import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Длиннее – прячем под «Подробнее» (две строки ~ 90 знаков). */
const LONG_DETAIL = 90;

/** Подробности уведомления: две строки, длинное – «Подробнее» раскрывает здесь же. */
export default function ProblemDetail({
  text,
  onExpand,
  className,
}: {
  text: string;
  onExpand?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p
        className={cn(
          'break-words whitespace-pre-line text-muted-foreground',
          !open && 'line-clamp-2',
          className
        )}
      >
        {text}
      </p>
      {text.length > LONG_DETAIL && (
        <button
          type="button"
          className="mt-0.5 text-xs text-link hover:underline"
          onClick={() => {
            if (!open) onExpand?.();
            setOpen(!open);
          }}
        >
          {open ? 'Свернуть' : 'Подробнее'}
        </button>
      )}
    </>
  );
}
