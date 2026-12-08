import { Badge } from '@/components/ui/badge';
import { testSources } from './testFields';

export default function TestSourceBadge({ source }: { source?: string | null }) {
  const type = testSources[source ?? ''];
  if (!type) return 'нет данных';

  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant="outline" className={type.color}>
        {type.label}
      </Badge>
      {(source === 'SIMULATOR' || source === 'UNVERIFIED_API') && (
        <span className="text-xs text-muted-foreground">не участвует в эталонном расчёте</span>
      )}
    </div>
  );
}
