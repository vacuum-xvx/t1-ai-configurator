// Экран «Новый расчёт»:
// - Крупный, просторный мастер выбора по шагам (ширина 860px, пагинация моделей вместо узкого скролла)
// - Приоритет — чистый и понятный интерфейс: никаких длинных подстрочников на экране, все детали раскрываются при наведении на ?
// - Переключатель на классическую форму со всеми полями («Все поля»)
import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Choice, NumberField, Segmented } from '../components/Fields';
import { Switch } from '../components/Switch';
import { Hint } from '../components/Hint';
import { ModelLogo } from '../components/ModelLogo';
import { PaginationBar } from '../components/PaginationBar';
import { useMockup } from '../store/MockupContext';
import { parseIntClean, parseRuFloat, WEIGHT_BYTES } from '../engine';
import { go } from '../useHashRoute';
import { num } from '../format';
import { terms } from '../data/terms';
import { kvPrecisions, manualFields, precisions } from '../data/select';

// Пресеты нагрузки и SLA. У каждого — источник:
//   standard — порог из открытого стандарта (MLPerf Inference, loadgen/mlperf.conf, p99);
//   stand    — профиль, который реально гоняет стенд Т1;
//   team     — оценка команды, проверять на стенде.
// Сверено 04.12.2026: github.com/mlcommons/inference/blob/master/loadgen/mlperf.conf,
// github.com/mlcommons/inference_policies (inference_rules.adoc, п. 4.1.1), docs.vllm.ai (vllm bench serve).
const SOURCE_CHIP = {
  standard: { label: 'MLPerf', cls: 'bg-sky-50 text-sky-800' },
  stand: { label: 'стенд Т1', cls: 'bg-emerald-50 text-emerald-800' },
  team: { label: 'оценка', cls: 'bg-slate-100 text-slate-600' },
};

const WORKLOAD_PRESETS = [
  {
    id: 'presale-base',
    name: 'Корпоративный ассистент',
    source: 'team',
    hint: 'Типовой запрос к корпоративному ассистенту: длинный вопрос с контекстом, ответ до 500 токенов. Длины — оценка команды, их же берём для примера в контракте стенда (docs/stand-api.md). Проверить — заявкой на тест.',
    spec: '10 RPS · 100 сессий · 2 000 / 500 ток.',
    rps: 10,
    sessions: 100,
    tokensIn: 2000,
    tokensOut: 500,
  },
  {
    id: 'chat',
    name: 'Диалоговый чат',
    source: 'team',
    hint: 'Короткие реплики в чате. Длины — оценка команды. Чтобы проверить на реальных диалогах, на стенде запустите vllm bench serve --dataset-name sharegpt: длины возьмутся из датасета ShareGPT.',
    spec: '10 RPS · 64 сессии · 512 / 256 ток.',
    rps: 10,
    sessions: 64,
    tokensIn: 512,
    tokensOut: 256,
  },
  {
    id: 'rag',
    name: 'Поиск по документам (RAG)',
    source: 'team',
    hint: 'Оценка команды: 8 найденных фрагментов по ~512 ток. в запросе и короткий ответ. В MLPerf есть RAG-тест (E2E-RAG на FRAMES), но только в режиме Offline и без порогов задержки — для расчёта нагрузки он не подходит.',
    spec: '8 RPS · 64 сессии · 4 096 / 512 ток.',
    rps: 8,
    sessions: 64,
    tokensIn: 4096,
    tokensOut: 512,
  },
  {
    id: 'reasoning',
    name: 'Код и рассуждения',
    source: 'team',
    hint: 'Оценка команды: короткая задача и длинный ответ. У рассуждающих моделей (DeepSeek-R1, Qwen3 с thinking) ответ бывает в разы длиннее 2 048 ток. — замерьте на стенде своей моделью.',
    spec: '5 RPS · 32 сессии · 1 024 / 2 048 ток.',
    rps: 5,
    sessions: 32,
    tokensIn: 1024,
    tokensOut: 2048,
  },
];

const SLA_PRESETS = [
  {
    id: 'mlperf-interactive',
    name: 'Живой чат',
    source: 'standard',
    hint: 'MLPerf Inference, Llama 2 70B Interactive, p99: TTFT ≤ 450 мс, TPOT ≤ 40 мс. На стенде: vllm bench serve --goodput ttft:450 tpot:40.',
    spec: 'TTFT ≤ 450 мс · TPOT ≤ 40 мс',
    ttft: 450,
    tpot: 40,
  },
  {
    id: 'corp',
    name: 'Корпоративный ассистент',
    source: 'team',
    hint: 'Порог команды для пресейла: чуть мягче MLPerf Interactive (450 / 40). Ответ печатается быстрее, чем читает человек (~20 ток/с).',
    spec: 'TTFT ≤ 500 мс · TPOT ≤ 50 мс',
    ttft: 500,
    tpot: 50,
  },
  {
    id: 'mlperf-server',
    name: 'Сервис без спешки',
    source: 'standard',
    hint: 'MLPerf Inference, Llama 2 70B Server, p99: TTFT ≤ 2 000 мс, TPOT ≤ 200 мс. Подходит для фоновых задач: письма, отчёты, разметка.',
    spec: 'TTFT ≤ 2 000 мс · TPOT ≤ 200 мс',
    ttft: 2000,
    tpot: 200,
  },
  {
    id: 'mlperf-reasoning',
    name: 'Рассуждающие модели',
    source: 'standard',
    hint: 'MLPerf Inference, DeepSeek-R1 Server, p99: TTFT ≤ 2 000 мс, TPOT ≤ 80 мс. Ответы длинные, поэтому TPOT строже, чем у обычного сервера.',
    spec: 'TTFT ≤ 2 000 мс · TPOT ≤ 80 мс',
    ttft: 2000,
    tpot: 80,
  },
];

function SourceChip({ kind }) {
  const c = SOURCE_CHIP[kind];
  if (!c) return null;
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${c.cls}`}>{c.label}</span>;
}

const STEP_TITLES = [
  { id: 1, title: 'Модель и точность' },
  { id: 2, title: 'Профиль нагрузки' },
  { id: 3, title: 'Требования SLA' },
];

function StepIndicator({ step, onStep }) {
  return (
    <div className="flex items-center w-full mb-6" role="tablist" aria-label="Этапы расчёта">
      {STEP_TITLES.map((item, idx) => {
        const active = step === item.id;
        const passed = step > item.id;
        return (
          <div key={item.id} className="contents">
            <button
              type="button"
              onClick={() => onStep(item.id)}
              aria-current={active ? 'step' : undefined}
              className="inline-flex items-center gap-2.5 group shrink-0 text-left"
            >
              <span
                className={`size-9 rounded-xl text-sm font-bold tabular grid place-items-center transition-colors border ${
                  active
                    ? 'border-foreground bg-foreground text-background'
                    : passed
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-border bg-background text-muted-foreground group-hover:border-foreground/50'
                }`}
              >
                {passed ? <Icon icon="solar:check-read-linear" className="text-base" /> : item.id}
              </span>
              <span
                className={`hidden sm:inline text-sm transition-colors ${
                  active
                    ? 'font-bold text-foreground'
                    : passed
                      ? 'font-medium text-foreground'
                      : 'font-medium text-muted-foreground group-hover:text-foreground'
                }`}
              >
                {item.title}
              </span>
            </button>
            {idx < 2 && (
              <div className="flex-1 h-px mx-4 bg-border">
                <div
                  className="h-full bg-foreground transition-all duration-200"
                  style={{ width: step > item.id ? '100%' : '0%' }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const ANY = 'Любые из каталога';

export default function SelectScreen() {
  const { catalogData, calcParams, setCalcParams, runCalculation } = useMockup();

  // Пришли из избранного («Рассчитать»): модель выбрана — начинаем со 2-го шага
  const [pinned] = useState(() => calcParams.prefill || null);
  useEffect(() => {
    if (calcParams.prefill) setCalcParams((p) => ({ ...p, prefill: null }));
  }, [calcParams.prefill, setCalcParams]);

  const [viewMode, setViewMode] = useState('wizard');
  const [step, setStep] = useState(() => (calcParams.prefill === 'models' ? 2 : 1));
  const [modelQuery, setModelQuery] = useState('');
  const [modelPage, setModelPage] = useState(1);
  const modelPageSize = 6;
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);

  const [model, setModel] = useState(calcParams.model);
  const [weights, setWeights] = useState(calcParams.weights);
  const [kv, setKv] = useState(calcParams.kv);
  const [workloadPreset, setWorkloadPreset] = useState('presale-base');
  const [slaPreset, setSlaPreset] = useState('corp');

  const [rps, setRps] = useState(calcParams.rps);
  const [sessions, setSessions] = useState(calcParams.sessions);
  const [tokensIn, setTokensIn] = useState(calcParams.tokensIn);
  const [tokensOut, setTokensOut] = useState(calcParams.tokensOut);
  const [ttft, setTtft] = useState(calcParams.ttft);
  const [tpot, setTpot] = useState(calcParams.tpot);

  const [batch, setBatch] = useState(calcParams.batch);
  const [batchValue, setBatchValue] = useState(calcParams.batchValue);
  const [rpsMargin, setRpsMargin] = useState(calcParams.rpsMargin);
  const [reserve, setReserve] = useState(calcParams.reserve);
  const [rackLimit, setRackLimit] = useState(calcParams.rackLimit);
  const [gpu, setGpu] = useState(calcParams.gpu);
  const [platform, setPlatform] = useState(calcParams.platform);
  const [manualSpec, setManualSpec] = useState({
    n: 70.6,
    nAct: 70.6,
    layers: 80,
    kvHeads: 8,
    headDim: 128,
    context: 128000,
  });

  const isManualModel = model === 'Ввести вручную';
  const selectedModelRow = catalogData.models.find((m) => m.name === model);
  const maxContext = isManualModel
    ? manualSpec.context
    : parseIntClean(selectedModelRow?.context, 128000);
  const modelParamsB = isManualModel ? manualSpec.n : parseRuFloat(selectedModelRow?.n, 70.6);

  const usedTokens = Number(tokensIn || 0) + Number(tokensOut || 0);
  const weightsGb = Math.round(modelParamsB * (WEIGHT_BYTES[weights] ?? 2) * 1.2);

  const issues = [
    usedTokens > maxContext && {
      level: 'warn',
      text: `Сумма запрос + ответ (${num(usedTokens)}) превышает контекст модели (${num(maxContext)} ток.)`,
    },
    (rackLimit < 6 || rackLimit > 25) && {
      level: 'error',
      text: 'Допустимый лимит стойки — от 6 до 25 кВт',
    },
    isManualModel &&
      manualSpec.nAct > manualSpec.n && {
        level: 'error',
        text: 'Активных параметров не может быть больше общего числа параметров',
      },
  ].filter(Boolean);

  const blocked = issues.some((i) => i.level === 'error');

  // Все модели + пункт ручной архитектуры в едином аккуратном пагинированном списке
  const allModelCards = [
    ...catalogData.models.map((m) => ({ ...m, isCustom: false })),
    {
      name: 'Ввести вручную',
      displayTitle: 'Своя архитектура',
      isCustom: true,
    },
  ];

  const filteredModels = allModelCards.filter((m) =>
    (m.displayTitle || m.name).toLowerCase().includes(modelQuery.trim().toLowerCase())
  );
  const safeModelPage = Math.min(
    modelPage,
    Math.max(1, Math.ceil(filteredModels.length / modelPageSize))
  );
  const pagedModels = filteredModels.slice(
    (safeModelPage - 1) * modelPageSize,
    safeModelPage * modelPageSize
  );

  const submitCalculation = (e) => {
    e?.preventDefault();
    if (blocked) return;
    runCalculation({
      model,
      weights,
      kv,
      rps,
      sessions,
      tokensIn,
      tokensOut,
      ttft,
      tpot,
      batch,
      batchValue,
      rpsMargin,
      reserve,
      rackLimit,
      gpu,
      platform,
      manualN: manualSpec.n,
      manualNAct: manualSpec.nAct,
      manualLayers: manualSpec.layers,
      manualKvHeads: manualSpec.kvHeads,
      manualHeadDim: manualSpec.headDim,
      manualContext: manualSpec.context,
    });
    go('result');
  };

  const selectedGpuRow =
    gpu !== 'Любые из каталога' ? catalogData.gpus.find((g) => g.name === gpu) : null;
  const selectedPlatformRow =
    platform !== 'Любые из каталога'
      ? catalogData.platforms.find((p) => p.name === platform)
      : null;

  const handleGpuChange = (nextGpu) => {
    setGpu(nextGpu);
    if (nextGpu !== 'Любые из каталога' && platform !== 'Любые из каталога') {
      const gRow = catalogData.gpus.find((g) => g.name === nextGpu);
      const pRow = catalogData.platforms.find((p) => p.name === platform);
      if (gRow && pRow && gRow.form && pRow.form && gRow.form !== pRow.form) {
        setPlatform('Любые из каталога');
      }
    }
  };

  const handlePlatformChange = (nextPlat) => {
    setPlatform(nextPlat);
    if (nextPlat !== 'Любые из каталога' && gpu !== 'Любые из каталога') {
      const pRow = catalogData.platforms.find((p) => p.name === nextPlat);
      const gRow = catalogData.gpus.find((g) => g.name === gpu);
      if (gRow && pRow && gRow.form && pRow.form && gRow.form !== pRow.form) {
        setGpu('Любые из каталога');
      }
    }
  };

  // Сначала доступные GPU (есть совместимая платформа, цена и хватает памяти на 8 картах), ниже — недоступные
  const sortedGpuItems = catalogData.gpus
    .map((g) => {
      const hasAnyPlat = catalogData.platforms.some((p) => !p.form || p.form === g.form);
      const formMismatch = Boolean(
        selectedPlatformRow?.form && g.form && g.form !== selectedPlatformRow.form
      );
      const fitsMaxTp = Number(g.memory || 0) * 8 * 0.9 >= weightsGb;
      const fullyReady = hasAnyPlat && Boolean(g.price) && fitsMaxTp && !formMismatch;
      const rank = formMismatch ? 3 : !hasAnyPlat || !g.price ? 2 : !fitsMaxTp ? 1 : 0;
      const note = formMismatch
        ? `${g.form} (не под ${selectedPlatformRow.form})`
        : !hasAnyPlat
          ? `${g.memory} ГБ · нет платформы ${g.form}`
          : !fitsMaxTp
            ? `${g.memory} ГБ · мало VRAM для ${weights.toUpperCase()}`
            : `${g.memory} ГБ · ${g.form}`;
      return {
        value: g.name,
        note,
        disabled: formMismatch || !hasAnyPlat,
        rank,
        fullyReady,
      };
    })
    .sort((a, b) => a.rank - b.rank);

  const gpuChoiceList = ['Любые из каталога', ...sortedGpuItems];

  const platformChoiceList = [
    'Любые из каталога',
    ...catalogData.platforms
      .map((p) => {
        const incompatible = Boolean(
          selectedGpuRow?.form && p.form && p.form !== selectedGpuRow.form
        );
        return {
          value: p.name,
          note: incompatible ? `${p.form} (не под ${selectedGpuRow.form})` : p.form || '',
          disabled: incompatible,
        };
      })
      .sort((a, b) => Number(a.disabled) - Number(b.disabled)),
  ];

  return (
    <div className="mockup-fade-up max-w-[1060px] mx-auto">
      <div className="flex items-center justify-end mb-4">
        <div className="inline-flex items-center bg-muted p-[3px] rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setViewMode('wizard')}
            className={`px-3 py-1 rounded-md font-medium transition-colors ${
              viewMode === 'wizard'
                ? 'bg-background text-foreground font-semibold shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            По шагам
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1 rounded-md font-medium transition-colors ${
              viewMode === 'cards'
                ? 'bg-background text-foreground font-semibold shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Все поля
          </button>
        </div>
      </div>

      {(pinned === 'models' || gpu !== ANY || platform !== ANY) && (
        <div className="max-w-[860px] w-full mx-auto mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-2.5 text-sm">
          <Icon icon="solar:pin-linear" className="text-sky-700" />
          <span className="text-slate-600">{pinned ? 'Из избранного:' : 'Выбрано:'}</span>
          {[
            pinned === 'models' && { label: 'Модель', value: model, edit: () => setStep(1) },
            gpu !== ANY && {
              label: 'GPU',
              value: gpu,
              edit: () => setStep(3),
              clear: () => setGpu(ANY),
            },
            platform !== ANY && {
              label: 'Платформа',
              value: platform,
              edit: () => setStep(3),
              clear: () => setPlatform(ANY),
            },
          ]
            .filter(Boolean)
            .map((c) => (
              <span
                key={c.label}
                className="inline-flex items-center gap-1 rounded-lg bg-white border border-sky-200 pl-2.5 pr-1 h-7"
              >
                <button type="button" onClick={c.edit} className="hover:underline" title="Изменить">
                  <span className="text-slate-500">{c.label}</span>{' '}
                  <b className="font-semibold">{c.value}</b>
                </button>
                {c.clear ? (
                  <button
                    type="button"
                    onClick={c.clear}
                    className="size-5 grid place-items-center rounded text-slate-400 hover:text-slate-900"
                    aria-label={`Убрать: ${c.value}`}
                  >
                    ×
                  </button>
                ) : (
                  <span className="w-1" />
                )}
              </span>
            ))}
        </div>
      )}

      {viewMode === 'wizard' ? (
        /* Просторный мастер выбора (860px) с чистой сеткой и тултипами по наведению */
        <div className="max-w-[860px] mx-auto">
          <StepIndicator step={step} onStep={setStep} />

          <div
            key={step}
            className="mockup-fade-up rounded-2xl border border-slate-200 bg-white p-7"
          >
            {step === 1 && (
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[240px]">
                    <Icon
                      icon="solar:magnifer-linear"
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      placeholder="Поиск модели (Llama, DeepSeek, Qwen, Mistral, Gemma…)"
                      value={modelQuery}
                      onChange={(e) => {
                        setModelQuery(e.target.value);
                        setModelPage(1);
                      }}
                      className="pl-10 h-10 text-sm rounded-xl focus-visible:ring-0 focus-visible:border-foreground"
                    />
                  </div>
                </div>

                {/* Чистая сетка моделей в 2 колонки с пагинацией — без мелких подстрочников, детали в ? */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {pagedModels.map((m) => {
                    const active = model === m.name;
                    const isMoe = !m.isCustom && m.n !== m.nAct;
                    return (
                      <div
                        key={m.name}
                        role="button"
                        tabIndex={0}
                        onClick={() => setModel(m.name)}
                        onKeyDown={(e) => e.key === 'Enter' && setModel(m.name)}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 cursor-pointer bg-background transition-colors ${
                          active
                            ? 'border-foreground'
                            : 'border-slate-200 hover:border-foreground/40'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <ModelLogo name={m.name} size={34} />
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {m.displayTitle || m.name}
                          </span>
                        </span>

                        <span className="inline-flex items-center gap-1.5 shrink-0">
                          {!m.isCustom && (
                            <span className="text-xs text-slate-500 tabular-nums">{m.n}B</span>
                          )}
                          <span onClick={(e) => e.stopPropagation()}>
                            <Hint>
                              {m.isCustom
                                ? 'Указать собственные параметры N, число слоёв и KV-голов'
                                : `${isMoe ? `MoE: всего ${m.n}B, активных ${m.nAct}B` : `${m.n} млрд параметров`} · слоёв: ${m.layers} · KV-голов: ${m.kvHeads} · контекст: ${m.context} ток.`}
                            </Hint>
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {filteredModels.length > modelPageSize && (
                  <PaginationBar
                    page={safeModelPage}
                    pageSize={modelPageSize}
                    total={filteredModels.length}
                    onPageChange={setModelPage}
                  />
                )}

                {isManualModel && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 pt-4 border-t border-slate-100">
                    {manualFields.map(([id, label, suffix, example]) => (
                      <NumberField
                        key={id}
                        id={`wiz-${id}`}
                        label={label}
                        defaultValue={manualSpec[id] ?? example}
                        suffix={suffix}
                        onChange={(val) => setManualSpec((s) => ({ ...s, [id]: val }))}
                      />
                    ))}
                  </div>
                )}

                <div className="pt-4 border-t border-slate-100">
                  <div className="text-sm font-medium text-slate-700 mb-2.5 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      Точность весов <Hint>{terms.weights}</Hint>
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      ≈ <b className="text-slate-900">{num(weightsGb)} ГБ</b> под веса
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {precisions.map((p) => {
                      const gb = Math.round(modelParamsB * (WEIGHT_BYTES[p.id] ?? 2) * 1.2);
                      const active = weights === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setWeights(p.id)}
                          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between bg-background transition-colors ${
                            active
                              ? 'border-foreground'
                              : 'border-slate-200 hover:border-foreground/40'
                          }`}
                        >
                          <span className="text-sm font-bold text-slate-900">
                            {p.id.toUpperCase()}
                          </span>
                          <span className="text-xs tabular-nums text-slate-500">{gb} ГБ</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2.5">
                  {WORKLOAD_PRESETS.map((preset) => {
                    const active = workloadPreset === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => {
                          setWorkloadPreset(preset.id);
                          setRps(preset.rps);
                          setSessions(preset.sessions);
                          setTokensIn(preset.tokensIn);
                          setTokensOut(preset.tokensOut);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setWorkloadPreset(preset.id)}
                        className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-4 cursor-pointer bg-background transition-colors ${
                          active
                            ? 'border-foreground'
                            : 'border-slate-200 hover:border-foreground/40'
                        }`}
                      >
                        <span className="text-base font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          {preset.name}
                          <SourceChip kind={preset.source} />
                          <span onClick={(e) => e.stopPropagation()}>
                            <Hint>{preset.hint}</Hint>
                          </span>
                        </span>
                        <span className="text-sm text-slate-500 tabular-nums shrink-0">
                          {preset.spec}
                        </span>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setWorkloadPreset('custom')}
                    className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-4 text-left bg-background transition-colors ${
                      workloadPreset === 'custom'
                        ? 'border-foreground'
                        : 'border-slate-200 hover:border-foreground/40'
                    }`}
                  >
                    <span className="text-base font-semibold text-slate-900">Своя нагрузка</span>
                    <span className="text-sm text-slate-500 tabular-nums">
                      {workloadPreset === 'custom'
                        ? `${rps} RPS · ${sessions} сессий · ${num(tokensIn)} / ${num(tokensOut)} ток.`
                        : 'ввести параметры'}
                    </span>
                  </button>
                </div>

                {workloadPreset === 'custom' && (
                  <div className="mockup-fade-up pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    <NumberField
                      id="w-rps"
                      label="Целевой RPS"
                      value={rps}
                      suffix="запр/с"
                      onChange={setRps}
                    />
                    <NumberField
                      id="w-sessions"
                      label="Сессий"
                      hint={terms.sessions}
                      value={sessions}
                      onChange={setSessions}
                    />
                    <NumberField
                      id="w-tin"
                      label="Запрос"
                      hint={terms.context}
                      value={tokensIn}
                      suffix="ток."
                      onChange={setTokensIn}
                    />
                    <NumberField
                      id="w-tout"
                      label="Ответ"
                      value={tokensOut}
                      suffix="ток."
                      onChange={setTokensOut}
                    />
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2.5">
                  {SLA_PRESETS.map((preset) => {
                    const active = slaPreset === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => {
                          setSlaPreset(preset.id);
                          setTtft(preset.ttft);
                          setTpot(preset.tpot);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setSlaPreset(preset.id)}
                        className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-4 cursor-pointer bg-background transition-colors ${
                          active
                            ? 'border-foreground'
                            : 'border-slate-200 hover:border-foreground/40'
                        }`}
                      >
                        <span className="text-base font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          {preset.name}
                          <SourceChip kind={preset.source} />
                          <span onClick={(e) => e.stopPropagation()}>
                            <Hint>{preset.hint}</Hint>
                          </span>
                        </span>
                        <span className="text-sm text-slate-500 tabular-nums shrink-0">
                          {preset.spec}
                        </span>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSlaPreset('custom')}
                    className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-4 text-left bg-background transition-colors ${
                      slaPreset === 'custom'
                        ? 'border-foreground'
                        : 'border-slate-200 hover:border-foreground/40'
                    }`}
                  >
                    <span className="text-base font-semibold text-slate-900">Свои требования</span>
                    <span className="text-sm text-slate-500 tabular-nums">
                      {slaPreset === 'custom'
                        ? `TTFT ≤ ${ttft} мс · TPOT ≤ ${tpot} мс · ${rackLimit} кВт`
                        : 'задать пороги p99'}
                    </span>
                  </button>
                </div>

                {slaPreset === 'custom' && (
                  <div className="mockup-fade-up grid grid-cols-2 sm:grid-cols-3 gap-3.5 pt-4 border-t border-slate-100">
                    <NumberField
                      id="w-ttft"
                      label="TTFT p99"
                      hint={terms.ttft}
                      value={ttft}
                      suffix="мс"
                      onChange={setTtft}
                    />
                    <NumberField
                      id="w-tpot"
                      label="TPOT p99"
                      hint={terms.tpot}
                      value={tpot}
                      suffix="мс"
                      onChange={setTpot}
                    />
                    <NumberField
                      id="w-rack"
                      label="Лимит стойки"
                      value={rackLimit}
                      suffix="кВт"
                      onChange={setRackLimit}
                    />
                  </div>
                )}

                <details
                  open={gpu !== ANY || platform !== ANY || undefined}
                  className="group rounded-xl border border-slate-200 px-5 py-3.5 bg-background"
                >
                  <summary className="cursor-pointer list-none flex items-center justify-between text-sm font-semibold text-slate-800">
                    <span className="inline-flex items-center gap-2">
                      <Icon
                        icon="solar:alt-arrow-right-linear"
                        className="transition-transform group-open:rotate-90"
                      />
                      Дополнительно
                    </span>
                    <span className="text-xs text-slate-500 font-normal tabular-nums">
                      {gpu === 'Любые из каталога' ? 'любые GPU' : gpu} ·{' '}
                      {reserve ? 'N+1' : 'без N+1'}
                    </span>
                  </summary>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-100">
                    <Choice
                      id="wiz-gpu"
                      iconKind="gpu"
                      label="GPU"
                      options={gpuChoiceList}
                      value={gpu}
                      onChange={handleGpuChange}
                    />
                    <Choice
                      id="wiz-plat"
                      iconKind="platform"
                      label="Серверная платформа"
                      options={platformChoiceList}
                      value={platform}
                      onChange={handlePlatformChange}
                    />
                    <Segmented
                      label="KV-кэш"
                      hint={terms.kv}
                      options={kvPrecisions}
                      value={kv}
                      onChange={setKv}
                    />
                    <NumberField
                      id="wiz-margin"
                      label="Запас по RPS"
                      hint={terms.rpsMargin}
                      value={rpsMargin}
                      suffix="%"
                      onChange={setRpsMargin}
                    />
                    <Segmented
                      label="Батч на копию"
                      hint={terms.batch}
                      options={[
                        ['auto', 'Авто'],
                        ['manual', 'Вручную'],
                      ]}
                      value={batch}
                      onChange={setBatch}
                    />
                    <div className="flex items-end pb-1">
                      <label className="flex items-center justify-between w-full gap-2 text-sm font-medium">
                        <span className="inline-flex items-center gap-1">
                          Запасной экземпляр (N+1) <Hint>{terms.reserve}</Hint>
                        </span>
                        <Switch label="Резерв N+1" checked={reserve} onChange={setReserve} />
                      </label>
                    </div>
                    {batch === 'manual' && (
                      <NumberField
                        id="wiz-batch"
                        label="Сессий на копию"
                        value={batchValue}
                        onChange={setBatchValue}
                      />
                    )}
                  </div>
                </details>
              </div>
            )}
          </div>

          {issues.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5 p-3.5 rounded-xl border border-rose-200 bg-rose-50/70">
              {issues.map((i) => (
                <li
                  key={i.text}
                  className="flex items-center gap-2 text-xs text-rose-700 font-medium"
                >
                  <Icon icon="solar:danger-circle-bold" className="shrink-0 text-sm" />
                  {i.text}
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between mt-5">
            {step > 1 ? (
              <Button
                variant="ghost"
                className="h-11 px-4 rounded-xl"
                onClick={() => setStep(step - 1)}
              >
                <Icon icon="solar:alt-arrow-left-linear" />
                Назад
              </Button>
            ) : (
              <span />
            )}

            {step < 3 ? (
              <Button
                onClick={() => setStep(step + 1)}
                className="h-11 px-7 rounded-xl bg-foreground hover:bg-foreground/90 text-background font-semibold text-sm"
              >
                Далее
              </Button>
            ) : (
              <Button
                disabled={blocked}
                onClick={submitCalculation}
                className="h-11 px-8 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm"
              >
                Подобрать
              </Button>
            )}
          </div>
        </div>
      ) : (
        /* Классическая форма со всеми карточками */
        <form onSubmit={submitCalculation} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
            <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-none gap-4">
              <h3 className="font-bold text-lg inline-flex items-center gap-1.5">
                Модель <Hint>{terms.workload}</Hint>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Choice
                  id="card-model"
                  label="Модель"
                  options={[
                    ...catalogData.models.map((m) => ({ value: m.name, note: `${m.n}B` })),
                    { value: 'Ввести вручную' },
                  ]}
                  value={model}
                  renderPrefix={(val) => <ModelLogo name={val} size={20} />}
                  onChange={setModel}
                />
                <Choice
                  id="card-weights"
                  label="Точность весов"
                  hint={terms.weights}
                  options={precisions.map((p) => ({
                    value: p.id.toUpperCase(),
                    note: `${Math.round(modelParamsB * (WEIGHT_BYTES[p.id] ?? 2) * 1.2)} ГБ`,
                  }))}
                  value={weights.toUpperCase()}
                  onChange={(v) => setWeights(v.toLowerCase())}
                />
              </div>
            </Card>

            <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-none gap-4">
              <h3 className="font-bold text-lg">Нормы задержки, p99</h3>
              <div className="grid grid-cols-2 gap-4">
                <NumberField
                  id="card-ttft"
                  label="TTFT"
                  hint={terms.ttft}
                  value={ttft}
                  suffix="мс"
                  onChange={setTtft}
                />
                <NumberField
                  id="card-tpot"
                  label="TPOT"
                  hint={terms.tpot}
                  value={tpot}
                  suffix="мс"
                  onChange={setTpot}
                />
              </div>
            </Card>
          </div>

          <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-none gap-4">
            <h3 className="font-bold text-lg inline-flex items-center gap-1.5">
              Нагрузка <Hint>{terms.context}</Hint>
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <NumberField
                id="card-rps"
                label="Целевой RPS"
                value={rps}
                suffix="запр/с"
                onChange={setRps}
              />
              <NumberField
                id="card-sessions"
                label="Сессий"
                hint={terms.sessions}
                value={sessions}
                onChange={setSessions}
              />
              <NumberField
                id="card-tin"
                label="Запрос"
                value={tokensIn}
                suffix="ток."
                onChange={setTokensIn}
              />
              <NumberField
                id="card-tout"
                label="Ответ"
                value={tokensOut}
                suffix="ток."
                onChange={setTokensOut}
              />
            </div>
          </Card>

          <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-none gap-4">
            <button
              type="button"
              onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
              className="flex items-center gap-2 text-left font-bold text-lg"
            >
              <Icon
                icon={
                  isAdvancedOpen ? 'solar:alt-arrow-down-linear' : 'solar:alt-arrow-right-linear'
                }
                className="text-base"
              />
              Дополнительно
            </button>

            {isAdvancedOpen && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <Segmented
                  label="Батч на экземпляр"
                  hint={terms.batch}
                  options={[
                    ['auto', 'Авто'],
                    ['manual', 'Вручную'],
                  ]}
                  value={batch}
                  onChange={setBatch}
                />
                <NumberField
                  id="card-margin"
                  label="Запас по RPS"
                  hint={terms.rpsMargin}
                  value={rpsMargin}
                  suffix="%"
                  onChange={setRpsMargin}
                />
                <NumberField
                  id="card-rack"
                  label="Лимит стойки"
                  value={rackLimit}
                  suffix="кВт"
                  onChange={setRackLimit}
                />
                <Choice
                  id="card-gpu"
                  iconKind="gpu"
                  label="GPU"
                  options={gpuChoiceList}
                  value={gpu}
                  onChange={handleGpuChange}
                />
                <Choice
                  id="card-platform"
                  iconKind="platform"
                  label="Серверная платформа"
                  options={platformChoiceList}
                  value={platform}
                  onChange={handlePlatformChange}
                />
                <Segmented
                  label="KV-кэш"
                  hint={terms.kv}
                  options={kvPrecisions}
                  value={kv}
                  onChange={setKv}
                />
                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="text-sm font-medium inline-flex items-center gap-1">
                    Запасной экземпляр (N+1) <Hint>{terms.reserve}</Hint>
                  </span>
                  <Switch
                    label="Запасной экземпляр (N+1)"
                    checked={reserve}
                    onChange={setReserve}
                  />
                </div>
              </div>
            )}
          </Card>

          <div className="mt-1">
            <Button
              type="submit"
              size="lg"
              disabled={blocked}
              className="rounded-xl px-8 bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
            >
              Подобрать
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
