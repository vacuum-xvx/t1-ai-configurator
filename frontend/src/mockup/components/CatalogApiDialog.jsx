// Крупное окно интеграции каталога с реальными API под ИИ-конфигуратор:
// 1. Hugging Face Hub API (`huggingface.co/api/models` + `config.json`) — слои, KV-головы и параметры ИИ-моделей
// 2. Datacenter GPU Specs API (`gpu-specs/v0.1.0/data/gpus.json` + КП Т1) — ускорители ЦОД, платформы и готовые сборки
// 3. OpenRouter Models API (`openrouter.ai/api/v1/models`) — актуальные open-weight модели с контекстом и `hfId`
// У каждого источника — индикатор живого статуса точкой, строка GET-эндпоинта, поиск и пагинация.
import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ModelLogo } from './ModelLogo';
import { GpuVendorLogo } from './VendorLogo';
import { PaginationBar } from './PaginationBar';
import {
  API_ENDPOINTS,
  fetchHardwareCatalog,
  fetchHuggingFaceModels,
  fetchOpenRouterModels,
  HARDWARE_FALLBACK_ITEMS,
  HF_FALLBACK_ITEMS,
} from '../data/externalApi';
import { useMockup } from '../store/MockupContext';

const SOURCES = [
  {
    id: 'hardware',
    title: 'GPU Specs',
    placeholder: 'Поиск GPU…',
  },
  {
    id: 'huggingface',
    title: 'Hugging Face',
    placeholder: 'Поиск модели…',
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    placeholder: 'Поиск модели…',
  },
];

function nowMs() {
  return performance.now();
}

export function CatalogApiDialog({ onClose, onSwitchTab }) {
  const { catalogData, setCatalogData, pushNotification } = useMockup();

  const [sourceTab, setSourceTab] = useState('hardware');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiState, setApiState] = useState({ ok: true, latency: null, endpoint: '' });

  const [selectedUids, setSelectedUids] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const loadSource = async (tab = sourceTab, search = query) => {
    setLoading(true);
    const t0 = nowMs();
    try {
      let data = [];
      let endpoint = '';
      if (tab === 'huggingface') {
        const q = search.trim() || 'Qwen2.5';
        endpoint = `${API_ENDPOINTS.huggingface}?search=${encodeURIComponent(q)}`;
        data = await fetchHuggingFaceModels(q);
      } else if (tab === 'hardware') {
        endpoint = API_ENDPOINTS.gpuSpecs;
        data = await fetchHardwareCatalog(search);
      } else {
        endpoint = API_ENDPOINTS.openrouter;
        data = await fetchOpenRouterModels(search);
      }
      const ms = Math.round(nowMs() - t0);
      setItems(data);
      setSelectedUids([]);
      setApiState({ ok: true, latency: ms, endpoint });
      setPage(1);
    } catch {
      const fallback = tab === 'hardware' ? HARDWARE_FALLBACK_ITEMS : HF_FALLBACK_ITEMS;
      setItems(fallback);
      setSelectedUids([]);
      setApiState({
        ok: false,
        latency: null,
        endpoint: tab === 'hardware' ? API_ENDPOINTS.gpuSpecs : API_ENDPOINTS.huggingface,
      });
      setPage(1);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const t0 = nowMs();
    fetchHardwareCatalog('')
      .then((data) => {
        if (!active) return;
        const ms = Math.round(nowMs() - t0);
        setItems(data);
        setSelectedUids([]);
        setApiState({ ok: true, latency: ms, endpoint: API_ENDPOINTS.gpuSpecs });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setItems(HARDWARE_FALLBACK_ITEMS);
        setSelectedUids([]);
        setApiState({ ok: false, latency: null, endpoint: API_ENDPOINTS.gpuSpecs });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const switchSourceTab = (nextTab) => {
    setSourceTab(nextTab);
    setQuery('');
    loadSource(nextTab, '');
  };

  const visibleItems = items;

  const safePage = Math.min(page, Math.max(1, Math.ceil(visibleItems.length / pageSize)));
  const pagedItems = visibleItems.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleUid = (uid) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const isSynced = (item) => {
    const list = catalogData[item.category] || [];
    const existing = list.find((r) => r.name === item.payload.name);
    if (!existing) return false;
    return item.action === 'update' ? existing.source === item.payload.source : true;
  };

  const handleImport = () => {
    const chosen = visibleItems.filter((i) => selectedUids.includes(i.uid));
    if (chosen.length === 0) return;

    let added = 0;
    let updated = 0;

    setCatalogData((prev) => {
      const next = { ...prev };
      for (const item of chosen) {
        const list = [...(next[item.category] || [])];
        const idx = list.findIndex((r) => r.name === item.payload.name);
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...item.payload };
          updated++;
        } else {
          list.unshift(item.payload);
          added++;
        }
        next[item.category] = list;
      }
      return next;
    });

    pushNotification({
      title: 'Каталог обновлён по API',
      body: `Добавлено: ${added}, обновлено: ${updated}`,
      kind: 'success',
    });
    onSwitchTab?.(chosen[0].category);
    onClose();
  };

  const activeSourceMeta = SOURCES.find((s) => s.id === sourceTab) || SOURCES[0];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[820px] max-h-[90vh] overflow-y-auto gap-4 p-6 rounded-2xl"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">Импорт по API</DialogTitle>
        </DialogHeader>

        {/* Одна чистая панель: выбор источника + поиск + лаконичный индикатор связи */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center bg-muted p-[3px] rounded-lg text-xs">
            {SOURCES.map((src) => {
              const active = sourceTab === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => switchSourceTab(src.id)}
                  className={`px-3.5 py-1.5 rounded-md font-medium transition-colors ${
                    active
                      ? 'bg-background text-foreground font-semibold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {src.title}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadSource(sourceTab, query);
            }}
            className="flex flex-1 min-w-[220px] items-center gap-2"
          >
            <div className="relative flex-1">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (sourceTab !== 'huggingface') {
                    loadSource(sourceTab, e.target.value);
                  }
                }}
                placeholder={activeSourceMeta.placeholder}
                className="pl-9 h-9 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              size="icon-sm"
              title="Обновить"
              aria-label="Обновить список"
              className="size-9 rounded-lg shrink-0"
              disabled={loading}
            >
              <Icon icon="solar:refresh-linear" className={loading ? 'animate-spin' : ''} />
            </Button>
          </form>

          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular shrink-0">
            <span
              className={`size-2 rounded-full ${
                loading
                  ? 'bg-sky-500 animate-pulse'
                  : apiState.ok
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
              }`}
            />
            {loading
              ? 'Загрузка…'
              : apiState.ok
                ? `${apiState.latency ? `${apiState.latency} мс` : 'Online'}`
                : 'Офлайн'}
          </span>
        </div>

        {/* Список позиций с пагинацией */}
        <div className="min-h-[270px] flex flex-col justify-between gap-3">
          {loading ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Получение данных из {activeSourceMeta.title}…
            </div>
          ) : pagedItems.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              По запросу ничего не найдено. Попробуйте другой поисковый запрос.
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {pagedItems.map((item) => {
                const checked = selectedUids.includes(item.uid);
                const synced = isSynced(item);
                return (
                  <li key={item.uid}>
                    <label
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer bg-background transition-colors ${
                        checked
                          ? 'border-foreground'
                          : 'border-border hover:border-foreground/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUid(item.uid)}
                        className="size-4 accent-foreground shrink-0"
                      />
                      {item.category === 'models' ? (
                        <ModelLogo name={item.payload.name} size={28} />
                      ) : item.category === 'gpus' ? (
                        <GpuVendorLogo
                          vendorOrName={`${item.payload.vendor || ''} ${item.payload.name}`}
                          size={28}
                        />
                      ) : (
                        <span className="size-7 rounded-md bg-slate-100 text-slate-600 border border-slate-200/80 inline-grid place-items-center shrink-0">
                          <Icon
                            icon={
                              item.category === 'builds'
                                ? 'solar:database-linear'
                                : 'solar:layers-minimalistic-linear'
                            }
                            className="text-sm"
                          />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm">{item.payload.name}</span>
                          {synced ? (
                            <span className="text-[11px] text-muted-foreground">в каталоге</span>
                          ) : item.action === 'update' ? (
                            <Badge className="rounded-md px-1.5 py-0 text-[11px] font-medium border bg-amber-50 text-amber-800 border-amber-200/80 shadow-none">
                              обновление
                            </Badge>
                          ) : (
                            <Badge className="rounded-md px-1.5 py-0 text-[11px] font-medium border bg-emerald-50 text-emerald-700 border-emerald-200/80 shadow-none">
                              новая
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground truncate mt-0.5 tabular">
                          {item.summary}
                        </div>
                      </div>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            total={visibleItems.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizes={[5, 8, 15]}
          />
        </div>

        <DialogFooter className="sm:justify-between items-center pt-1 border-t border-border">
          {!loading && visibleItems.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                setSelectedUids(
                  selectedUids.length === visibleItems.length ? [] : visibleItems.map((i) => i.uid)
                )
              }
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
            >
              {selectedUids.length === visibleItems.length
                ? 'Снять выделение'
                : `Выбрать все (${visibleItems.length})`}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" className="rounded-lg" onClick={onClose}>
              Отмена
            </Button>
            <Button
              className="rounded-lg"
              disabled={selectedUids.length === 0 || loading}
              onClick={handleImport}
            >
              Добавить в каталог ({selectedUids.length})
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
