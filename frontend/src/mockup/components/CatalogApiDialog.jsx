// Импорт по API, сгруппированный по тому, ЧТО пополняется:
//   GPU            ← gpu-specs (паспорта с цитатами из даташитов)
//   Модели         ← Hugging Face (поиск) или OpenRouter (популярные) — архитектура всегда из config.json
//   Тесты скорости ← MLPerf Inference v5.1 (официальные результаты MLCommons)
//   Свой источник  ← JSON по ссылке
// Неполные записи (в источнике нет нужного поля) видны, но выбрать их нельзя: расчёт на «нет данных» не строим.
import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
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
import { Hint } from './Hint';
import {
  API_ENDPOINTS,
  fetchCustomJson,
  fetchHardwareCatalog,
  fetchHuggingFaceModels,
  fetchMlperfResults,
  fetchOpenRouterModels,
  HARDWARE_FALLBACK_ITEMS,
  HF_FALLBACK_ITEMS,
} from '../data/externalApi';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';

const GROUPS = [
  {
    id: 'gpus',
    title: 'GPU',
    icon: 'solar:cpu-linear',
    fills: 'Каталог → GPU',
    what: 'Память, пропускная способность, TFLOPS, TDP',
    sourceName: 'gpu-specs',
    sourceHint:
      'Открытый реестр на GitHub. У каждого значения – ссылка на документ производителя и цитата из него. Цен нет – их задаёте вы.',
    placeholder: 'H200, MI300X, L40S…',
  },
  {
    id: 'models',
    title: 'Модели',
    icon: 'solar:widget-4-linear',
    fills: 'Каталог → Модели',
    what: 'Параметры, слои, KV-головы, контекст',
    sourceName: 'Hugging Face',
    sourceHint:
      'Архитектура читается из config.json модели. Закрытые репозитории (Llama, Gemma) без HF-токена не отдают config – такие записи помечены.',
    placeholder: 'Qwen3, DeepSeek, Mistral…',
  },
  {
    id: 'tests',
    title: 'Тесты скорости',
    icon: 'solar:stopwatch-linear',
    fills: 'Тесты скорости',
    what: 'Токены/с на N картах при порогах TTFT / TPOT',
    sourceName: 'MLPerf Inference v5.1',
    sourceHint:
      'Официальные результаты MLCommons, категория Closed, только доступное в продаже железо. Пороги задержки – p99 из правил MLPerf.',
    placeholder: 'H200, MI325X, Llama 2 70B…',
  },
  {
    id: 'custom',
    title: 'Свой источник',
    icon: 'solar:link-minimalistic-2-linear',
    fills: 'GPU или Модели',
    what: 'Любой JSON по ссылке',
    sourceName: 'ваш URL',
    sourceHint:
      'Массив объектов или { data: [...] }. Поля – как в каталоге: для GPU нужны name и memory, для моделей – name, layers, kvHeads. Сервер должен разрешать CORS.',
    placeholder: '',
  },
];

function nowMs() {
  return performance.now();
}

export function CatalogApiDialog({ onClose, onSwitchTab }) {
  const { catalogData, setCatalogData, testsList, setTestsList, pushNotification, logAction } =
    useMockup();

  const [group, setGroup] = useState('gpus');
  const [modelSource, setModelSource] = useState('hf'); // hf | openrouter
  const [query, setQuery] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customTarget, setCustomTarget] = useState('gpus');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [api, setApi] = useState({
    ok: true,
    latency: null,
    endpoint: API_ENDPOINTS.gpuSpecs,
    fallback: false,
  });
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const meta = GROUPS.find((g) => g.id === group);

  async function load(nextGroup = group, search = query, nextModelSource = modelSource) {
    if (nextGroup === 'custom' && !customUrl.trim()) {
      setItems([]);
      setLoading(false);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    const t0 = nowMs();
    let endpoint = '';
    try {
      let data = [];
      if (nextGroup === 'gpus') {
        endpoint = API_ENDPOINTS.gpuSpecs;
        data = await fetchHardwareCatalog(search);
      } else if (nextGroup === 'models') {
        if (nextModelSource === 'openrouter') {
          endpoint = API_ENDPOINTS.openrouter;
          data = await fetchOpenRouterModels(search);
        } else {
          endpoint = API_ENDPOINTS.huggingface;
          data = await fetchHuggingFaceModels(search);
        }
      } else if (nextGroup === 'tests') {
        endpoint = API_ENDPOINTS.mlperf;
        data = await fetchMlperfResults(search);
      } else {
        endpoint = customUrl.trim();
        data = await fetchCustomJson(endpoint, customTarget);
      }
      setItems(data);
      setApi({ ok: true, latency: Math.round(nowMs() - t0), endpoint, fallback: false });
    } catch (e) {
      if (nextGroup === 'gpus' || nextGroup === 'models') {
        setItems(nextGroup === 'gpus' ? HARDWARE_FALLBACK_ITEMS : HF_FALLBACK_ITEMS);
        setApi({ ok: false, latency: null, endpoint, fallback: true });
      } else {
        setItems([]);
        setApi({ ok: false, latency: null, endpoint, fallback: false });
        setError(`Источник не ответил: ${e?.message || e}`);
      }
    } finally {
      setSelected([]);
      setPage(1);
      setLoading(false);
    }
  }

  useEffect(() => {
    // Первая загрузка — асинхронно, чтобы не дёргать setState прямо в теле эффекта
    const t = setTimeout(() => load('gpus', ''), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchGroup(id) {
    setGroup(id);
    setQuery('');
    load(id, '');
  }

  // Уже есть в каталоге / в тестах
  const inCatalog = (item) => {
    if (item.category === 'tests') {
      return testsList.some(
        (t) =>
          t.origin === item.payload.origin &&
          t.model === item.payload.model &&
          t.ttft === item.payload.ttft
      );
    }
    return (catalogData[item.category] || []).some((r) => r.name === item.payload.name);
  };
  const selectable = (item) => !inCatalog(item) && !(item.missing && item.missing.length);

  const selectableItems = items.filter(selectable);
  const safePage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const paged = items.slice((safePage - 1) * pageSize, safePage * pageSize);
  const stats = {
    fresh: selectableItems.length,
    present: items.filter(inCatalog).length,
    partial: items.filter((i) => !inCatalog(i) && i.missing?.length).length,
  };

  function toggle(uid) {
    setSelected((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  }

  function handleImport() {
    const chosen = items.filter((i) => selected.includes(i.uid));
    if (!chosen.length) return;
    const target = chosen[0].category;

    if (target === 'tests') {
      setTestsList((prev) => {
        let nextId = prev.reduce((m, t) => Math.max(m, Number(t.id) || 0), 0);
        const rows = chosen.map((c) => {
          nextId += 1;
          const rest = { ...c.payload };
          delete rest.name;
          return { id: nextId, ...rest };
        });
        return [...rows, ...prev];
      });
      logAction('Импорт', 'Импорт по API', `MLPerf → Тесты скорости`, `добавлено ${chosen.length}`);
      pushNotification({
        title: 'Тесты скорости пополнены',
        body: `Добавлено результатов MLPerf: ${chosen.length}`,
        kind: 'success',
      });
      onClose();
      go('tests');
      return;
    }

    setCatalogData((prev) => ({
      ...prev,
      [target]: [...chosen.map((c) => c.payload), ...(prev[target] || [])],
    }));
    logAction(
      'Импорт',
      'Импорт по API',
      `${group === 'custom' ? customUrl : meta.sourceName} → ${target === 'gpus' ? 'GPU' : 'Модели'}`,
      chosen
        .map((c) => c.payload.name)
        .slice(0, 5)
        .join(', ') + (chosen.length > 5 ? ` и ещё ${chosen.length - 5}` : '')
    );
    pushNotification({
      title: 'Каталог пополнен',
      body: `${target === 'gpus' ? 'GPU' : 'Моделей'}: ${chosen.length}`,
      kind: 'success',
    });
    onSwitchTab?.(target);
    onClose();
  }

  const targetLabel =
    group === 'tests'
      ? '«Тесты скорости»'
      : group === 'models' || (group === 'custom' && customTarget === 'models')
        ? '«Модели»'
        : '«GPU»';

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[880px] max-h-[92vh] overflow-y-auto gap-4 p-6 rounded-2xl"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">Импорт по API</DialogTitle>
          <p className="text-sm text-slate-500">
            Выберите, что пополнить. Каждый источник отвечает за свой раздел.
          </p>
        </DialogHeader>

        {/* Группы: что пополняем */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {GROUPS.map((g) => {
            const active = g.id === group;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => switchGroup(g.id)}
                className={`rounded-xl border p-3.5 text-left flex flex-col gap-1 transition-colors ${
                  active
                    ? 'border-slate-900 bg-white'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Icon
                    icon={g.icon}
                    className={`text-lg ${active ? 'text-sky-600' : 'text-slate-400'}`}
                  />
                  {g.title}
                </span>
                <span className="text-xs text-slate-500 leading-snug">{g.what}</span>
                <span className="text-[11px] text-slate-400 mt-0.5">→ {g.fills}</span>
              </button>
            );
          })}
        </div>

        {/* Источник и поиск */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              Источник:{' '}
              <b className="text-slate-900">
                {group === 'models' && modelSource === 'openrouter'
                  ? 'OpenRouter + Hugging Face'
                  : meta.sourceName}
              </b>
              <Hint>
                {group === 'models' && modelSource === 'openrouter'
                  ? 'OpenRouter даёт список популярных моделей и ссылку на Hugging Face. Архитектуру всё равно берём из config.json на HF.'
                  : meta.sourceHint}
              </Hint>
            </span>
            {group !== 'custom' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                <span
                  className={`size-2 rounded-full ${
                    loading
                      ? 'bg-sky-500 animate-pulse'
                      : api.ok
                        ? 'bg-emerald-500'
                        : 'bg-amber-500'
                  }`}
                />
                {loading
                  ? 'загрузка…'
                  : api.ok
                    ? `на связи · ${api.latency} мс`
                    : api.fallback
                      ? 'нет связи · показан кэш'
                      : 'нет связи'}
              </span>
            )}
          </div>

          {group === 'models' && (
            <div className="inline-flex w-fit gap-1 p-1 rounded-lg border border-slate-200 bg-white">
              {[
                { id: 'hf', label: 'Поиск на Hugging Face' },
                { id: 'openrouter', label: 'Популярные (OpenRouter)' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setModelSource(s.id);
                    load('models', query, s.id);
                  }}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium ${
                    modelSource === s.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              load(group, query);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            {group === 'custom' ? (
              <>
                <Input
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://example.com/gpus.json"
                  className="flex-1 min-w-[240px] h-9 text-sm rounded-lg bg-white font-mono"
                />
                <select
                  value={customTarget}
                  onChange={(e) => setCustomTarget(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                  aria-label="Куда добавить"
                >
                  <option value="gpus">в GPU</option>
                  <option value="models">в Модели</option>
                </select>
              </>
            ) : (
              <div className="relative flex-1 min-w-[220px]">
                <Icon
                  icon="solar:magnifer-linear"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={meta.placeholder}
                  className="pl-9 h-9 text-sm rounded-lg bg-white"
                />
              </div>
            )}
            <Button
              type="submit"
              variant="outline"
              className="h-9 rounded-lg gap-1.5 bg-white"
              disabled={loading}
            >
              <Icon icon="solar:refresh-linear" className={loading ? 'animate-spin' : ''} />
              {group === 'custom' ? 'Загрузить' : 'Найти'}
            </Button>
          </form>
        </div>

        {/* Список */}
        <div className="min-h-[260px] flex flex-col gap-3">
          {!loading && items.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>
                Найдено <b className="text-slate-900">{items.length}</b>
              </span>
              <span>
                можно добавить <b className="text-emerald-700">{stats.fresh}</b>
              </span>
              {stats.present > 0 && <span>уже есть: {stats.present}</span>}
              {stats.partial > 0 && (
                <span className="inline-flex items-center gap-1">
                  неполных: {stats.partial}
                  <Hint>
                    В источнике нет нужных для расчёта полей. Такую позицию добавьте вручную со
                    значением из даташита.
                  </Hint>
                </span>
              )}
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Получаем данные…</div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          ) : group === 'custom' && !customUrl.trim() ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Вставьте ссылку на JSON и нажмите «Загрузить». Подойдёт выгрузка из вашей CMDB или
              прайс-листа.
            </div>
          ) : paged.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Ничего не найдено. Попробуйте другой запрос.
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {paged.map((item) => {
                const present = inCatalog(item);
                const partial = !present && item.missing?.length > 0;
                const can = selectable(item);
                const checked = selected.includes(item.uid);
                return (
                  <li key={item.uid}>
                    <label
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                        !can
                          ? 'border-slate-200 bg-slate-50/60 cursor-default'
                          : checked
                            ? 'border-slate-900 bg-white cursor-pointer'
                            : 'border-slate-200 bg-white hover:border-slate-300 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!can}
                        onChange={() => toggle(item.uid)}
                        className="size-4 accent-slate-900 shrink-0 disabled:opacity-30"
                      />
                      {item.category === 'gpus' ? (
                        <GpuVendorLogo
                          vendorOrName={`${item.payload.vendor || ''} ${item.payload.name}`}
                          size={30}
                        />
                      ) : (
                        <ModelLogo name={item.payload.model || item.payload.name} size={30} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-semibold text-sm ${can ? 'text-slate-900' : 'text-slate-500'}`}
                          >
                            {item.payload.name}
                          </span>
                          {present ? (
                            <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">
                              уже есть
                            </span>
                          ) : partial ? (
                            <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800">
                              {item.gated ? 'закрытая модель' : `нет: ${item.missing.join(', ')}`}
                            </span>
                          ) : (
                            <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                              новая
                            </span>
                          )}
                          {(item.evidence?.length > 0 || item.origin) && (
                            <Hint>
                              {item.evidence?.length
                                ? item.evidence.join(' · ')
                                : 'Открыть источник по ссылке справа.'}
                            </Hint>
                          )}
                        </div>
                        <div
                          className="text-xs text-slate-500 truncate mt-0.5 tabular-nums"
                          title={item.summary}
                        >
                          {item.summary}
                        </div>
                      </div>
                      {item.origin && (
                        <a
                          href={item.origin}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="size-8 rounded-lg grid place-items-center text-slate-400 hover:text-slate-900 hover:bg-slate-100 shrink-0"
                          aria-label="Открыть источник"
                          title="Открыть источник"
                        >
                          <Icon icon="solar:square-arrow-right-up-linear" />
                        </a>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          {items.length > pageSize && (
            <PaginationBar
              page={safePage}
              pageSize={pageSize}
              total={items.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              pageSizes={[5, 10, 20]}
            />
          )}
        </div>

        <DialogFooter className="sm:justify-between items-center pt-3 border-t border-slate-100">
          {!loading && selectableItems.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                setSelected(
                  selected.length === selectableItems.length
                    ? []
                    : selectableItems.map((i) => i.uid)
                )
              }
              className="text-sm text-slate-600 hover:text-slate-900 underline underline-offset-2"
            >
              {selected.length === selectableItems.length
                ? 'Снять выделение'
                : `Выбрать все новые (${selectableItems.length})`}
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
              disabled={selected.length === 0 || loading}
              onClick={handleImport}
            >
              {selected.length === 0
                ? 'Отметьте позиции'
                : `Добавить в ${targetLabel} · ${selected.length}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
