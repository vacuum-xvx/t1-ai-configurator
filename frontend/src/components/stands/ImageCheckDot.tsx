import type { StandImageCheck } from '@/api-types';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Доступность образа маленькой точкой: зелёная – скачается, красная – нет. Подпись по наведению. */
export default function ImageCheckDot({
  checking,
  result,
  size = 8,
}: {
  checking: boolean;
  result: StandImageCheck | null;
  size?: number;
}) {
  const label = checking
    ? 'Проверяем доступ к образу…'
    : result
      ? result.ok
        ? 'Образ доступен – стенд его скачает'
        : result.message
      : 'Не проверен';
  const color = checking
    ? 'animate-pulse bg-muted-foreground/40'
    : result?.ok
      ? 'bg-emerald-500'
      : result
        ? 'bg-destructive'
        : 'bg-muted-foreground/30';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          tabIndex={0}
          style={{ width: size, height: size }}
          className={`inline-block shrink-0 rounded-full ${color}`}
        />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{label}</TooltipContent>
    </Tooltip>
  );
}
