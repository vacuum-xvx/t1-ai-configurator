import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Подробности уведомления: две строки; «Подробнее» – только если текст правда обрезан
 * (по высоте, а не по числу знаков: в широком окне длинный текст влезает целиком).
 */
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
  const [clamped, setClamped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || open) return;
    const check = () => setClamped(element.scrollHeight > element.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, open]);

  return (
    <>
      <p
        ref={ref}
        className={cn(
          'break-words whitespace-pre-line text-muted-foreground',
          !open && 'line-clamp-2',
          className
        )}
      >
        {text}
      </p>
      {(clamped || open) && (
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
