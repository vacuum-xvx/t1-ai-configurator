import { Badge } from '@/components/ui/badge';
import { isMeasuredTestSource, testSourceMeta } from './testFields';

export default function TestSourceBadge({ source }: { source?: string | null }) {
  const type = testSourceMeta(source);
  if (!type) return 'нет данных';

  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant="outline" className={type.color}>
        {type.label}
      </Badge>
      {!isMeasuredTestSource(source) && (
        <span className="text-xs text-muted-foreground">не участвует в эталонном расчёте</span>
      )}
    </div>
  );
}
