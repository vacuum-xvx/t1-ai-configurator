// Видеокарты нет в каталоге → ищем её в gpu-specs и добавляем в каталог одним нажатием, сразу выбирая в форме.
// Нет сети (закрытый контур) — показываем то, что есть в локальной копии источника.
import { useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';
import { GpuVendorLogo } from '../../components/VendorLogo';
import { useMockup } from '../../store/MockupContext';
import { fetchHardwareCatalog, HARDWARE_FALLBACK_ITEMS } from '../../data/externalApi';

// Кнопки внутри выпадающего списка не должны забирать фокус у поля поиска
const keepFocus = (e) => e.preventDefault();

export function GpuApiLookup({ query, select }) {
  const { catalogData, setCatalogData, logAction } = useMockup();
  const [state, setState] = useState({ status: 'idle', items: [], offline: false });

  async function search() {
    setState({ status: 'loading', items: [], offline: false });
    const q = query.toLowerCase();
    try {
      const items = await fetchHardwareCatalog(query, {
        segments: ['datacenter', 'workstation', 'geforce-desktop'],
        minMemoryGb: 0,
      });
      setState({ status: 'done', items: items.slice(0, 3), offline: false });
    } catch {
      const items = HARDWARE_FALLBACK_ITEMS.filter((i) => i.payload.name.toLowerCase().includes(q));
      setState({ status: 'done', items: items.slice(0, 3), offline: true });
    }
  }

  function add(item) {
    const row = {
      ...item.payload,
      price: item.payload.price ?? '',
      testIds: item.payload.testIds ?? [],
    };
    if (!catalogData.gpus.some((g) => g.name === row.name)) {
      setCatalogData((prev) => ({ ...prev, gpus: [...prev.gpus, row] }));
      logAction('Каталог', 'Добавил GPU из gpu-specs', row.name, item.summary);
    }
    toast.success(`${row.name} добавлена в каталог`, {
      description: row.price ? undefined : 'Цены нет — укажите её в каталоге, чтобы считать TCO',
    });
    select(row.name);
  }

  if (!query) {
    return (
      <div className="px-3 py-4 text-center text-xs text-muted-foreground">Ничего не найдено</div>
    );
  }

  if (state.status === 'idle') {
    return (
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={search}
        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm text-left hover:bg-slate-50"
      >
        <Icon icon="solar:magnifer-linear" className="text-base text-sky-700 shrink-0" />
        <span className="flex-1">
          Нет в каталоге. Найти «<b>{query}</b>» в gpu-specs
        </span>
      </button>
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="px-3 py-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Icon icon="solar:refresh-linear" className="animate-spin" />
        Ищем в gpu-specs…
      </div>
    );
  }

  if (state.items.length === 0) {
    return (
      <div className="px-3 py-4 text-center text-xs text-muted-foreground leading-relaxed">
        {state.offline
          ? `gpu-specs недоступен (нет сети), в локальной копии «${query}» нет.`
          : `В gpu-specs «${query}» нет — проверьте название.`}
        <br />
        Выберите «Своя конфигурация» и опишите оборудование вручную.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0.5">
      <div className="px-2.5 pt-1.5 pb-1 text-[11px] text-muted-foreground">
        {state.offline ? 'Сети нет — из локальной копии gpu-specs' : 'Найдено в gpu-specs'}
      </div>
      {state.items.map((item) => (
        <div
          key={item.uid}
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-slate-50"
        >
          <GpuVendorLogo vendorOrName={`${item.payload.vendor} ${item.payload.name}`} size={20} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium truncate">
              {item.payload.name}
              {item.missing?.length > 0 && (
                <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                  неполные данные
                </span>
              )}
            </span>
            <span className="block text-xs text-muted-foreground truncate">{item.summary}</span>
          </span>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => add(item)}
            className="h-7 px-2.5 rounded-md bg-slate-900 text-white text-xs font-medium shrink-0 hover:bg-slate-800"
          >
            Добавить и выбрать
          </button>
        </div>
      ))}
    </div>
  );
}
