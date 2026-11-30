import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Колокольчик: прислать уведомление, когда тест закончится
export function Bell({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={on ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label="Уведомить о готовности"
          aria-pressed={on}
          onClick={onClick}
        >
          <Icon icon={on ? 'solar:bell-bing-bold' : 'solar:bell-linear'} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {on ? 'Уведомим, когда тест закончится' : 'Уведомить о готовности'}
      </TooltipContent>
    </Tooltip>
  );
}
