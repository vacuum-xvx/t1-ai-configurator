// Коммерческое предложение (КП) в PDF по итогам подбора.
// Слева — короткая форма (заказчик, вариант, срок, НДС), справа — живое превью листа A4.
// «Скачать PDF» печатает только документ (системное «Сохранить как PDF»), без сторонних библиотек.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useMockup } from '../store/MockupContext';
import { versions } from '../data/settings';
import { snapshot } from '../data/result';
import { num } from '../format';

const SPEED = {
  test: 'подтверждено тестом на стенде',
  adjusted: 'расчёт с поправкой по тестам',
  estimate: 'оценка по формуле',
};
const VALID_DAYS = [14, 30, 60];
// Быстрые ставки НДС; любую другую можно ввести числом. 0 — цены без НДС
const VAT_PRESETS = [0, 10, 20, 22];

function dateStr(d) {
  return d.toLocaleDateString('ru-RU');
}

function OfferDocument({ form, variant, alternatives, calcParams, user }) {
  const k = 1 + form.vat / 100;
  const money = (v) => (v == null ? '–' : `${num(v * k, 1)} млн ₽`);
  const today = new Date();
  const until = new Date(today.getTime() + form.days * 86400000);
  const number = `КП-${today.toISOString().slice(2, 10).replace(/-/g, '')}-${variant.id.slice(0, 4).toUpperCase()}`;
  const v = versions[0];

  return (
    <article className="offer-doc bg-white text-slate-900 text-[12px] leading-relaxed">
      <header className="flex items-start justify-between gap-6 pb-4 border-b-2 border-[#1DAFF7]">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 182.349 130" aria-label="Т1" className="w-[34px] h-auto">
            <path
              fill="#1DAFF7"
              d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
            />
          </svg>
          <div className="leading-tight">
            <div className="font-bold text-[14px]">ИИ-конфигуратор</div>
            <div className="text-slate-500 text-[11px]">подбор GPU-кластера и TCO</div>
          </div>
        </div>
        <div className="text-right text-[11px] text-slate-600 leading-snug">
          <div className="font-semibold text-slate-900">{number}</div>
          <div>от {dateStr(today)}</div>
          <div>действует до {dateStr(until)}</div>
        </div>
      </header>

      <h1 className="text-[20px] font-bold mt-5 mb-1">Коммерческое предложение</h1>
      <p className="text-slate-600">
        Инфраструктура для инференса <b className="text-slate-900">{calcParams.model}</b>
        {form.customer.trim() && (
          <>
            {' '}
            для <b className="text-slate-900">{form.customer.trim()}</b>
          </>
        )}
      </p>

      <section className="mt-5">
        <h2 className="offer-h2">1. Задача</h2>
        <table className="offer-table">
          <tbody>
            <tr>
              <td>Модель</td>
              <td>
                {calcParams.model} · веса {String(calcParams.weights).toUpperCase()} · KV-кэш{' '}
                {calcParams.kv} бит
              </td>
            </tr>
            <tr>
              <td>Нагрузка</td>
              <td>
                {calcParams.rps} запросов/с · {calcParams.sessions} одновременных сессий ·{' '}
                {num(calcParams.tokensIn)} → {num(calcParams.tokensOut)} токенов
              </td>
            </tr>
            <tr>
              <td>Требования к скорости</td>
              <td>
                первый токен (TTFT) ≤ {calcParams.ttft} мс · следующие (TPOT) ≤ {calcParams.tpot} мс
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="mt-5">
        <h2 className="offer-h2">2. Предлагаемое решение</h2>
        <p className="mb-3">
          <b>
            {variant.servers} × {variant.platform}, всего {variant.cards} карт {variant.gpu}
          </b>
          {variant.racks ? ` · ${variant.racks} стойки` : ''} · {num(variant.power, 1)} кВт ·{' '}
          {SPEED[variant.speed] || SPEED.estimate}
        </p>
        <div className="grid grid-cols-4 gap-2">
          {[
            ['Вложения (CAPEX)', money(variant.capex)],
            ['Владение за 5 лет', money(variant.tco)],
            ['TTFT', `${variant.ttft} мс`, `≤ ${calcParams.ttft}`],
            ['TPOT', `${variant.tpot} мс`, `≤ ${calcParams.tpot}`],
          ].map(([label, value, sla]) => (
            <div key={label} className="rounded-md border border-slate-200 p-2.5">
              <div className="text-[10px] text-slate-500">{label}</div>
              <div className="text-[15px] font-bold tabular-nums">{value}</div>
              {sla && <div className="text-[10px] text-emerald-700">норма {sla} мс</div>}
            </div>
          ))}
        </div>
      </section>

      {variant.years?.length > 0 && (
        <section className="mt-5">
          <h2 className="offer-h2">3. Стоимость владения нарастающим итогом</h2>
          <table className="offer-table offer-table-grid">
            <thead>
              <tr>
                {variant.years.map((_, i) => (
                  <th key={i}>{i + 1}-й год</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {variant.years.map((y, i) => (
                  <td key={i} className="tabular-nums">
                    {money(y)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {alternatives.length > 0 && (
        <section className="mt-5">
          <h2 className="offer-h2">{variant.years?.length ? 4 : 3}. Рассмотренные альтернативы</h2>
          <table className="offer-table offer-table-grid">
            <thead>
              <tr>
                <th className="text-left">Конфигурация</th>
                <th>Серверов</th>
                <th>CAPEX</th>
                <th>TCO 5 лет</th>
                <th>Разница</th>
              </tr>
            </thead>
            <tbody>
              {alternatives.map((a) => (
                <tr key={a.id}>
                  <td className="text-left">
                    {a.cards} × {a.gpu}
                  </td>
                  <td>{a.servers}</td>
                  <td>{money(a.capex)}</td>
                  <td>{money(a.tco)}</td>
                  <td>
                    {a.tco != null && variant.tco != null
                      ? `${a.tco >= variant.tco ? '+' : '−'}${num(Math.abs(a.tco - variant.tco) * k, 1)} млн ₽`
                      : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {form.comment.trim() && (
        <section className="mt-5">
          <h2 className="offer-h2">Комментарий</h2>
          <p className="whitespace-pre-line">{form.comment.trim()}</p>
        </section>
      )}

      <footer className="mt-8 pt-3 border-t border-slate-200 text-[10px] text-slate-500 leading-snug flex justify-between gap-6">
        <div>
          Цены {form.vat ? `с НДС ${num(form.vat, 1)} %` : 'без НДС'}. Расчёт по методике Т1,
          настройки v{v.id} от {v.date}, каталог от {snapshot.catalog}. Предложение не является
          публичной офертой.
        </div>
        <div className="text-right shrink-0">
          {user?.name}
          <br />
          {user?.department}
        </div>
      </footer>
    </article>
  );
}

export function OfferDialog({ open, onClose, variants, activeId }) {
  const { calcParams, currentUser, pushNotification } = useMockup();
  const [form, setForm] = useState({
    customer: '',
    variantId: activeId,
    days: 30,
    vat: 22,
    alternatives: true,
    comment: '',
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const variant = variants.find((v) => v.id === form.variantId) || variants[0];
  if (!variant) return null;
  const alternatives = form.alternatives
    ? variants.filter((v) => v.id !== variant.id).slice(0, 2)
    : [];
  const docProps = { form, variant, alternatives, calcParams, user: currentUser };

  function download() {
    const old = document.title;
    // Имя файла в «Сохранить как PDF» берётся из заголовка страницы
    document.title = `КП ${form.customer.trim() || calcParams.model} ${dateStr(new Date())}`;
    window.print();
    document.title = old;
    pushNotification({
      title: 'КП готово',
      body: 'Сохраните его как PDF в окне печати',
      kind: 'success',
      toastPopup: false,
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="dialog-flush sm:max-w-[min(1100px,calc(100vw-2rem))] p-0 gap-0 overflow-hidden">
        <div className="grid md:grid-cols-[300px_1fr] max-h-[85vh]">
          <div className="p-5 flex flex-col gap-4 border-r border-slate-100 overflow-y-auto">
            <DialogTitle className="text-base">Коммерческое предложение</DialogTitle>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-slate-600">Заказчик</span>
              <Input
                value={form.customer}
                onChange={(e) => set({ customer: e.target.value })}
                placeholder="ООО «Компания»"
                className="h-9"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-slate-600">Вариант</span>
              <select
                value={variant.id}
                onChange={(e) => set({ variantId: e.target.value })}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
              >
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.cards} × {v.gpu} · {v.tco == null ? 'без цены' : `${num(v.tco, 1)} млн`}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1.5 text-sm">
              <span className="text-slate-600">Действует</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100">
                {VALID_DAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={form.days === d}
                    onClick={() => set({ days: d })}
                    className={`h-7 rounded-md text-[13px] font-medium ${
                      form.days === d ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    {d} дней
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.alternatives}
                onChange={(e) => set({ alternatives: e.target.checked })}
                className="size-4 accent-sky-600"
              />
              Показать 2 альтернативы
            </label>
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="text-slate-600">НДС</span>
              <div className="flex items-center gap-2">
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 flex-1">
                  {VAT_PRESETS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={form.vat === r}
                      onClick={() => set({ vat: r })}
                      className={`h-7 rounded-md text-[13px] font-medium whitespace-nowrap ${
                        form.vat === r ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {r ? `${r} %` : 'Без'}
                    </button>
                  ))}
                </div>
                <span className="relative">
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={form.vat}
                    onChange={(e) =>
                      set({ vat: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })
                    }
                    className="h-9 w-[72px] pr-6 tabular-nums"
                    aria-label="Ставка НДС, %"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                    %
                  </span>
                </span>
              </div>
            </div>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-slate-600">Комментарий</span>
              <textarea
                value={form.comment}
                onChange={(e) => set({ comment: e.target.value })}
                rows={3}
                placeholder="Сроки поставки, условия…"
                className="rounded-lg border border-slate-200 px-2.5 py-2 text-sm resize-none outline-none focus:border-slate-900"
              />
            </label>

            <Button className="h-10 rounded-lg gap-1.5 mt-auto" onClick={download}>
              <Icon icon="solar:file-download-linear" className="text-base" />
              Скачать PDF
            </Button>
          </div>

          <div className="bg-slate-100 p-5 overflow-y-auto">
            <div className="mx-auto max-w-[640px] shadow-sm rounded-md bg-white p-8">
              <OfferDocument {...docProps} />
            </div>
          </div>
        </div>
      </DialogContent>
      {open &&
        createPortal(
          <div className="offer-print">
            <OfferDocument {...docProps} />
          </div>,
          document.body
        )}
    </Dialog>
  );
}
