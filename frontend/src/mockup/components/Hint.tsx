// Подсказка ТОЛЬКО по наведению курсора (focus при открытии модального окна не раскрывает тултип автоматически)
import { useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function Hint({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Tooltip open={open}>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label="Подсказка"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          className="inline-flex align-middle text-muted-foreground hover:text-foreground cursor-help"
        >
          <Icon icon="solar:question-circle-linear" className="text-[15px]" />
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-[13px] leading-snug pointer-events-none">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
