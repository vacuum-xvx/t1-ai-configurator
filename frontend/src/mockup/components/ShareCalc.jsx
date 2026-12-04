// «Поделиться»: ссылка на расчёт только для просмотра, открывается без входа (#/shared/<id>).
// Доступ можно закрыть — старая ссылка перестанет работать.
import { useState } from 'react';
import { Popover } from 'radix-ui';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { useMockup } from '../store/MockupContext';

const linkOf = (id) => `${location.origin}${location.pathname}#/shared/${id}`;

export function ShareCalc({ calc, className = '' }) {
  const { updateCalc, logAction } = useMockup();
  const [open, setOpen] = useState(false);
  if (!calc) return null;
  const link = calc.shareId ? linkOf(calc.shareId) : '';

  function create() {
    const shareId = Math.random().toString(36).slice(2, 10);
    updateCalc(calc.id, { shareId });
    logAction('Расчёты', 'Открыл ссылку на расчёт', calc.params.model, 'только просмотр');
  }

  function revoke() {
    updateCalc(calc.id, { shareId: null });
    logAction('Расчёты', 'Закрыл ссылку на расчёт', calc.params.model, '');
    setOpen(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Ссылка скопирована');
    } catch {
      toast.error('Не удалось скопировать — выделите ссылку вручную');
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="outline" size="sm" className={`rounded-lg ${className}`}>
          <Icon icon={calc.shareId ? 'solar:link-bold' : 'solar:link-linear'} />
          Поделиться
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="z-50 w-[340px] rounded-xl border border-slate-200 bg-white p-4 shadow-lg flex flex-col gap-3 text-sm"
        >
          <div className="font-semibold text-slate-900">Ссылка на расчёт</div>
          {calc.shareId ? (
            <>
              <div className="flex gap-1.5">
                <input
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs"
                />
                <Button size="sm" className="h-9 rounded-lg" onClick={copy}>
                  Копировать
                </Button>
              </div>
              <p className="text-[13px] text-slate-500">Открывается без входа, только просмотр.</p>
              <div className="flex justify-between">
                {/* В макете данные живут в памяти вкладки, поэтому открываем здесь же */}
                <a
                  href={`#/shared/${calc.shareId}`}
                  className="text-[13px] font-medium text-sky-700 hover:underline"
                >
                  Посмотреть как получатель
                </a>
                <button
                  type="button"
                  onClick={revoke}
                  className="text-[13px] font-medium text-rose-600 hover:underline"
                >
                  Закрыть доступ
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[13px] text-slate-500">
                Коллега или заказчик увидит модель, нагрузку, лучший вариант и TCO — без входа и без
                права менять.
              </p>
              <Button size="sm" className="rounded-lg self-start" onClick={create}>
                Создать ссылку
              </Button>
            </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
