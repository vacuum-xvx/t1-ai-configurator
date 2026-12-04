// Выпадающий список моделей HuggingFace с иконками SVG, поиском и вводом своей модели.
// Рендерится через createPortal поверх модальных окон и не обрезается скроллом.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import { ModelLogo } from '../../components/ModelLogo';
import { BYTES, quantOf, useBenchModels } from './benchModels';
import { useMockup } from '../../store/MockupContext';
import { fetchHuggingFaceModels, HF_FALLBACK_ITEMS } from '../../data/externalApi';

// Нет в списке — ищем на Hugging Face; найденная модель уходит в каталог и сразу выбирается
function HfSearch({ query, onPick }) {
  const { catalogData, setCatalogData, logAction } = useMockup();
  const [state, setState] = useState({ status: 'idle', items: [], offline: false });
  const keep = (e) => e.preventDefault();

  async function search() {
    setState({ status: 'loading', items: [], offline: false });
    try {
      const items = await fetchHuggingFaceModels(query);
      setState({ status: 'done', items: items.slice(0, 4), offline: false });
    } catch {
      const q = query.toLowerCase();
      const items = HF_FALLBACK_ITEMS.filter((i) =>
        `${i.payload.name} ${i.payload.hfId}`.toLowerCase().includes(q)
      );
      setState({ status: 'done', items: items.slice(0, 4), offline: true });
    }
  }

  function add(item) {
    const row = item.payload;
    if (!catalogData.models.some((m) => m.hfId === row.hfId || m.name === row.name)) {
      setCatalogData((prev) => ({ ...prev, models: [...prev.models, row] }));
      logAction('Каталог', 'Добавил модель с Hugging Face', row.name, item.summary);
    }
    onPick({ id: row.hfId, quant: quantOf(row.hfId) });
  }

  if (state.status === 'idle') {
    return (
      <button
        type="button"
        onMouseDown={keep}
        onClick={search}
        className="w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-2 text-xs text-slate-700 hover:bg-slate-50"
      >
        <Icon icon="solar:magnifer-linear" className="text-sm text-sky-700 shrink-0" />
        <span>
          Найти «<b className="font-mono">{query}</b>» на Hugging Face
        </span>
      </button>
    );
  }
  if (state.status === 'loading') {
    return (
      <div className="px-2.5 py-2 flex items-center gap-2 text-xs text-slate-500">
        <Icon icon="solar:refresh-linear" className="animate-spin" />
        Ищем на Hugging Face…
      </div>
    );
  }
  if (!state.items.length) {
    return (
      <div className="px-2.5 py-2 text-xs text-slate-500">
        {state.offline
          ? 'Hugging Face недоступен (нет сети), в локальной копии нет.'
          : 'На Hugging Face не нашлось — проверьте название.'}
      </div>
    );
  }
  return (
    <>
      <div className="px-2.5 pt-1 text-[11px] text-slate-400">
        {state.offline ? 'Сети нет — из локальной копии' : 'Hugging Face'}
      </div>
      {state.items.map((item) => {
        const n = Number(String(item.payload.n ?? '').replace(',', '.'));
        const q = quantOf(item.payload.hfId);
        const vram = n ? Math.round(n * BYTES[q] * 1.2) : null;
        return (
          <button
            key={item.uid}
            type="button"
            onMouseDown={keep}
            onClick={() => add(item)}
            className="w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2.5 hover:bg-slate-100/80"
          >
            <span className="flex items-center gap-2 min-w-0">
              <ModelLogo name={item.payload.hfId} size={20} />
              <span className="font-mono text-xs truncate">{item.payload.hfId}</span>
              {item.gated && (
                <span className="text-[11px] text-amber-700 shrink-0">нужен HF-токен</span>
              )}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
              {n ? `${item.payload.n}B` : 'размер ?'}
              {vram ? ` · ~${vram} ГБ` : ''} · в каталог
            </span>
          </button>
        );
      })}
    </>
  );
}

export function ModelCombobox({ value, onChange, onSelectItem, totalVramGb = 32 }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  const q = (value || '').trim().toLowerCase();
  const models = useBenchModels();
  const filtered = models.filter(
    (m) => !q || m.id.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q)
  );

  // Сначала те, что помещаются в VRAM, затем более крупные
  const sorted = [
    ...filtered.filter((m) => m.vram <= totalVramGb),
    ...filtered.filter((m) => m.vram > totalVramGb),
  ];

  const updatePos = () => {
    if (!boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const estH = Math.min(260, Math.max(80, sorted.length * 44 + 34));
    const above = spaceBelow < estH + 12 && r.top > estH + 12;
    setCoords({
      left: Math.max(8, r.left),
      width: Math.max(r.width, 320),
      top: above ? undefined : r.bottom + 6,
      bottom: above ? window.innerHeight - r.top + 6 : undefined,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sorted.length]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (!boxRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const pick = (item) => {
    onSelectItem?.(item);
    setOpen(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <div
        className={`flex h-10 w-full items-center gap-2 rounded-lg border bg-white px-2.5 transition-colors ${
          open ? 'border-slate-900' : 'border-input hover:border-slate-400'
        }`}
      >
        <ModelLogo name={value} size={20} />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onChange={(e) => {
            onChange?.(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!open) setOpen(true);
              else setActive((i) => (sorted.length ? (i + 1) % sorted.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (open)
                setActive((i) => (sorted.length ? (i - 1 + sorted.length) % sorted.length : 0));
            } else if (e.key === 'Enter' && open && sorted[active]) {
              e.preventDefault();
              pick(sorted[active]);
            } else if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Выберите или введите HuggingFace ID…"
          className="w-full min-w-0 bg-transparent text-xs font-mono text-slate-900 placeholder:text-slate-400 outline-none truncate"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Список моделей"
          onClick={() => {
            setOpen((v) => !v);
            if (!open) inputRef.current?.focus();
          }}
          className="text-slate-400 hover:text-slate-700 shrink-0 grid place-items-center"
        >
          <Icon
            icon="solar:alt-arrow-down-linear"
            className={`text-sm transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              zIndex: 9999,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="mockup-fade-up rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg pointer-events-auto"
          >
            <div className="px-2.5 py-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>Каталог моделей</span>
              <span className="tabular-nums">VRAM стенда: ~{totalVramGb} ГБ</span>
            </div>
            <div className="max-h-60 overflow-y-auto flex flex-col gap-0.5">
              {sorted.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-slate-500">
                  В каталоге нет — найдите модель на Hugging Face
                </div>
              ) : (
                sorted.map((item, idx) => {
                  const fits = item.vram <= totalVramGb;
                  const isSelected = item.id === value;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActive(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(item);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2.5 transition-colors ${
                        isSelected
                          ? 'bg-sky-50/90 text-slate-900'
                          : idx === active
                            ? 'bg-slate-100/80 text-slate-900'
                            : 'text-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ModelLogo name={item.id} size={20} />
                        <span
                          className={`font-mono text-xs truncate ${isSelected ? 'font-semibold' : ''}`}
                        >
                          {item.id}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[11px] tabular-nums ${
                            fits ? 'text-emerald-600 font-medium' : 'text-amber-600'
                          }`}
                        >
                          {item.tag}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
              {q && (
                <div className="mt-1 pt-1 border-t border-slate-100">
                  <HfSearch key={q} query={value.trim()} onPick={pick} />
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
