import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { LoadProfile } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import { loadProfiles, type LoadProfileDefaults } from '@/load-profiles';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import InfoHint from '@/components/ui/info-hint';
import { cn } from '@/lib/utils';

const steps = [1, 2, 3] as const;
export type SelectionStep = (typeof steps)[number];

const stepTitles = {
  1: 'Модель и точность',
  2: 'Профиль нагрузки',
  3: 'Требования SLA',
};

const workloadFields = ['rps', 'sessions', 'request', 'response'] as const;
const slaFields = ['ttft_ms', 'tpot_ms'] as const;

type Preset<Values extends readonly string[]> = {
  name: string;
  values: Values;
  hint: string;
  source?: 'MLPerf' | 'оценка';
};

type WorkloadPreset = {
  name: string;
  hint: string;
  profile: LoadProfile;
  values: Pick<LoadProfileDefaults, (typeof workloadFields)[number]> & Partial<LoadProfileDefaults>;
};

const workloadPresets: WorkloadPreset[] = [
  {
    name: 'Корпоративный ассистент',
    profile: 'CHAT',
    values: {
      rps: '10',
      sessions: '100',
      request: '2000',
      response: '500',
      ttft_ms: '500',
      tpot_ms: '50',
    },
    hint: 'Типовой запрос с контекстом и ответ до 500 токенов.',
  },
  {
    name: 'Диалоговый чат',
    profile: 'CHAT',
    values: loadProfiles.CHAT.defaults,
    hint: 'Короткие реплики в диалоговом чате.',
  },
  {
    name: 'Поиск по документам (RAG)',
    profile: 'RAG',
    values: loadProfiles.RAG.defaults,
    hint: 'Восемь фрагментов по 512 токенов в запросе и короткий ответ.',
  },
  {
    name: 'Код и рассуждения',
    profile: 'MANUAL',
    values: { rps: '5', sessions: '32', request: '1024', response: '2048' },
    hint: 'Короткая задача и развёрнутый ответ с кодом или рассуждением.',
  },
  {
    name: 'Пакетная обработка (Batch)',
    profile: 'BATCH',
    values: loadProfiles.BATCH.defaults,
    hint: 'Одновременная обработка независимых заданий.',
  },
];

const slaPresets: Preset<readonly [string, string]>[] = [
  {
    name: 'Живой чат',
    values: ['450', '40'],
    source: 'MLPerf',
    hint: 'Пороги p99 для Llama 2 70B Interactive.',
  },
  {
    name: 'Корпоративный ассистент',
    values: ['500', '50'],
    source: 'оценка',
    hint: 'При TPOT 50 мс ответ генерируется со скоростью 20 токенов в секунду.',
  },
  {
    name: 'Сервис без спешки',
    values: ['2000', '200'],
    source: 'MLPerf',
    hint: 'Пороги p99 для Llama 2 70B Server. Подходит для фоновых задач.',
  },
  {
    name: 'Рассуждающие модели',
    values: ['2000', '80'],
    source: 'MLPerf',
    hint: 'Пороги p99 для DeepSeek-R1 Server.',
  },
];

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function workloadSummary(
  [rps, sessions, request, response]: readonly string[],
  profile: LoadProfile
) {
  const concurrency = profile === 'BATCH' ? 'зад.' : 'сесс.';
  return `${number.format(Number(rps))} RPS · ${number.format(Number(sessions))} ${concurrency} · ${number.format(Number(request))} / ${number.format(Number(response))} ток.`;
}

function slaSummary([ttft, tpot]: readonly string[]) {
  return `TTFT ≤ ${number.format(Number(ttft))} мс · TPOT ≤ ${number.format(Number(tpot))} мс`;
}

function PresetOption({
  active,
  name,
  summary,
  hint,
  source,
  onSelect,
}: {
  active: boolean;
  name: string;
  summary: string;
  hint?: string;
  source?: 'MLPerf' | 'оценка';
  onSelect: () => void;
}) {
  return (
    <div
      className={cn(
        'relative rounded-xl border bg-background transition-colors',
        active ? 'border-foreground' : 'border-border hover:border-foreground/40'
      )}
    >
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={cn(
          'flex w-full flex-col items-start gap-1 rounded-xl px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-ring sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-4 sm:pl-5',
          hint ? 'pr-10' : 'sm:pr-5'
        )}
      >
        <span className="inline-flex flex-wrap items-center gap-1.5 text-base font-semibold">
          {name}
          {source && (
            <span
              className={cn(
                'rounded-md px-2 py-0.5 text-xs font-medium',
                source === 'MLPerf'
                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200'
                  : 'bg-muted text-muted-foreground'
              )}
            >
              {source}
            </span>
          )}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">{summary}</span>
      </button>
      {hint && (
        <span className="absolute top-3.5 right-3 sm:top-1/2 sm:-translate-y-1/2">
          <InfoHint label={'О профиле «' + name + '»'}>{hint}</InfoHint>
        </span>
      )}
    </div>
  );
}

function StepIndicator({
  step,
  onStep,
  busy,
}: {
  step: SelectionStep;
  onStep: (step: SelectionStep) => void;
  busy: boolean;
}) {
  return (
    <nav aria-label="Этапы расчёта" data-tour="wizard" className="flex items-center">
      {steps.map((item) => (
        <div key={item} className="contents">
          <button
            type="button"
            aria-current={step === item ? 'step' : undefined}
            aria-controls={`selection-step-${item}`}
            aria-label={stepTitles[item]}
            disabled={busy}
            onClick={() => onStep(item)}
            className="group inline-flex shrink-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70"
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-9 place-items-center rounded-xl border text-sm font-bold transition-colors',
                step === item && 'border-foreground bg-foreground text-background',
                step > item &&
                  'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
                step < item &&
                  'border-border bg-background text-muted-foreground group-hover:border-foreground/50'
              )}
            >
              {step > item ? <Icon icon="solar:check-read-linear" className="size-4" /> : item}
            </span>
            <span
              className={cn(
                'text-sm',
                step === item && 'font-bold',
                step > item && 'hidden font-medium sm:inline',
                step < item && 'hidden font-medium text-muted-foreground sm:inline'
              )}
            >
              {stepTitles[item]}
            </span>
          </button>
          {item < 3 && (
            <span
              aria-hidden="true"
              className={cn(
                'mx-2 h-px flex-1 sm:mx-4',
                step > item ? 'bg-foreground' : 'bg-border'
              )}
            />
          )}
        </div>
      ))}
    </nav>
  );
}

export function WeightPrecisionOptions({
  options,
  selected,
  autoPrecision,
  params,
  reserve,
  errorId,
  onChange,
}: {
  options: { value: string; label: string }[];
  selected: string;
  autoPrecision?: string;
  params?: number | null;
  reserve: number;
  errorId?: string;
  onChange: (value: string) => void;
}) {
  const bytes: Record<string, number> = {
    FP16: 2,
    BF16: 2,
    FP8: 1,
    INT8: 1,
    INT4: 0.5,
    FP4: 0.5,
    NVFP4: 0.5,
  };
  const estimate = (precision?: string) =>
    params && params > 0 && precision && bytes[precision]
      ? number.format(params * bytes[precision] * reserve)
      : null;
  const current = estimate(selected === '16' ? autoPrecision : selected);

  return (
    <div role="group" aria-labelledby="weight-precision" aria-describedby={errorId}>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <span
          id="weight-precision"
          className="inline-flex items-center gap-1.5 text-sm font-medium"
        >
          Точность весов
          <InfoHint>Оценка памяти по числу параметров и точности весов с учётом запаса.</InfoHint>
        </span>
        {current && (
          <span className="text-xs text-muted-foreground tabular-nums">
            ≈ <strong className="text-foreground">{current} ГБ</strong> под веса
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[{ value: '16', label: 'Авто по модели' }, ...options].map(({ value, label }) => {
          const memory = estimate(value === '16' ? autoPrecision : value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={value === selected}
              onClick={() => onChange(value)}
              className={cn(
                'flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-xl border bg-background px-3.5 py-2 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring',
                value === selected
                  ? 'border-foreground'
                  : 'border-border hover:border-foreground/40'
              )}
            >
              {label}
              {memory && (
                <span className="text-xs font-normal text-muted-foreground tabular-nums">
                  {memory} ГБ
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SelectionWizard({
  step,
  onStep,
  form,
  model,
  onApplyProfile,
  workload,
  context,
  latency,
  rackLimit,
  advanced,
  advancedOpen,
  onAdvancedChange,
  gpuName,
  platformName,
  notices,
  busy,
  disabled,
}: {
  step: SelectionStep;
  onStep: (step: SelectionStep) => void;
  form: UseFormReturn<CalculationForm>;
  model: ReactNode;
  onApplyProfile: (profile: LoadProfile, overrides?: Partial<LoadProfileDefaults>) => void;
  workload: ReactNode;
  context: ReactNode;
  latency: ReactNode;
  rackLimit: ReactNode;
  advanced: ReactNode;
  advancedOpen: boolean;
  onAdvancedChange: () => void;
  gpuName?: string;
  platformName?: string;
  notices: ReactNode;
  busy: boolean;
  disabled: boolean;
}) {
  const [activeWorkload, setActiveWorkload] = useState(() => {
    const profile = form.getValues('load_profile');
    const presets = workloadPresets.filter((preset) => preset.profile === profile);
    const matchingPreset = presets.find(({ values }) =>
      workloadFields.every((field) => Number(values[field]) === Number(form.getValues(field)))
    );
    return (
      matchingPreset ?? (profile !== 'MANUAL' && presets.length === 1 ? presets[0] : undefined)
    );
  });
  const [workloadOpen, setWorkloadOpen] = useState(false);
  const [customSla, setCustomSla] = useState(false);
  const previousStep = useRef(step);
  const activePanel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (step !== previousStep.current) activePanel.current?.focus();
    previousStep.current = step;
  }, [step]);
  const loadProfile = useWatch({ control: form.control, name: 'load_profile' });
  const workloadValues = useWatch({ control: form.control, name: workloadFields });
  const manualWorkload = loadProfile === 'MANUAL' && !activeWorkload;
  const slaValues = useWatch({ control: form.control, name: slaFields });
  const [nPlusOne, rack] = useWatch({ control: form.control, name: ['n_plus_one', 'rack_limit'] });
  const activeSla = slaPresets.find((preset) =>
    preset.values.every((value, index) => Number(value) === Number(slaValues[index]))
  );
  const { errors } = form.formState;
  const showWorkload =
    workloadOpen || Boolean(context) || workloadFields.some((field) => errors[field]);
  const showSla =
    customSla || !activeSla || !!errors.rack_limit || slaFields.some((field) => errors[field]);

  return (
    <>
      <StepIndicator step={step} onStep={onStep} busy={busy} />
      <Card className="overflow-visible rounded-2xl border border-border bg-background p-4 shadow-none ring-0 sm:p-7 [&_input]:h-10 [&_[data-slot=select-trigger]]:h-10">
        <section
          id="selection-step-1"
          aria-label={stepTitles[1]}
          hidden={step !== 1}
          ref={step === 1 ? activePanel : undefined}
          tabIndex={-1}
          className="outline-none"
        >
          {model}
        </section>
        <section
          id="selection-step-2"
          aria-label={stepTitles[2]}
          hidden={step !== 2}
          ref={step === 2 ? activePanel : undefined}
          tabIndex={-1}
          className="outline-none"
        >
          <div className="grid gap-2.5">
            {workloadPresets.map((preset) => (
              <PresetOption
                key={preset.name}
                name={preset.name}
                hint={preset.hint}
                source="оценка"
                summary={workloadSummary(
                  workloadFields.map((field) => preset.values[field]),
                  preset.profile
                )}
                active={preset === activeWorkload}
                onSelect={() => {
                  setActiveWorkload(preset);
                  onApplyProfile(preset.profile, preset.values);
                }}
              />
            ))}
            <PresetOption
              active={manualWorkload}
              name="Своя нагрузка"
              summary={
                manualWorkload ? workloadSummary(workloadValues, 'MANUAL') : 'ввести параметры'
              }
              onSelect={() => {
                setActiveWorkload(undefined);
                onApplyProfile('MANUAL');
                setWorkloadOpen(true);
              }}
            />
          </div>
          <div className="mt-4 rounded-xl border border-border px-4 py-3.5 sm:px-5">
            <button
              type="button"
              aria-expanded={showWorkload}
              aria-controls="selection-workload"
              onClick={() => setWorkloadOpen(!showWorkload)}
              className="flex w-full flex-wrap items-center justify-between gap-2 text-left text-sm font-semibold"
            >
              <span className="inline-flex items-center gap-2">
                <Icon
                  icon={
                    showWorkload ? 'solar:alt-arrow-down-linear' : 'solar:alt-arrow-right-linear'
                  }
                  aria-hidden="true"
                />
                Параметры нагрузки
                {!activeWorkload && !manualWorkload && ' · ' + loadProfiles[loadProfile].label}
              </span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {workloadSummary(workloadValues, loadProfile)}
              </span>
            </button>
            <div
              id="selection-workload"
              hidden={!showWorkload}
              className="mt-4 border-t border-border pt-4"
            >
              {workload}
              {context}
            </div>
          </div>
        </section>
        <section
          id="selection-step-3"
          aria-label={stepTitles[3]}
          hidden={step !== 3}
          ref={step === 3 ? activePanel : undefined}
          tabIndex={-1}
          className="outline-none"
        >
          <div className="grid gap-2.5">
            {slaPresets.map((preset) => (
              <PresetOption
                key={preset.name}
                {...preset}
                summary={slaSummary(preset.values)}
                active={!showSla && preset === activeSla}
                onSelect={() => {
                  slaFields.forEach((field, index) =>
                    form.setValue(field, preset.values[index], { shouldDirty: true })
                  );
                  form.clearErrors([...slaFields]);
                  setCustomSla(false);
                }}
              />
            ))}
            <PresetOption
              active={showSla}
              name="Свои требования"
              summary={
                showSla
                  ? slaSummary(slaValues) + (rack ? ' · ' + rack + ' кВт' : '')
                  : 'задать пороги p99'
              }
              onSelect={() => setCustomSla(true)}
            />
          </div>
          <div hidden={!showSla} className="mt-4 border-t border-border pt-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {latency}
              {rackLimit}
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-border bg-background px-4 py-3.5 sm:px-5">
            <button
              type="button"
              aria-expanded={advancedOpen}
              aria-controls="selection-advanced"
              onClick={onAdvancedChange}
              className="flex w-full flex-wrap items-center justify-between gap-2 text-left text-sm font-semibold"
            >
              <span className="inline-flex items-center gap-2">
                <Icon
                  icon={
                    advancedOpen ? 'solar:alt-arrow-down-linear' : 'solar:alt-arrow-right-linear'
                  }
                  aria-hidden="true"
                />
                Дополнительно
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {[gpuName || 'любые GPU', platformName, nPlusOne ? 'N+1' : 'без N+1']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
            <div
              id="selection-advanced"
              hidden={!advancedOpen}
              className="mt-4 border-t border-border pt-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{advanced}</div>
            </div>
          </div>
        </section>
      </Card>
      {notices}
      <div className="flex items-center justify-between gap-3">
        {step > 1 ? (
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-xl px-4"
            disabled={busy}
            onClick={() => onStep(step === 3 ? 2 : 1)}
          >
            <Icon icon="solar:alt-arrow-left-linear" aria-hidden="true" />
            Назад
          </Button>
        ) : (
          <span />
        )}
        {step < 3 ? (
          <Button
            type="submit"
            className="h-11 rounded-xl bg-foreground px-7 font-semibold text-background hover:bg-foreground/90"
            disabled={busy}
          >
            Далее
          </Button>
        ) : (
          <Button type="submit" className="h-11 rounded-xl px-8 font-bold" disabled={disabled}>
            {busy ? 'Считаем…' : 'Подобрать'}
          </Button>
        )}
      </div>
    </>
  );
}
