// Боковая панель «Подробнее о стенде»: технический паспорт, который не нужен в карточке каждый день —
// идентификаторы, токен, API, Registry, порты, полные ссылки на образы. Открывается справа поверх списка.
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { EngineLogo } from '../../components/VendorLogo';
import { Hint } from '../../components/Hint';
import { CopyButton, StandStatusPill } from './shared';
import { standEnginesOf } from './utils';
import { useMockup } from '../../store/MockupContext';

function Row({ label, hint, value, mono = true, copy = false }) {
  return (
    <div className="grid grid-cols-[132px_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
      <span className="text-[13px] text-slate-500 inline-flex items-center gap-1">
        {label}
        {hint && <Hint>{hint}</Hint>}
      </span>
      <span
        className={`text-[13px] text-slate-900 break-all ${mono ? 'font-mono' : 'font-medium'}`}
        title={String(value)}
      >
        {value}
      </span>
      {copy ? (
        <CopyButton text={String(value)} label="" className="h-7 w-7 px-0 justify-center" />
      ) : (
        <span />
      )}
    </div>
  );
}

function Section({ title, icon, children }) {
  return (
    <section className="flex flex-col">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1">
        <Icon icon={icon} className="text-base text-sky-600" />
        {title}
      </h3>
      <div className="divide-y divide-slate-100">{children}</div>
    </section>
  );
}

export function StandDetailsSheet({ stand, onClose, onOpenLogs, onOpenBench, onOpenDiagnostics }) {
  const engines = stand ? standEnginesOf(stand) : [];
  const { users } = useMockup();
  const owner = stand ? users.find((u) => u.id === stand.ownerId) : null;
  const cap = stand?.capability || {};
  return (
    <DialogPrimitive.Root open={Boolean(stand)} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-900/15 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-y-0 right-0 z-50 w-full sm:w-[520px] bg-white border-l border-slate-200 shadow-xl flex flex-col outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right duration-200"
        >
          {stand && (
            <>
              <header className="px-6 pt-6 pb-5 border-b border-slate-100 flex items-start gap-3.5">
                <span className="size-12 rounded-xl border border-slate-200 grid place-items-center shrink-0">
                  <EngineLogo name={stand.engineShort} arch={stand.hardware} size={30} />
                </span>
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <DialogPrimitive.Title className="text-lg font-semibold text-slate-900 leading-tight">
                    {stand.name}
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="text-[13px] text-slate-500">
                    {stand.subtitle || stand.hardware}
                  </DialogPrimitive.Description>
                  <div className="mt-1">
                    <StandStatusPill status={stand.status} acceptingJobs={stand.acceptingJobs} />
                  </div>
                </div>
                <DialogPrimitive.Close
                  aria-label="Закрыть"
                  className="size-9 rounded-lg grid place-items-center text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <Icon icon="solar:close-circle-linear" className="text-xl" />
                </DialogPrimitive.Close>
              </header>

              <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6">
                <Section title="Доступ и возможности" icon="solar:users-group-rounded-linear">
                  <Row
                    label="Доступ"
                    mono={false}
                    hint="Общий стенд берёт заявки всех. Личный — только владельца, другие его не видят."
                    value={
                      stand.scope === 'personal'
                        ? `Личный · ${owner?.name || '—'}`
                        : `Общий · добавил ${owner?.name || 'админ'}`
                    }
                  />
                  <Row
                    label="Может запускать"
                    mono={false}
                    hint="По этим данным очередь решает, какой агент вправе забрать заявку: тот же GPU, карт не меньше, модель в списке."
                    value={
                      cap.simulator
                        ? 'Любые модели из списка — в режиме симуляции (без реального GPU)'
                        : `${cap.gpuCount || '?'}× ${cap.gpu || '?'}${cap.vramGb ? ` · ${cap.vramGb} ГБ` : ''} · моделей: ${(stand.models || []).length}`
                    }
                  />
                </Section>

                <Section title="Подключение" icon="solar:plug-circle-linear">
                  <Row label="Хост" value={stand.host} copy />
                  <Row label="Способ" value={stand.modeLabel || stand.mode} mono={false} />
                  <Row
                    label="API"
                    hint="Адрес бэкенда, у которого агент забирает заявки и куда отправляет результаты."
                    value={stand.apiUrl}
                    copy
                  />
                  <Row label="Окружение" value={stand.env || 'dev'} mono={false} />
                </Section>

                <Section title="Агент" icon="solar:server-minimalistic-linear">
                  <Row label="STAND_ID" value={stand.id} copy />
                  <Row label="AGENT_ID" value={stand.agentId || `agent-${stand.id}`} copy />
                  <Row
                    label="Токен"
                    hint="Полный токен показывается один раз, при подключении. Чтобы сменить, подключите стенд заново."
                    value={stand.tokenPreview || '—'}
                  />
                  <Row label="Версия" value={stand.agentVersion || '—'} />
                  <Row
                    label="Метрики"
                    hint="Prometheus-метрики агента: очередь, длительность прогонов, ошибки."
                    value={`:${stand.metricsPort || 9100}/metrics`}
                  />
                </Section>

                <Section title="Оборудование и образы" icon="solar:cpu-linear">
                  <Row label="Ускоритель" value={stand.hardware} mono={false} />
                  <Row label="Registry" value={`${stand.registryDomain} · ${stand.registryUser}`} />
                  {engines.map((e, i) => (
                    <Row
                      key={e.fullImage}
                      label={i === 0 ? 'Основной образ' : `Образ ${i + 1}`}
                      value={e.fullImage}
                      copy
                    />
                  ))}
                </Section>

                <button
                  type="button"
                  onClick={onOpenDiagnostics}
                  className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-4 flex items-start gap-3 text-left transition-colors"
                >
                  <Icon icon="solar:lightbulb-linear" className="text-xl text-amber-500 shrink-0" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">
                      Стенд ведёт себя странно?
                    </span>
                    <span className="block text-[13px] text-slate-500 mt-0.5">
                      Частые ошибки агента (401, ImagePullBackOff, 409) и как их исправить.
                    </span>
                  </span>
                </button>
              </div>

              <footer className="px-6 py-4 border-t border-slate-100 flex gap-2">
                <Button
                  variant="outline"
                  className="h-10 rounded-lg gap-1.5 bg-white"
                  onClick={onOpenLogs}
                >
                  <Icon icon="solar:code-square-linear" className="text-base" />
                  Журнал агента
                </Button>
                <Button
                  className="h-10 flex-1 rounded-lg gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
                  disabled={stand.status === 'offline'}
                  onClick={onOpenBench}
                >
                  <Icon icon="solar:bolt-linear" className="text-base" />
                  Тест скорости
                </Button>
              </footer>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
