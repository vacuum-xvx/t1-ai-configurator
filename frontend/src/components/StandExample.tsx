import { useState } from 'react';
import { CheckCircle2, Cpu, HardDrive, Radio } from 'lucide-react';

const stands = [
  { title: 'Стенд 1', cards: 2, cached: true },
  { title: 'Стенд 2', cards: 4, cached: false },
];

// Упрощённый пример для двух свободных SSH-стендов с одинаковыми GPU.
// Публичная страница не запрашивает содержимое настоящих стендов.
export default function StandExample() {
  const [required, setRequired] = useState(2);
  const selected =
    stands.find((s) => s.cards >= required && s.cached) ?? stands.find((s) => s.cards >= required)!;

  return (
    <section id="stands" className="bg-[#0d1d39] text-white">
      <div className="mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-14 sm:px-10 lg:grid-cols-[1fr_1.08fr] lg:gap-20 lg:px-14 lg:py-24">
        <div>
          <h2 className="text-3xl leading-tight font-bold tracking-[-0.04em] sm:text-[42px]">
            Где запустится тест?
          </h2>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-200">
            После заявки планировщик ищет свободные стенды с нужными GPU. Если с последней проверки
            прошло больше 15 секунд, он запрашивает новую.
          </p>
          <div className="mt-8 grid gap-6">
            <div className="flex items-start gap-4">
              <Radio className="mt-0.5 size-6 shrink-0 text-sky-300" aria-hidden />
              <div>
                <h3 className="font-semibold">Что уже запущено</h3>
                <p className="mt-1 text-[15px] leading-6 text-slate-300">
                  По API сервис проверяет доступность движка и список запущенных моделей. Готовую
                  модель можно протестировать сразу.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-4">
              <HardDrive className="mt-0.5 size-6 shrink-0 text-sky-300" aria-hidden />
              <div>
                <h3 className="font-semibold">Что есть на диске</h3>
                <p className="mt-1 text-[15px] leading-6 text-slate-300">
                  По SSH сервис уточняет, какие веса скачаны и сколько места свободно. Для этого не
                  нужно ждать очередной плановой проверки.
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="min-w-0 rounded-3xl bg-white p-5 text-[#101828] sm:p-8">
          <p className="mb-1 text-sm font-medium text-slate-500">Пример выбора стенда · Qwen3-8B</p>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl font-semibold tracking-tight">Сколько GPU нужно?</h3>
            <div
              role="group"
              aria-label="Количество GPU для теста"
              className="flex gap-1 rounded-xl bg-slate-100 p-1"
            >
              {[1, 2, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={required === n}
                  onClick={() => setRequired(n)}
                  className="h-9 w-12 rounded-lg font-semibold hover:bg-white aria-pressed:bg-[#0064e5] aria-pressed:text-white"
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {stands.map((s) => (
              <div key={s.title} className="flex flex-wrap items-center justify-between gap-3 py-5">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    {s.title} · {s.cards} GPU
                    {selected === s && (
                      <CheckCircle2 className="size-4 text-link" aria-label="Выбран" />
                    )}
                  </div>
                  <div className="mt-1 text-sm text-slate-500">
                    {s.cards < required
                      ? 'Не хватает карт'
                      : s.cached
                        ? 'Веса уже на диске'
                        : 'Нужно скачать веса'}
                  </div>
                </div>
                <div aria-hidden className="flex gap-1.5">
                  {Array.from({ length: s.cards }, (_, i) => (
                    <span
                      key={i}
                      className={`grid size-8 place-items-center rounded-lg border sm:size-10 ${s === selected && i < required ? 'border-blue-200 bg-blue-50 text-link' : 'border-slate-200 text-slate-400'}`}
                    >
                      <Cpu className="size-5" />
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p role="status" className="mt-5 text-sm leading-6 text-slate-600">
            <b className="font-semibold text-link">{selected.title}. </b>
            {selected.cached
              ? 'Оба стенда подходят. При прочих равных выбираем тот, где уже есть все веса модели.'
              : 'Только здесь хватит карт. Перед запуском сервис скачает веса модели.'}
          </p>
        </div>
      </div>
    </section>
  );
}
