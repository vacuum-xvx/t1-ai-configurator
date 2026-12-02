// Укрупнённый центр уведомлений в шапке: без голубых колец фокуса и без скроллбара (с аккуратной пагинацией).
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';

const kindDot = {
  success: 'bg-emerald-500',
  warn: 'bg-rose-500',
  error: 'bg-rose-500',
  info: 'bg-sky-500',
};

export function NotificationCenter() {
  const { notifications, markAllRead, markRead } = useMockup();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 6;
  const boxRef = useRef(null);

  const unread = notifications.filter((n) => !n.read).length;
  const totalPages = Math.max(1, Math.ceil(notifications.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const shown = notifications.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-label="Уведомления"
        onClick={() => {
          setOpen((v) => !v);
          setPage(1);
        }}
        className={`relative size-10 rounded-xl border bg-background grid place-items-center transition-colors outline-none ${
          open ? 'border-foreground' : 'border-border hover:border-foreground/50'
        }`}
      >
        <Icon icon="solar:bell-linear" className="text-[20px] text-foreground" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 inline-grid place-items-center min-w-[20px] h-[20px] px-1 rounded-full bg-foreground text-background text-[11px] font-bold tabular">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="mockup-fade-up absolute right-0 top-12 z-50 w-[400px] max-w-[92vw] rounded-2xl border border-border bg-popover shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-border bg-slate-50/60">
            <span className="font-bold text-sm text-foreground">
              Уведомления
              {unread > 0 && (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground tabular">
                  ({unread} новых)
                </span>
              )}
            </span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Прочитать все
              </button>
            )}
          </div>

          <ul className="divide-y divide-slate-100">
            {shown.length === 0 && (
              <li className="px-5 py-8 text-center text-sm text-muted-foreground">
                Нет уведомлений
              </li>
            )}
            {shown.map((n) => (
              <li
                key={n.id}
                onClick={() => {
                  markRead(n.id);
                  if (n.href) {
                    go(n.href);
                    setOpen(false);
                  }
                }}
                className={`px-4 py-3.5 flex items-center justify-between gap-3 text-sm transition-colors ${
                  n.href ? 'cursor-pointer hover:bg-slate-50' : ''
                } ${n.read ? 'text-muted-foreground' : 'font-semibold text-foreground'}`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`size-2 rounded-full shrink-0 ${
                      n.read ? 'bg-slate-300' : kindDot[n.kind] || kindDot.info
                    }`}
                  />
                  <span className="truncate">{n.title}</span>
                </span>
                <span className="text-xs font-normal text-muted-foreground tabular shrink-0">
                  {n.time}
                </span>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <div className="px-4 py-2.5 border-t border-border bg-slate-50/50 flex items-center justify-between text-xs text-muted-foreground tabular">
              <span>
                {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, notifications.length)}{' '}
                из {notifications.length}
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="size-7 rounded-lg border border-border bg-background hover:border-foreground disabled:opacity-35 grid place-items-center text-foreground transition-colors"
                >
                  <Icon icon="solar:alt-arrow-left-linear" className="text-xs" />
                </button>
                <span className="px-1.5 font-semibold text-foreground">
                  {safePage}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="size-7 rounded-lg border border-border bg-background hover:border-foreground disabled:opacity-35 grid place-items-center text-foreground transition-colors"
                >
                  <Icon icon="solar:alt-arrow-right-linear" className="text-xs" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
