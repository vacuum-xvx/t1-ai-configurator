import type { ReactNode } from 'react';

export function Panel({
  title,
  sub,
  actions,
  className = '',
  children,
}: {
  title?: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`p-5 border border-slate-200/90 rounded-2xl bg-white min-w-0 ${className}`}>
      {(title || sub || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          {(title || sub) && (
            <div className="min-w-0">
              {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
              {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
            </div>
          )}
          {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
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
