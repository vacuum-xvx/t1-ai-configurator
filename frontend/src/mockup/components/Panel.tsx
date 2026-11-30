// Блоки в стиле сайта: белая плашка с рамкой (как форма на CalculatePage) и подзаголовок раздела
import type { ReactNode } from 'react';

export function Panel({
  title,
  actions,
  className = '',
  children,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`p-5 border border-border rounded-xl bg-background min-w-0 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          {title && <h2 className="text-lg">{title}</h2>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="col-span-full text-sm font-bold text-muted-foreground border-b border-border pb-1">
      {children}
    </div>
  );
}

export function Metric({
  label,
  value,
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="bg-card rounded-xl p-4 min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold tabular-nums mt-1">{value}</div>
      {hint && <div className="text-sm text-muted-foreground mt-0.5">{hint}</div>}
    </div>
  );
}
