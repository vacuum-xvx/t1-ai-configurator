// Подсказка по наведению — вместо поясняющего текста на странице (Tooltip сайта)
import { Icon } from '@iconify/react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function Hint({ children }: { children: import('react').ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="Подсказка"
          className="inline-flex align-middle text-muted-foreground hover:text-primary"
        >
          <Icon icon="solar:question-circle-linear" className="text-[15px]" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-[13px] leading-snug">{children}</TooltipContent>
    </Tooltip>
  );
}
