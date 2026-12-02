// Бейджи статусов макета: без грязно-жёлтого цвета — только чистые emerald, rose, sky и slate оттенки.
import { Badge } from '@/components/ui/badge';
import { Hint } from './Hint';
import { terms } from '../data/terms';

const pillBase = 'rounded-md px-2 py-0.5 text-[11px] font-medium border shadow-none';

const speed = {
  test: {
    label: 'тест',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  },
  adjusted: {
    label: 'с поправкой',
    className: 'bg-sky-50 text-sky-700 border-sky-200/80',
  },
  estimate: {
    label: 'оценка',
    className: 'bg-slate-100 text-slate-600 border-slate-200/80',
  },
};

export type SpeedStatus = keyof typeof speed;

export function SpeedBadge({ status }: { status: SpeedStatus }) {
  const s = speed[status] || speed.estimate;
  return <Badge className={`${pillBase} ${s.className}`}>{s.label}</Badge>;
}

export function SourceBadge({ source }: { source: string }) {
  if (source === 'sim') {
    return (
      <span className="inline-flex items-center gap-1">
        <Badge className={`${pillBase} bg-slate-100 text-slate-700 border-slate-200/80`}>
          симулятор
        </Badge>
        <Hint>{terms.sim}</Hint>
      </span>
    );
  }
  return (
    <Badge className={`${pillBase} bg-sky-50 text-sky-700 border-sky-200/80`}>
      бенчмарк
    </Badge>
  );
}

const source = {
  form: { label: 'форма', className: 'bg-sky-50 text-sky-700 border-sky-200/70', href: '#/select' },
  catalog: {
    label: 'каталог',
    className: 'bg-slate-100 text-slate-700 border-slate-200/80',
    href: '#/catalog',
  },
  settings: {
    label: 'настройки',
    className: 'bg-slate-100 text-slate-700 border-slate-200/80',
    href: '#/settings',
  },
  test: {
    label: 'тесты',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    href: '#/tests',
  },
  auto: {
    label: 'авто',
    className: 'bg-slate-50 text-slate-500 border-slate-200/70',
  },
};

export type SourceKind = keyof typeof source;

export function SourceTag({ kind }: { kind: SourceKind }) {
  const s = source[kind] || source.auto;
  const className = `rounded px-1.5 py-px text-[11px] font-medium border ${s.className}`;
  return 'href' in s ? (
    <a href={s.href} className={`${className} hover:underline underline-offset-2`}>
      {s.label}
    </a>
  ) : (
    <span className={className}>{s.label}</span>
  );
}

const request = {
  running: {
    label: 'выполняется',
    className: 'bg-sky-50 text-sky-700 border-sky-200/90',
    dot: 'bg-sky-500 animate-pulse',
  },
  queued: {
    label: 'в очереди',
    className: 'bg-slate-100 text-slate-600 border-slate-200/80',
    dot: 'bg-slate-400',
  },
  done: {
    label: 'готово',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    dot: 'bg-emerald-500',
  },
  error: {
    label: 'ошибка',
    className: 'bg-rose-50 text-rose-700 border-rose-200/80',
    dot: 'bg-rose-500',
  },
  cancelled: {
    label: 'отменена',
    className: 'bg-slate-50 text-slate-500 border-slate-200/70',
    dot: 'bg-slate-300',
  },
};

export function RequestBadge({ status, note }: { status: keyof typeof request; note?: string }) {
  const s = request[status] || request.queued;
  return (
    <Badge className={`${pillBase} gap-1.5 ${s.className}`}>
      <span className={`size-1.5 rounded-full shrink-0 ${s.dot}`} />
      <span>
        {s.label}
        {note && `: ${note}`}
      </span>
    </Badge>
  );
}
