// Бейджи статусов макета на базе Badge сайта (src/components/ui/badge.jsx)
import { Badge } from '@/components/ui/badge';

const speed = {
  test: { label: 'подтверждено тестом', className: 'bg-success text-success-foreground' },
  adjusted: { label: 'с поправкой', className: 'bg-yellow-200 text-yellow-900' },
  estimate: { label: 'оценка', className: 'bg-secondary text-muted-foreground' },
};

// Статус скорости варианта: зелёный / жёлтый / серый
export function SpeedBadge({ status }) {
  const s = speed[status];
  return <Badge className={`border-0 ${s.className}`}>{s.label}</Badge>;
}

// Источник теста: симулятор — серый, с подписью «не в расчёте»
export function SourceBadge({ source }) {
  if (source === 'sim') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Badge className="border-0 bg-secondary text-muted-foreground">симулятор</Badge>
        <span className="text-xs text-muted-foreground">не в расчёте</span>
      </span>
    );
  }
  return <Badge className="border-0 bg-brand/15 text-brand-deep">открытый источник</Badge>;
}

const request = {
  running: { label: 'выполняется', className: 'bg-primary/10 text-primary' },
  queued: { label: 'в очереди', className: 'bg-secondary text-muted-foreground' },
  done: { label: 'готово', className: 'bg-success text-success-foreground' },
  error: { label: 'ошибка', className: 'bg-destructive/15 text-destructive-text' },
};

// Статус заявки на тест
export function RequestBadge({ status, note }) {
  const s = request[status];
  return (
    <Badge className={`border-0 ${s.className}`}>
      {s.label}
      {note && `: ${note}`}
    </Badge>
  );
}
