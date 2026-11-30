// Бейджи статусов макета на базе Badge сайта (src/components/ui/badge.tsx)
import { Badge } from '@/components/ui/badge';
import { Hint } from './Hint';
import { terms } from '../data/terms';

const speed = {
  test: { label: 'подтверждено тестом', className: 'bg-success text-success-foreground' },
  adjusted: { label: 'с поправкой', className: 'bg-yellow-200 text-yellow-900' },
  estimate: { label: 'оценка', className: 'bg-secondary text-muted-foreground' },
};

// Статус скорости варианта: зелёный / жёлтый / серый
export type SpeedStatus = keyof typeof speed;

export function SpeedBadge({ status }: { status: SpeedStatus }) {
  const s = speed[status];
  return <Badge className={`border-0 ${s.className}`}>{s.label}</Badge>;
}

// Источник теста: симулятор — серый бейдж «на проверке» с подсказкой, почему его пока нет в подборе
export function SourceBadge({ source }: { source: string }) {
  if (source === 'sim') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Badge className="border-0 bg-secondary text-muted-foreground">симулятор</Badge>
        <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
          на проверке <Hint>{terms.sim}</Hint>
        </span>
      </span>
    );
  }
  return <Badge className="border-0 bg-brand/15 text-brand-deep">открытый источник</Badge>;
}

const source = {
  form: { label: 'форма', className: 'bg-primary/10 text-primary', href: '#/select' },
  catalog: { label: 'каталог', className: 'bg-teal-100 text-teal-900', href: '#/catalog' },
  settings: {
    label: 'настройки № 3',
    className: 'bg-violet-100 text-violet-900',
    href: '#/settings',
  },
  test: { label: 'тесты', className: 'bg-success/40 text-green-900', href: '#/tests' },
  auto: { label: 'подобрано', className: 'bg-secondary text-muted-foreground', href: undefined },
};

// Откуда взято число: короткая цветная метка, ведёт на экран-источник
export type SourceKind = keyof typeof source;

export function SourceTag({ kind }: { kind: SourceKind }) {
  const s = source[kind];
  const className = `rounded px-1.5 py-px text-[11px] font-medium ${s.className}`;
  return s.href ? (
    <a href={s.href} className={`${className} hover:underline underline-offset-2`}>
      {s.label}
    </a>
  ) : (
    <span className={className}>{s.label}</span>
  );
}

const request = {
  running: { label: 'выполняется', className: 'bg-primary/10 text-primary' },
  queued: { label: 'ждёт агента', className: 'bg-secondary text-muted-foreground' },
  done: { label: 'готово', className: 'bg-success text-success-foreground' },
  error: { label: 'ошибка', className: 'bg-destructive/15 text-destructive-text' },
  cancelled: { label: 'отменена', className: 'bg-secondary text-muted-foreground' },
};

// Статус заявки на тест
export type RequestStatus = keyof typeof request;

export function RequestBadge({ status, note }: { status: RequestStatus; note?: string }) {
  const s = request[status];
  return (
    <Badge className={`border-0 ${s.className}`}>
      {s.label}
      {note && `: ${note}`}
    </Badge>
  );
}
