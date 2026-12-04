// Базовые UI-компоненты раздела «Стенды»
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';

export function StandStatusDot({ status, acceptingJobs, showLabel = true }) {
  let dot = 'bg-rose-500';
  let text = 'text-rose-600';
  let label = 'Офлайн';

  if (status === 'connecting') {
    dot = 'bg-sky-500 animate-pulse';
    text = 'text-sky-600';
    label = 'Ожидает агента';
  } else if (status === 'active' && acceptingJobs) {
    dot = 'bg-emerald-500';
    text = 'text-emerald-600';
    label = 'Активен';
  } else if (status === 'active' && !acceptingJobs) {
    dot = 'bg-amber-500';
    text = 'text-amber-600';
    label = 'На паузе';
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${text}`}>
      <span className={`size-2 rounded-full shrink-0 ${dot}`} />
      {showLabel && <span>{label}</span>}
    </span>
  );
}

// Статус таблеткой для шапки карточки стенда (крупнее и заметнее точки)
export function StandStatusPill({ status, acceptingJobs }) {
  let cls = 'bg-rose-50 text-rose-700';
  let dot = 'bg-rose-500';
  let label = 'Офлайн';
  if (status === 'connecting') {
    cls = 'bg-sky-50 text-sky-700';
    dot = 'bg-sky-500 animate-pulse';
    label = 'Ожидает агента';
  } else if (status === 'active' && acceptingJobs) {
    cls = 'bg-emerald-50 text-emerald-700';
    dot = 'bg-emerald-500';
    label = 'Принимает заявки';
  } else if (status === 'active') {
    cls = 'bg-amber-50 text-amber-700';
    dot = 'bg-amber-500';
    label = 'На паузе';
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-medium ${cls}`}
    >
      <span className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

export function ImageKindTag({ kind }) {
  const label = kind === 'sim' ? 'CPU симулятор' : kind === 'agent' ? 'Агент' : 'GPU движок';
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-slate-600 text-[11px] font-medium shrink-0">
      {label}
    </span>
  );
}

export function CopyButton({ text, label = 'Копировать', className = '' }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={`h-7 px-2.5 text-xs rounded-lg gap-1.5 bg-white shrink-0 ${className}`}
      onClick={() => {
        navigator.clipboard?.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      <Icon
        icon={copied ? 'solar:check-circle-linear' : 'solar:copy-linear'}
        className={`text-sm ${copied ? 'text-emerald-600' : ''}`}
      />
      {label ? (copied ? 'Скопировано' : label) : null}
    </Button>
  );
}

export function FormattedLogBody({ text = '' }) {
  const tokenRegex =
    /(GET\s+\/\S+|POST\s+\/\S+|https?:\/\/\S+|--[a-zA-Z0-9-]+|200\s*OK|204\s*No\s*Content|Login\s*Succeeded|SIGTERM|Ready|:\d+(?:\/\S*)?)/g;
  const parts = text.split(tokenRegex);
  return (
    <>
      {parts.map((part, i) =>
        tokenRegex.test(part) ? (
          <code
            key={i}
            className="pleasant-code whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[11.5px] font-medium text-slate-800"
          >
            {part}
          </code>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}
