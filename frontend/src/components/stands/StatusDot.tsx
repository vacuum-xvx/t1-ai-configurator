import type { Stand } from '@/api-types';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { standStatusMeta } from './standUtils';

/** Статус стенда одной точкой: зелёная – на связи, красная – нет, жёлтая – пауза. Подпись – по наведению. */
export default function StatusDot({
  stand,
  size = 10,
}: {
  stand: Pick<Stand, 'status' | 'acceptingJobs' | 'cleanupRequired' | 'gpuBusyReason'>;
  size?: number;
}) {
  const meta = standStatusMeta(stand);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={meta.label}
          tabIndex={0}
          style={{ width: size, height: size }}
          className={`inline-block shrink-0 rounded-full ${meta.dotClassName}`}
        />
      </TooltipTrigger>
      <TooltipContent>{meta.label}</TooltipContent>
    </Tooltip>
  );
}
