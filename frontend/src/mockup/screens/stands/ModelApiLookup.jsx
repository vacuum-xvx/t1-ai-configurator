// Подсказки под полем «Своя модель» в мастере стенда:
// - совпадения из каталога — сразу на стенд;
// - нет в каталоге — «Найти на Hugging Face»: модель добавляется и в каталог, и на стенд.
// Нет сети (закрытый контур) — показываем то, что есть в локальной копии.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';
import { ModelLogo } from '../../components/ModelLogo';
import { useMockup } from '../../store/MockupContext';
import { fetchHuggingFaceModels, HF_FALLBACK_ITEMS } from '../../data/externalApi';

const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');

export function ModelApiLookup({ query, selected, onPick }) {
  const { catalogData, setCatalogData, logAction } = useMockup();
  const [state, setState] = useState({ status: 'idle', items: [], offline: false });
  const boxRef = useRef(null);

  // Подсказки появляются под полем у нижнего края — докручиваем, чтобы их было видно целиком
  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [state.status]);
  const q = norm(query);

  const fromCatalog = catalogData.models
    .filter((m) => norm(m.name).includes(q) || norm(m.hfId).includes(q))
    .slice(0, 3);

  async function search() {
    setState({ status: 'loading', items: [], offline: false });
    try {
      const items = await fetchHuggingFaceModels(query);
      setState({ status: 'done', items: items.slice(0, 3), offline: false });
    } catch {
      const items = HF_FALLBACK_ITEMS.filter((i) =>
        norm(`${i.payload.name} ${i.payload.hfId}`).includes(q)
      );
      setState({ status: 'done', items: items.slice(0, 3), offline: true });
    }
  }

  function addFromHf(item) {
    const row = item.payload;
    if (!catalogData.models.some((m) => m.name === row.name || (row.hfId && m.hfId === row.hfId))) {
      setCatalogData((prev) => ({ ...prev, models: [...prev.models, row] }));
      logAction('Каталог', 'Добавил модель с Hugging Face', row.name, item.summary);
    }
    toast.success(`${row.name} — в каталоге и на стенде`, {
      description: item.missing?.length ? `Нет данных: ${item.missing.join(', ')}` : undefined,
    });
    onPick(row.name);
  }

  if (!q) return null;

  return (
    <div
      ref={boxRef}
      className="mt-2 scroll-mb-6 rounded-xl border border-slate-200 bg-white p-1.5 flex flex-col gap-0.5"
    >
      {fromCatalog.map((m) => {
        const on = selected.includes(m.name);
        return (
          <button
            key={m.name}
            type="button"
            disabled={on}
            onClick={() => onPick(m.name)}
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50"
          >
            <ModelLogo name={m.name} size={20} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium truncate">{m.name}</span>
              <span className="block text-xs text-slate-500 truncate">
                из каталога · {m.n} млрд · контекст {m.context}
              </span>
            </span>
            <span className="text-xs font-medium text-sky-700 shrink-0">
              {on ? 'уже на стенде' : 'Добавить'}
            </span>
          </button>
        );
      })}

      {state.status === 'idle' && (
        <button
          type="button"
          onClick={search}
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm text-left hover:bg-slate-50"
        >
          <Icon icon="solar:magnifer-linear" className="text-base text-sky-700 shrink-0" />
          <span className="flex-1">
            {fromCatalog.length ? 'Не то? ' : 'Нет в каталоге. '}Найти «<b>{query}</b>» на Hugging
            Face
          </span>
        </button>
      )}

      {state.status === 'loading' && (
        <div className="px-3 py-3 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Icon icon="solar:refresh-linear" className="animate-spin" />
          Ищем на Hugging Face…
        </div>
      )}

      {state.status === 'done' && state.items.length === 0 && (
        <div className="px-3 py-3 text-center text-xs text-slate-500 leading-relaxed">
          {state.offline
            ? `Hugging Face недоступен (нет сети), в локальной копии «${query}» нет.`
            : `На Hugging Face «${query}» нет — проверьте название.`}
          <br />
          Можно добавить как есть кнопкой «Добавить».
        </div>
      )}

      {state.status === 'done' && state.items.length > 0 && (
        <>
          <div className="px-2.5 pt-1.5 pb-1 text-[11px] text-slate-500">
            {state.offline
              ? 'Сети нет — из локальной копии Hugging Face'
              : 'Найдено на Hugging Face'}
          </div>
          {state.items.map((item) => (
            <div
              key={item.uid}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-slate-50"
            >
              <ModelLogo name={item.payload.name} size={20} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium truncate">
                  {item.payload.hfId || item.payload.name}
                  {item.gated && (
                    <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                      нужен HF-токен
                    </span>
                  )}
                  {item.missing?.length > 0 && (
                    <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                      неполные данные
                    </span>
                  )}
                </span>
                <span className="block text-xs text-slate-500 truncate">{item.summary}</span>
              </span>
              <button
                type="button"
                disabled={selected.includes(item.payload.name)}
                onClick={() => addFromHf(item)}
                className="h-7 px-2.5 rounded-md bg-slate-900 text-white text-xs font-medium shrink-0 hover:bg-slate-800 disabled:opacity-40"
              >
                В каталог и на стенд
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
