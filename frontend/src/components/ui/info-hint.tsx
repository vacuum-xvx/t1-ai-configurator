import type { ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface InfoHintProps {
  children: ReactNode;
  label?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

/** Значок «?», который раскрывает пояснение по наведению или фокусу с клавиатуры. */
export function InfoHint({ children, label = 'Подсказка', side = 'top' }: InfoHintProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full align-middle text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={(event) => event.preventDefault()}
        >
          <Icon icon="solar:question-circle-linear" className="size-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={4} className="block text-left leading-relaxed">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export default InfoHint;
