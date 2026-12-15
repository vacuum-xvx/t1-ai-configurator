// Публичная страница расчёта: #/shared/<shareId>. Открывается без входа, только просмотр.
// Её отправляют клиенту или коллеге: модель, нагрузка, SLA, лучший вариант и TCO на дату расчёта.
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { useMockup } from '../store/MockupContext';
import { num } from '../format';

export default function SharedCalcScreen({ param }) {
  const { calcHistory, users } = useMockup();
  const calc = calcHistory.find((c) => c.shareId && c.shareId === param);
  const author = calc ? users.find((u) => u.id === calc.userId) : null;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5">
            <svg viewBox="0 0 182.349 130" role="img" aria-label="Т1" className="w-[30px] h-auto">
              <path
                fill="#1DAFF7"
                d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
              />
            </svg>
            <b className="text-[15px]">ИИ-конфигуратор</b>
          </span>
          <a href="#/login" className="text-sm font-medium text-sky-700 hover:underline">
            Войти
          </a>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-8">
        {!calc ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center flex flex-col items-center gap-2">
            <Icon icon="solar:link-broken-linear" className="text-3xl text-slate-400" />
            <div className="font-semibold text-slate-900">Ссылка не работает</div>
            <p className="text-sm text-slate-500 max-w-sm">
              Автор закрыл доступ к расчёту или ссылка скопирована не полностью. Попросите прислать
              её ещё раз.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="text-[13px] text-slate-500 flex items-center gap-1.5">
              <Icon icon="solar:eye-linear" />
              Только просмотр · расчёт от {calc.at}
              {author ? ` · ${author.name}, ${author.department}` : ''}
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col gap-5">
              <div className="flex items-center gap-3">
                <ModelLogo name={calc.params.model} size={44} />
                <div>
                  <h1 className="text-xl font-bold text-slate-900">{calc.params.model}</h1>
                  {calc.client && <div className="text-sm text-slate-500">Для: {calc.client}</div>}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-xl bg-slate-200 overflow-hidden">
                {[
                  ['Поток', `${calc.params.rps} RPS`],
                  ['Сессий', calc.params.sessions ?? '–'],
                  [
                    'Запрос / ответ',
                    `${num(calc.params.tokensIn)} / ${num(calc.params.tokensOut)} ток.`,
                  ],
                  [
                    'SLA',
                    `TTFT ≤ ${num(calc.params.ttft)} мс · TPOT ≤ ${num(calc.params.tpot)} мс`,
                  ],
                ].map(([k, v]) => (
                  <div key={k} className="bg-slate-50 px-4 py-3">
                    <div className="text-xs text-slate-500">{k}</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">{v}</div>
                  </div>
                ))}
              </div>

              {calc.best && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center gap-3">
                  <GpuVendorLogo vendorOrName={calc.best} size={32} />
                  <div className="flex-1 min-w-[200px]">
                    <div className="text-xs text-emerald-800">Рекомендуемый вариант</div>
                    <div className="font-semibold text-slate-900">{calc.best}</div>
                  </div>
                  {calc.tco != null && (
                    <div className="text-right">
                      <div className="text-xs text-emerald-800">Стоимость владения за 5 лет</div>
                      <div className="text-xl font-bold text-slate-900 tabular-nums">
                        {num(calc.tco, 1)} млн ₽
                      </div>
                    </div>
                  )}
                </div>
              )}

              {calc.note && (
                <div className="text-sm text-slate-700 border-l-2 border-slate-200 pl-3">
                  {calc.note}
                </div>
              )}
            </section>

            <p className="text-[13px] text-slate-500">
              Цены и характеристики – на дату расчёта. Чтобы пересчитать по свежему каталогу или
              сравнить варианты, войдите в конфигуратор.
            </p>
            <Button
              className="self-start rounded-lg"
              onClick={() => (window.location.hash = '#/login')}
            >
              Войти и пересчитать
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
