import { useEffect, useRef, useState } from 'react';
import { Network, ChevronDown, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { Stand, StandJobInput, AiModel, ClusterPlan, PipelineEstimate } from '@/api-types';
import { Button } from '@/components/ui/button';
import ModelPicker from '@/components/catalog/ModelPicker';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

function fmt(value: number, digits = 2) {
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

type Props = { stands: Stand[]; models: AiModel[]; onConnect: () => void; onCreated: () => void };

export default function ClusterDialog({ stands, models, onCreated, onConnect }: Props) {
  const params = new URLSearchParams(window.location.search);
  const initialCluster = useRef(params.get('cluster'));
  const [open, setOpen] = useState(params.has('cluster'));
  const [sourceName, setSourceName] = useState(params.get('cluster') ?? '');
  const [plan, setPlan] = useState<ClusterPlan>({
    name: '',
    nodes: [],
    bandwidthGbps: 100,
    latencyUs: 10,
  });
  const [modelId, setModelId] = useState(() => Number(params.get('model')) || 0);
  // Из результата подбора приходят TP, PP и нагрузка кластерного варианта
  const [tp, setTp] = useState(() => Number(params.get('tp')) || 1);
  const [wantedNodes] = useState(() => Number(params.get('pp')) || 0);
  const [load, setLoad] = useState({
    inputTokens: Number(params.get('input')) || 1024,
    outputTokens: Number(params.get('output')) || 256,
    concurrency: Number(params.get('concurrency')) || 8,
    requestRate: null,
  });
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<{
    key: string;
    value?: PipelineEstimate;
    error?: string;
  }>();
  const nodes = plan.nodes;
  const eligible = stands.filter(
    (s) =>
      !s.isSimulator &&
      !s.draft &&
      s.ssh?.enabled &&
      s.ssh.autoManage &&
      !s.ssh.isContainer &&
      s.ssh.hasKnownHostKey &&
      s.gpu
  );
  const availableIds = new Set(eligible.map((s) => s.id));
  const unavailable = nodes.filter((n) => !availableIds.has(n.standId));
  const head = stands.find((s) => s.id === nodes[0]?.standId);
  const gpuId = head?.gpu?.id;
  const ready =
    plan.name.trim() &&
    modelId &&
    gpuId &&
    nodes.length >= 2 &&
    !unavailable.length &&
    nodes.every((n) => n.address);
  const payload: StandJobInput = {
    calculationId: null,
    targetStandId: head?.id,
    clusterPlan: plan,
    variant: {
      model: { id: modelId },
      gpu: { id: gpuId ?? null },
      gpuCount: tp * nodes.length,
      tp,
      platform: null,
      weightsPrecision: 'BF16',
      kvPrecision: 'BF16',
    },
    load,
  };
  const key = open && ready ? JSON.stringify(payload) : '';
  const current = key && preview?.key === key ? preview : null;
  const estimate = current?.value;
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.previewCluster(JSON.parse(key), controller.signal).then(
        (value) => {
          if (!controller.signal.aborted) setPreview({ key, value });
        },
        (error) => {
          if (!controller.signal.aborted) setPreview({ key, error: getApiError(error).message });
        }
      );
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);
  async function submit() {
    if (!estimate?.fits || pending) return;
    setPending(true);
    try {
      const j = await api.createStandJob(payload);
      toast.success('Заявка №' + j.id + ' добавлена в очередь');
      onCreated();
      setOpen(false);
    } catch (error) {
      toast.error(getApiError(error).message);
    } finally {
      setPending(false);
    }
  }
  const [clusters, setClusters] = useState<ClusterPlan[]>([]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api.getClusters(controller.signal).then(
      (items) => {
        if (controller.signal.aborted) return;
        setClusters(items);
        const selected = items.find((c) => c.name === initialCluster.current);
        if (selected) setPlan(selected);
        initialCluster.current = null;
      },
      (error) => {
        if (!controller.signal.aborted) toast.error(getApiError(error).message);
      }
    );
    return () => controller.abort();
  }, [open]);
  const [query, setQuery] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  function filterServers(value = '', selected = false) {
    setQuery(value);
    setSelectedOnly(selected);
    listRef.current?.scrollTo(0, 0);
  }
  const term = query.trim().toLowerCase();
  const visibleServers = eligible.filter((stand) => {
    const node = nodes.find((n) => n.standId === stand.id);
    return (
      (!selectedOnly || node) &&
      [stand.name, stand.gpu?.name, node?.address].some((value) =>
        value?.toLowerCase().includes(term)
      )
    );
  });
  const compatible = eligible.filter((s) => s.gpuCount >= tp && (!gpuId || s.gpu?.id === gpuId));
  const hasPair = compatible.some((s) =>
    compatible.some((other) => other.id !== s.id && other.gpu?.id === s.gpu?.id)
  );
  const missing = unavailable.length
    ? 'Проверьте состав кластера.'
    : !hasPair
      ? eligible.length < 2
        ? 'Для кластера нужен ещё один сервер с такой же моделью GPU.'
        : 'Для выбранного TP нужны два сервера с одинаковыми GPU и достаточным числом карт.'
      : nodes.length < 2
        ? 'Выберите минимум два сервера.'
        : nodes.some((n) => !n.address)
          ? 'Укажите внутренний IP каждого выбранного сервера.'
          : !modelId
            ? 'Выберите модель.'
            : !plan.name.trim()
              ? 'Введите название кластера.'
              : '';
  const excluded = stands.filter((s) => !availableIds.has(s.id) && !s.isSimulator);
  function reason(s: Stand) {
    if (!s.ssh?.enabled) return 'Подключите по SSH';
    if (s.ssh.isContainer) return 'Нужен SSH-доступ к серверу с Docker';
    if (!s.ssh.hasKnownHostKey) return 'Сверьте отпечаток ключа сервера при подключении';
    if (!s.ssh.autoManage) return 'Включите «Сервис сам готовит стенд»';
    if (!s.gpu) return 'Укажите GPU';
    return 'Завершите подключение';
  }
  async function pickCluster() {
    setPending(true);
    try {
      const choices = [];
      for (const cluster of clusters) {
        const available = cluster.nodes
          .flatMap((node) => {
            const stand = eligible.find((s) => s.id === node.standId);
            if (
              !stand?.gpu ||
              stand.cleanupRequired ||
              stand.runningJobsCount ||
              stand.gpuBusyReason
            )
              return [];
            const ready =
              stand.status === 'ONLINE' &&
              stand.acceptingJobs &&
              stand.availableExecutors?.includes('SSH');
            if (!ready && cluster.name !== sourceName) return [];
            return [{ node, stand, ready }];
          })
          .sort(
            (a, b) =>
              Number(Boolean(b.ready)) - Number(Boolean(a.ready)) ||
              b.stand.gpuCount - a.stand.gpuCount
          );
        for (let pp = 2; pp <= available.length; pp++) {
          const group = available.slice(0, pp);
          const first = group[0].stand;
          const subset = { ...cluster, nodes: group.map((m) => m.node) };
          const candidate = {
            ...payload,
            clusterPlan: subset,
            targetStandId: first.id,
            variant: { ...payload.variant, gpu: { id: first.gpu!.id }, tp: 1, gpuCount: pp },
          };
          try {
            const estimate = await api.previewCluster(candidate, new AbortController().signal);
            if (estimate.suggestedTp)
              choices.push({
                cluster: subset,
                tp: estimate.suggestedTp,
                cards: estimate.suggestedTp * pp,
                network: estimate.decodeNetworkMs,
                waiting: group.some((m) => !m.ready),
              });
          } catch (error) {
            if (getApiError(error).status !== 400) throw error;
          }
        }
      }
      const best = choices.sort(
        (a, b) =>
          Number(a.waiting) - Number(b.waiting) || a.cards - b.cards || a.network - b.network
      )[0];
      if (!best) {
        toast.error('Среди сохранённых кластеров нет свободного состава под эту нагрузку');
        return;
      }
      const source = clusters.find((c) => c.name === best.cluster.name);
      setSourceName(best.cluster.name);
      const reduced = source && source.nodes.length > best.cluster.nodes.length;
      filterServers('', true);
      setPlan(
        reduced
          ? {
              ...best.cluster,
              name: best.cluster.name.slice(0, 64) + ' · PP ' + best.cluster.nodes.length,
            }
          : best.cluster
      );
      setTp(best.tp);
      toast.success(
        best.waiting
          ? 'Состав рассчитан. Запуск возможен, когда все узлы будут готовы.'
          : 'Выбран свободный состав с минимальным числом GPU. При равенстве учтена задержка сети.'
      );
    } catch (error) {
      toast.error(getApiError(error).message);
    } finally {
      setPending(false);
    }
  }
  const selectClass = 'bg-background border rounded-lg h-10 w-full px-3 text-sm';
  const numberField = (
    label: string,
    value: number,
    set: (n: number) => void,
    min = 1,
    step: number | 'any' = 1
  ) => (
    <label className="grid gap-1">
      {label}
      <Input
        type="number"
        min={min}
        step={step}
        value={value || (min === 0 ? 0 : '')}
        onChange={(e) => set(Number(e.target.value))}
      />
    </label>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!pending) setOpen(v);
      }}
    >
      <Button
        variant="outline"
        onClick={() => {
          filterServers();
          setOpen(true);
        }}
      >
        <Network />
        Кластер
      </Button>
      <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Тест на кластере</DialogTitle>
          <DialogDescription>
            Одна модель на нескольких серверах · vLLM · NVIDIA · BF16
          </DialogDescription>
        </DialogHeader>
        <details className="rounded-xl border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">
            Как работает кластер и очередь
          </summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 leading-5">
            <li>
              <strong className="text-foreground">Автосборка и отвязка:</strong> воркер сам заходит
              по SSH на все выбранные узлы, поднимает общий <code>vllm serve</code> (TP на узле × PP
              по узлам, узел №1 — головной), а после завершения теста сам удаляет контейнеры и
              освобождает GPU.
            </li>
            <li>
              <strong className="text-foreground">Что нужно заранее:</strong> от 2 SSH-серверов с
              Docker, одинаковыми NVIDIA GPU (не меньше TP карт), включённым «Сервис сам готовит
              стенд», закреплённым SSH-отпечатком и приватными IP в одной сети (открыт порт{' '}
              <code>29501</code> и трафик NCCL/Gloo).
            </li>
            <li>
              <strong className="text-foreground">Очередь:</strong> заявка ждёт, пока все серверы
              кластера свободны и на связи; при старте все узлы резервируются одновременно
              (одиночные тесты на них не запускаются, пока кластерный тест не завершится).
            </li>
          </ul>
        </details>
        <div className="grid gap-4 text-sm">
          {clusters.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Состав кластера"
                className={selectClass}
                value={sourceName}
                onChange={(e) => {
                  filterServers();
                  const selected = clusters.find((c) => c.name === e.target.value);
                  if (!selected) {
                    setSourceName('');
                    setPlan({ ...plan, name: '', nodes: [] });
                  }
                  if (selected) {
                    setSourceName(selected.name);
                    setPlan(selected);
                    setTp(1);
                  }
                }}
              >
                <option value="">Новый кластер</option>
                {clusters.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} · PP {c.nodes.length}
                  </option>
                ))}
              </select>
              <Button variant="outline" disabled={!modelId || pending} onClick={pickCluster}>
                Автоподбор
              </Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              Название кластера
              <Input
                placeholder="Например, Лаборатория"
                maxLength={80}
                value={plan.name}
                onChange={(e) => setPlan({ ...plan, name: e.target.value })}
              />
            </label>
            <div className="grid gap-1">
              <span>Модель</span>
              {/* Поиск по каталогу, как в обычном тесте: в длинном списке модель не найти */}
              <ModelPicker
                id="cluster-model"
                models={models.filter((m) => m.hfId)}
                value={modelId || null}
                onChange={(id) => setModelId(id ?? 0)}
              />
            </div>
          </div>
          <section className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold flex items-center gap-1.5">
                Серверы
                <InfoHint label="Как подключить сервер к кластеру">
                  Для SSH можно указать внешний IP. Здесь нужен IP из закрытой сети для обмена
                  данными между серверами. Головной узел можно сменить в списке. Подключите сервер
                  по SSH и включите «Сервис сам готовит стенд». Сервис запустит vLLM в Docker.
                  Сверьте отпечаток SSH-ключа сервера с данными провайдера и при совпадении нажмите
                  «Доверять и продолжить».
                </InfoHint>
              </h3>
              <Button
                size="sm"
                variant="ghost"
                className="text-primary"
                onClick={() => {
                  setOpen(false);
                  onConnect();
                }}
              >
                <Plus />
                Подключить стенд
              </Button>
            </div>
            {!!unavailable.length && (
              <div role="alert" className="rounded-lg border border-amber-300 p-3 text-xs">
                <p>
                  Недоступны в составе кластера –{' '}
                  {unavailable
                    .map(
                      (n) => stands.find((s) => s.id === n.standId)?.name ?? 'стенд №' + n.standId
                    )
                    .join(', ')}
                </p>
                {unavailable.includes(nodes[0]) && (
                  <p>После удаления головным станет первый оставшийся сервер.</p>
                )}
                <Button
                  type="button"
                  className="mt-2"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    filterServers();
                    setPlan({ ...plan, nodes: nodes.filter((n) => availableIds.has(n.standId)) });
                  }}
                >
                  Убрать недоступные
                </Button>
              </div>
            )}
            {(eligible.length > 4 || query || selectedOnly) && (
              <div className="flex flex-wrap gap-2 items-center">
                <Input
                  type="search"
                  className="h-9 min-w-40 flex-1"
                  aria-label="Поиск сервера"
                  placeholder="Название или GPU"
                  value={query}
                  onChange={(e) => filterServers(e.target.value, selectedOnly)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-pressed={selectedOnly}
                  className="aria-pressed:border-primary aria-pressed:text-primary"
                  onClick={() => filterServers('', !selectedOnly)}
                >
                  Только выбранные ({nodes.length})
                </Button>
              </div>
            )}
            <div
              ref={listRef}
              role="group"
              aria-label="Серверы кластера"
              className="divide-y max-h-[clamp(10rem,32vh,15.5rem)] overflow-y-auto rounded-xl border"
            >
              {!visibleServers.length && (query || selectedOnly) && (
                <div className="flex items-center justify-between px-3 py-2 text-muted-foreground">
                  {selectedOnly && !nodes.length ? 'Серверы не выбраны' : 'Ничего не найдено'}
                  <Button size="sm" variant="ghost" onClick={() => filterServers()}>
                    Показать все
                  </Button>
                </div>
              )}
              {visibleServers.map((s) => {
                const node = nodes.find((n) => n.standId === s.id);
                return (
                  <div
                    key={s.id}
                    className={
                      'flex items-center justify-between gap-3 flex-wrap px-4 py-3 ' +
                      (node ? 'bg-primary/5' : '')
                    }
                  >
                    <label className="flex min-w-0 break-all gap-2 items-center">
                      <input
                        type="checkbox"
                        className="size-4 shrink-0 accent-primary"
                        checked={!!node}
                        disabled={
                          !node &&
                          ((!!gpuId && s.gpu?.id !== gpuId) ||
                            s.gpuCount < tp ||
                            nodes.length >= 16)
                        }
                        onChange={() =>
                          setPlan({
                            ...plan,
                            nodes: node
                              ? nodes.filter((n) => n !== node)
                              : [...nodes, { standId: s.id, address: '' }],
                          })
                        }
                      />
                      <span>
                        {s.name}

                        <small className="block text-muted-foreground">
                          {s.gpuCount} × {s.gpu?.name} ·{' '}
                          {s.cleanupRequired
                            ? 'ожидает очистки'
                            : s.runningJobsCount
                              ? 'занят'
                              : !s.acceptingJobs
                                ? 'на паузе'
                                : s.status === 'ONLINE'
                                  ? 'на связи'
                                  : s.status === 'CONNECTING'
                                    ? 'подключается'
                                    : 'нет связи'}
                        </small>
                      </span>
                    </label>
                    {node && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="text-xs text-primary hover:underline disabled:no-underline disabled:text-muted-foreground"
                          disabled={node === nodes[0]}
                          onClick={() =>
                            setPlan({ ...plan, nodes: [node, ...nodes.filter((n) => n !== node)] })
                          }
                        >
                          {node === nodes[0] ? 'Головной' : 'Сделать головным'}
                        </button>
                        <Input
                          className="w-36 h-9 bg-background text-foreground"
                          aria-label={'Приватный IP ' + s.name}
                          value={node.address}
                          placeholder="10.0.0.1"
                          onChange={(e) =>
                            setPlan({
                              ...plan,
                              nodes: nodes.map((n) =>
                                n === node ? { ...node, address: e.target.value.trim() } : n
                              ),
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                );
              })}
              {!hasPair && (
                <p className="bg-muted/50 px-4 py-3 text-muted-foreground text-sm">
                  {eligible.length === 0
                    ? 'Подключите два SSH-сервера с одинаковыми GPU в одной приватной сети.'
                    : missing}
                </p>
              )}
            </div>
            {excluded.length > 0 && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  Почему другие стенды недоступны ({excluded.length})
                </summary>
                <div className="max-h-32 overflow-y-auto">
                  {excluded.map((s) => (
                    <p key={s.id} className="mt-1">
                      {s.name} – {reason(s)}
                    </p>
                  ))}
                </div>
              </details>
            )}
            {nodes.some((n) => stands.some((s) => s.id === n.standId && !s.acceptingJobs)) && (
              <p className="text-xs text-muted-foreground">
                Запуск после снятия паузы со всех серверов.
              </p>
            )}
          </section>
          <div className="grid gap-2">
            <h3 className="font-semibold">Нагрузка</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {numberField('Запрос, токенов', load.inputTokens, (n) =>
                setLoad({ ...load, inputTokens: n })
              )}
              {numberField('Ответ, токенов', load.outputTokens, (n) =>
                setLoad({ ...load, outputTokens: n })
              )}
              {numberField('Параллельность', load.concurrency, (n) =>
                setLoad({ ...load, concurrency: n })
              )}
            </div>
          </div>
          <details className="group border-t">
            <summary className="flex gap-2 items-center cursor-pointer list-none text-sm rounded-md py-3 focus-visible:outline-offset-2">
              <span className="font-medium">GPU и сеть</span>
              <span className="ml-auto text-xs text-muted-foreground group-open:hidden">
                {tp} GPU на сервер · {plan.bandwidthGbps} Гбит/с · {plan.latencyUs} мкс
              </span>
              <ChevronDown className="size-4 group-open:ml-auto group-open:rotate-180" />
            </summary>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {numberField('GPU на узел (TP)', tp, setTp)}
              {numberField(
                'Между узлами, Гбит/с',
                plan.bandwidthGbps,
                (n) => setPlan({ ...plan, bandwidthGbps: n }),
                0.1,
                'any'
              )}
              {numberField(
                'В одну сторону, мкс',
                plan.latencyUs,
                (n) => setPlan({ ...plan, latencyUs: n }),
                0
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Скорость и задержка связи между серверами нужны только для оценки. Если не знаете их,
              оставьте исходные значения.
            </p>
          </details>
          {(key || hasPair) && (
            <div aria-live="polite">
              {estimate ? (
                <section className="rounded-xl border bg-muted/30 p-4 grid gap-3 tabular-nums">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-1.5">
                      <strong>{nodes.length * tp} GPU на экземпляр</strong>
                      <InfoHint label="Как распределяется модель">
                        TP – число GPU на сервере. PP – число серверов, между которыми распределены
                        слои модели. На каждом сервере нужен диск под все веса. Сервис зарезервирует
                        узлы вместе, заменит свой запущенный движок и освободит карты после теста.
                      </InfoHint>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      TP {tp} × PP {nodes.length}
                      {wantedNodes > 0 && wantedNodes !== nodes.length
                        ? ' · в подборе PP ' + wantedNodes
                        : ''}
                    </span>
                  </div>
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <span className="text-muted-foreground text-xs flex items-center gap-1">
                        Память на GPU
                        <InfoHint label="Как рассчитана память">
                          Оценка для самой загруженной карты. Под веса заложен запас 20%. Для модели
                          и KV-кэша доступно 90% памяти GPU.
                        </InfoHint>
                      </span>
                      <span className={estimate.fits ? '' : 'text-destructive'}>
                        <strong>{fmt(estimate.weightsGb + estimate.kvGb)}</strong> из{' '}
                        {fmt(estimate.availableGb)} ГБ
                      </span>
                    </div>
                    <div
                      className="flex h-2 rounded-full bg-muted overflow-hidden"
                      aria-hidden="true"
                    >
                      <div
                        className="bg-blue-600 shrink-0"
                        style={{ width: (100 * estimate.weightsGb) / estimate.availableGb + '%' }}
                      />
                      <div
                        className="bg-cyan-500 shrink-0"
                        style={{ width: (100 * estimate.kvGb) / estimate.availableGb + '%' }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-blue-600" />
                        Веса {fmt(estimate.weightsGb)} ГБ
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-cyan-500" />
                        KV-кэш {fmt(estimate.kvGb)} ГБ
                      </span>
                      {!estimate.fits && (
                        <span className="text-destructive">
                          Не хватает{' '}
                          {fmt(estimate.weightsGb + estimate.kvGb - estimate.availableGb)} ГБ
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-x-5 gap-y-1 items-center flex-wrap border-t pt-3 text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      Оценка передачи
                      <InfoHint label="Оценка задержки сети">
                        Расчёт по заданным параметрам сети. Показывает время передачи данных между
                        серверами при обработке запроса и генерации каждого следующего токена.
                      </InfoHint>
                    </span>
                    <span className="sm:ml-auto">
                      На входе <b>{fmt(estimate.prefillNetworkMs)} мс</b>
                    </span>
                    <span>
                      На токен <b>{fmt(estimate.decodeNetworkMs, 3)} мс</b>
                    </span>
                  </div>
                  {estimate.suggestedTp && estimate.suggestedTp !== tp ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTp(estimate.suggestedTp!)}
                    >
                      Применить минимальный TP {estimate.suggestedTp}
                    </Button>
                  ) : (
                    !estimate.fits && (
                      <span className="text-xs text-destructive">
                        Добавьте сервер или снизьте нагрузку.
                      </span>
                    )
                  )}
                </section>
              ) : (
                <p
                  className={current?.error ? 'text-destructive' : 'text-muted-foreground text-xs'}
                >
                  {current?.error || (key ? 'Проверяем конфигурацию…' : missing)}
                </p>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            Закрыть
          </Button>
          <Button disabled={pending || !estimate?.fits} onClick={submit}>
            Поставить в очередь
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
