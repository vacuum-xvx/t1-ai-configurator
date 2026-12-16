import { useEffect, useState } from 'react';
import { useIsDemo } from '@/lib/role';
import { Icon } from '@iconify/react';
import { Link } from 'react-router';
import { api } from '@/api';
import type { StandJob } from '@/api-types';
import type { CalculationForm, ResultState } from '@/calculation-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn, displayText } from '@/lib/utils';
import {
  copiesOnServers,
  fittingQuantizationOptions,
  formatMoney,
  formatNumber,
  formatRejectionReason,
  reportedAdditionalRacks,
  serversPerCopy,
  type CandidateRow,
} from './result-data';
import StandTestButton from './StandTestButton';

export type OwnEquipmentCheck = ResultState & {
  calculationInput: NonNullable<ResultState['calculationInput']>;
  formData: CalculationForm;
};

type Alternative = {
  title: string;
  detail: string;
  rps?: number | null;
  sessions?: number | null;
  capex?: number | null;
  changes?: Partial<CalculationForm>;
  /** Нужного варианта весов нет в каталоге – вместо «Применить» ведём в каталог. */
  needsModelVariant?: boolean;
};

/** Точности весов, доступные сейчас (вариант модели в каталоге и поддержка картой). */
function knownWeightFormats(formats: string[]) {
  return formats.length ? formats.join(', ') : 'нет вариантов';
}

function numberWithUnit(value: number | null | undefined, unit: string, digits = 0) {
  return value == null ? '–' : formatNumber(value, digits) + ' ' + unit;
}

function checkSummary(check: OwnEquipmentCheck, formats: string[], candidate?: CandidateRow) {
  const input = check.result.request ?? check.calculationInput;
  const result = check.result.result;
  const placement = result?.placement ?? candidate?.placement;
  const performance = result?.performance ?? candidate?.performance;
  const cost = result?.cost ?? candidate?.cost;
  const memory = result?.memory ?? candidate?.memory;
  const existingServers = placement?.existingServers ?? input.equipment?.servers;
  const cardsPerServer = input.equipment?.cardsPerServer;
  const requiredRacks = placement?.racks;
  const existingRacks = input.equipment?.racks;
  const additionalRacks =
    existingRacks == null
      ? 0
      : requiredRacks == null
        ? (reportedAdditionalRacks(result?.warnings) ?? 0)
        : Math.max(0, requiredRacks - existingRacks);
  const memoryShortfall =
    (memory?.totalGb != null &&
      memory.availableGb != null &&
      memory.totalGb > memory.availableGb) ||
    (!candidate &&
      !!check.result.rejectedCandidates?.length &&
      check.result.rejectedCandidates.every(({ code }) => code === 'MEMORY_NOT_FIT'));
  const fits =
    !!candidate && placement?.equipmentSufficient === true && !additionalRacks && !memoryShortfall;
  const copiesOnExisting =
    existingServers != null ? copiesOnServers(placement, existingServers) : null;
  const workingCopies =
    copiesOnExisting != null
      ? Math.max(0, copiesOnExisting - (placement?.reserveCopies ?? 0))
      : memoryShortfall
        ? 0
        : null;
  const batch = candidate?.sessionsPerCopy ?? input.load?.sessionsPerCopy;
  const existingRps =
    workingCopies != null && performance?.rps != null ? workingCopies * performance.rps : null;
  const existingSessions = workingCopies != null && batch != null ? workingCopies * batch : null;
  const targetRps = input.load?.targetRps;
  const targetRpsWithReserve =
    targetRps != null ? targetRps * (1 + (input.load?.rpsReservePercent ?? 0) / 100) : null;
  const existingPower =
    existingServers != null && placement?.serverPowerKw != null
      ? existingServers * placement.serverPowerKw
      : null;
  // Изменение числа серверов или GPU превращает каталожную сборку в ручную конфигурацию.
  const hardware: Partial<CalculationForm> | undefined =
    input.gpuId && existingServers && cardsPerServer
      ? {
          equipment_mode: 'manual',
          gpu: String(input.gpuId),
          server_platform: input.platformId == null ? 'auto' : String(input.platformId),
          cards_per_server: String(cardsPerServer),
          existing_servers: String(existingServers),
        }
      : undefined;

  const alternatives = result?.alternatives;
  const options: Alternative[] = [];

  // Другие точности на том же железе – полный пересчёт: память, задержки, поток и сессии
  // при всех параметрах формы. Бесплатно, поэтому первыми
  const recalculated = new Set(
    (alternatives?.settingChanges ?? []).map(
      (item) => `${item.weightsPrecision}/${item.kvPrecision}`
    )
  );
  const recalculatedWeights = new Set(
    (alternatives?.settingChanges ?? []).map((item) => item.weightsPrecision)
  );
  for (const change of alternatives?.settingChanges ?? []) {
    const weightsChanged = change.weightsPrecision !== input.weightsPrecision;
    const kvChanged = change.kvPrecision !== input.kvPrecision;
    if (!weightsChanged && !kvChanged) continue;
    const title = [
      weightsChanged ? `Веса в ${change.weightsPrecision}` : null,
      kvChanged ? `KV-кэш в ${change.kvPrecision}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    const extra = change.additionalServers ?? 0;
    const canApply =
      change.modelHasVariant !== false &&
      (!weightsChanged || formats.includes(change.weightsPrecision));
    const missingVariant = change.modelHasVariant === false;
    options.push({
      title: missingVariant ? `${title} – варианта весов нет в каталоге` : title,
      needsModelVariant: missingVariant,
      detail: [
        missingVariant ? `сейчас доступны только ${knownWeightFormats(formats)}` : null,
        change.sufficient
          ? 'хватит имеющегося оборудования'
          : `докупить серверов: ${formatNumber(extra)}`,
        change.ttftMs != null && change.tpotMs != null
          ? `TTFT / TPOT ${formatNumber(change.ttftMs)} / ${formatNumber(change.tpotMs)} мс`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
      rps: change.rps,
      sessions: change.sessions,
      capex: change.sufficient && change.modelHasVariant !== false ? 0 : undefined,
      changes: canApply
        ? { weight_precision: change.weightsPrecision, kv_precision: change.kvPrecision }
        : undefined,
    });
  }
  const fp8 = alternatives?.fp8;
  const fp8Weights = fp8?.weightsPrecision;
  const fp8Kv = fp8?.kvPrecision;
  const suggestFp8 =
    fp8?.fits &&
    fp8Weights &&
    fp8Kv &&
    (input.weightsPrecision !== fp8Weights || input.kvPrecision !== fp8Kv);
  // Уже посчитано полным пересчётом – совет «только по памяти» не дублируем
  if (suggestFp8 && !recalculated.has(`${fp8Weights}/${fp8Kv}`)) {
    // Карту бэкенд уже проверил; FP8-версии весов может не быть у модели в каталоге
    const fp8Available = formats.includes(fp8Weights);
    const placementText =
      fp8.totalGb != null
        ? `Для размещения модели нужно ${formatNumber(fp8.totalGb, 1)} ГБ видеопамяти`
        : 'Модель помещается в видеопамять';
    options.push({
      title: fp8Available
        ? 'Веса и KV-кэш в FP8'
        : 'Веса и KV-кэш в FP8 – варианта весов нет в каталоге',
      detail: fp8Available
        ? placementText
        : `${placementText}. Сейчас доступны только ${knownWeightFormats(formats)}`,
      capex: fp8Available ? 0 : undefined,
      needsModelVariant: !fp8Available,
      changes: fp8Available ? { weight_precision: fp8Weights, kv_precision: fp8Kv } : undefined,
    });
  }
  for (const option of fittingQuantizationOptions(alternatives)) {
    const { fitsNow, cardsPerServer: neededCards, detail, modelHasVariant } = option;
    const weightsPrecision =
      option.weightsPrecision === 'FP4' && !formats.includes('FP4') && formats.includes('NVFP4')
        ? 'NVFP4'
        : option.weightsPrecision;
    const kvPrecision = option.kvPrecision ?? input.kvPrecision;
    if (suggestFp8 && weightsPrecision === fp8Weights && kvPrecision === fp8Kv) continue;
    if (recalculatedWeights.has(weightsPrecision)) continue;

    const hardwareChanges =
      !fitsNow && hardware && neededCards != null
        ? { ...hardware, cards_per_server: String(neededCards) }
        : undefined;
    const canApply =
      modelHasVariant !== false &&
      formats.includes(weightsPrecision) &&
      (fitsNow || hardwareChanges);
    const missingVariant = modelHasVariant === false;
    options.push({
      title: missingVariant
        ? fitsNow
          ? `Веса в ${weightsPrecision} – варианта нет в каталоге`
          : `Веса в ${weightsPrecision} и больше GPU – варианта нет в каталоге`
        : fitsNow
          ? `Квантизовать веса до ${weightsPrecision}`
          : `Квантизовать веса до ${weightsPrecision} и увеличить число GPU`,
      detail: missingVariant
        ? `${detail.replace(/\. Добавьте вариант весов в каталог\.$/, '')}. Сейчас доступны только ${knownWeightFormats(formats)}; готовые ${weightsPrecision}-версии (GPTQ, AWQ) обычно есть на Hugging Face`
        : detail,
      needsModelVariant: missingVariant,
      capex: fitsNow && modelHasVariant !== false ? 0 : undefined,
      changes: canApply
        ? {
            ...hardwareChanges,
            weight_precision: weightsPrecision,
            kv_precision: kvPrecision ?? undefined,
          }
        : undefined,
    });
  }

  const inputTokens = alternatives?.maxFittingInputTokens;
  const outputTokens = alternatives?.maxFittingOutputTokens;
  if (
    inputTokens &&
    outputTokens &&
    inputTokens + outputTokens < (input.load?.contextTokens ?? 0)
  ) {
    options.push({
      // Меняет саму задачу (поля «Токены»), а не настройку движка – так и пишем
      title: `Сократить запрос и ответ до ${formatNumber(inputTokens)} / ${formatNumber(outputTokens)} токенов`,
      detail: 'Меняет требования: поля «Токены на запрос и ответ»',
      capex: 0,
      changes: { request: String(inputTokens), response: String(outputTokens) },
    });
  }

  const recommendedCards = alternatives?.recommendedCardsPerServer;
  if (
    alternatives?.fitsWithRecommendedCards &&
    recommendedCards != null &&
    recommendedCards > (cardsPerServer ?? 0)
  ) {
    options.push({
      title: `Увеличить до ${recommendedCards} GPU в сервере`,
      detail: 'Модель помещается при такой комплектации сервера',
      changes: hardware ? { ...hardware, cards_per_server: String(recommendedCards) } : undefined,
    });
  }

  const extraServers = placement?.additionalServers ?? 0;
  if (extraServers > 0 || additionalRacks > 0) {
    const requiredServers = extraServers > 0 ? placement?.servers : existingServers;
    const copiesOnRequired =
      requiredServers != null ? copiesOnServers(placement, requiredServers) : null;
    const copiesAfterExpansion =
      copiesOnRequired != null
        ? Math.max(0, copiesOnRequired - (placement?.reserveCopies ?? 0))
        : null;
    const expansion: Partial<CalculationForm> | undefined =
      extraServers > 0
        ? hardware && requiredServers != null
          ? { ...hardware, existing_servers: String(requiredServers) }
          : undefined
        : {};
    if (expansion && additionalRacks > 0 && requiredRacks != null) {
      expansion.existing_racks = String(requiredRacks);
    }
    options.push({
      title: extraServers > 0 ? 'Докупить серверы' : 'Добавить стойки',
      detail: [
        extraServers > 0 ? `+${formatNumber(extraServers)} серв.` : null,
        placement?.additionalCards ? `+${formatNumber(placement.additionalCards)} GPU` : null,
        additionalRacks > 0 ? `+${formatNumber(additionalRacks)} стоек` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      rps:
        copiesAfterExpansion != null && performance?.rps != null
          ? copiesAfterExpansion * performance.rps
          : null,
      sessions: copiesAfterExpansion != null && batch != null ? copiesAfterExpansion * batch : null,
      capex: cost?.capexRub,
      changes: expansion && Object.keys(expansion).length ? expansion : undefined,
    });
  }
  // Сначала то, что можно применить сразу; советы, которым нужен новый вариант весов, – ниже
  options.sort((a, b) => Number(!!a.needsModelVariant) - Number(!!b.needsModelVariant));

  return {
    fits,
    title: memoryShortfall
      ? 'Модель не помещается в видеопамять'
      : !candidate
        ? 'Оборудование не проходит проверку'
        : fits
          ? 'Кластер держит нагрузку'
          : placement?.equipmentSufficient === false || additionalRacks
            ? 'Имеющегося оборудования недостаточно'
            : 'Достаточность оборудования не рассчитана',
    existingRps,
    targetRpsWithReserve,
    existingSessions,
    targetSessions: input.load?.totalSessions,
    gpuName:
      displayText(candidate?.gpuName) ?? displayText(check.result.rejectedCandidates?.[0]?.gpuName),
    workingCopies,
    cardsPerCopy: placement?.cardsPerCopy ?? candidate?.tp,
    serversPerCopy: serversPerCopy(placement),
    totalAvailableCards:
      existingServers != null && cardsPerServer != null ? existingServers * cardsPerServer : null,
    existingServers,
    existingPower,
    ttft: numberWithUnit(candidate?.ttftMs ?? performance?.ttftMs, 'мс'),
    tpot: numberWithUnit(candidate?.tpotMs ?? performance?.tpotMs, 'мс'),
    ttftLimit: input.load?.targetTtftSeconds == null ? null : input.load.targetTtftSeconds * 1000,
    tpotLimit: input.load?.targetTpotMs,
    reason:
      !candidate && check.result.rejectedCandidates?.[0]
        ? formatRejectionReason(
            check.result.rejectedCandidates[0].reason,
            check.result.rejectedCandidates[0].code
          )
        : null,
    options,
  };
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <Card className="gap-1 rounded-2xl border-0 bg-muted/75 p-4 shadow-none ring-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold whitespace-nowrap tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </Card>
  );
}

function MeasuredValue({
  label,
  actual,
  target,
  unit,
  digits = 0,
}: {
  label: string;
  actual?: number | null;
  target?: number | null;
  unit?: string;
  digits?: number;
}) {
  if (actual == null && target == null) return null;
  return (
    <span>
      {label}{' '}
      <strong
        className={cn(
          actual != null &&
            target != null &&
            (actual >= target
              ? 'text-emerald-700 dark:text-emerald-300'
              : 'text-rose-700 dark:text-rose-300')
        )}
      >
        {formatNumber(actual, digits)}
      </strong>
      {target != null && ' из ' + formatNumber(target, digits)}
      {unit && ' ' + unit}
    </span>
  );
}

export function OwnEquipmentStandCheck({
  check,
  candidate,
  disabled,
}: {
  check: OwnEquipmentCheck | null;
  candidate?: CandidateRow;
  disabled: boolean;
}) {
  const demo = useIsDemo();
  const [jobs, setJobs] = useState<StandJob[]>([]);
  const calculationId = check?.result.calculationId ?? check?.result.id;
  const ready = !!(calculationId && candidate?.gpuId && candidate?.tp && candidate.canSendToTest);
  useEffect(() => {
    if (!ready || disabled || demo) return;
    const controller = new AbortController();
    api.getStandJobs(controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setJobs(items);
      },
      () => {}
    );
    return () => controller.abort();
  }, [calculationId, ready, disabled, demo]);

  // Кнопка появляется, когда есть что проверять; демо-вход заявки на стенды не ставит
  if (demo || disabled || !ready || !check || !candidate) return null;

  return (
    <StandTestButton
      key={calculationId}
      className="w-full"
      label="Проверить на стенде"
      row={candidate}
      calculationId={calculationId}
      calculationInput={check.result.request ?? check.calculationInput}
      formData={check.formData}
      jobs={jobs}
      onCreated={(job) => setJobs((current) => [job, ...current])}
    />
  );
}

export default function OwnEquipmentResultPanel({
  check,
  candidate,
  loading,
  stale,
  formats,
  apply,
  onShowCompatibleModels,
}: {
  check: OwnEquipmentCheck | null;
  candidate?: CandidateRow;
  loading: boolean;
  stale: boolean;
  formats: string[];
  apply: (changes: Partial<CalculationForm>) => void;
  onShowCompatibleModels?: () => void;
}) {
  if (!check) {
    return (
      <p
        className="rounded-2xl border border-dashed border-border bg-muted/35 p-4 text-sm text-muted-foreground"
        role="status"
      >
        {loading ? 'Проверяем оборудование…' : 'Результат появится здесь после проверки.'}
      </p>
    );
  }

  const summary = checkSummary(check, formats, candidate);
  return (
    <section
      aria-label="Результат проверки"
      aria-busy={loading}
      className="@container flex min-w-0 flex-col gap-4"
    >
      {stale && (
        <p
          role="status"
          className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-sm text-muted-foreground"
        >
          {loading
            ? 'Проверяем оборудование…'
            : 'Параметры изменились. Запустите проверку ещё раз.'}
        </p>
      )}
      <div
        className={cn(
          'flex items-start gap-3 rounded-2xl border px-5 py-4',
          summary.fits
            ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
            : 'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100'
        )}
      >
        <Icon
          icon={summary.fits ? 'solar:check-circle-bold' : 'solar:danger-circle-bold'}
          className={cn(
            'mt-0.5 size-5 shrink-0',
            summary.fits ? 'text-emerald-600' : 'text-rose-600'
          )}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <h2 className="font-bold">{summary.title}</h2>
          {summary.gpuName && summary.totalAvailableCards != null && (
            <p className="text-sm opacity-80">
              {formatNumber(summary.totalAvailableCards)} × {summary.gpuName}
            </p>
          )}
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
            <MeasuredValue
              label="Поток"
              actual={summary.existingRps}
              target={summary.targetRpsWithReserve}
              unit="RPS"
              digits={1}
            />
            <MeasuredValue
              label="Сессии"
              actual={summary.existingSessions}
              target={summary.targetSessions}
            />
          </div>
          {summary.reason && <p className="mt-1 text-xs opacity-80">{summary.reason}</p>}
        </div>
      </div>

      <dl className="grid gap-3 @lg:grid-cols-3">
        <Metric
          label="Рабочих копий"
          value={formatNumber(summary.workingCopies)}
          detail={
            summary.cardsPerCopy != null
              ? formatNumber(summary.cardsPerCopy) +
                ' GPU на копию' +
                (summary.serversPerCopy > 1
                  ? ' · ' + formatNumber(summary.serversPerCopy) + ' сервера на копию'
                  : '')
              : undefined
          }
        />
        <Metric
          label="TTFT / TPOT, p99"
          value={summary.ttft + ' / ' + summary.tpot}
          detail={
            summary.ttftLimit != null || summary.tpotLimit != null
              ? 'Норма ≤ ' +
                formatNumber(summary.ttftLimit) +
                ' / ' +
                formatNumber(summary.tpotLimit) +
                ' мс'
              : undefined
          }
        />
        <Metric
          label="Энергопотребление"
          value={numberWithUnit(summary.existingPower, 'кВт', 2)}
          detail={
            summary.existingServers != null
              ? formatNumber(summary.existingServers) + ' серв.'
              : undefined
          }
        />
      </dl>

      {!!summary.options.length && (
        <section
          className="overflow-hidden rounded-2xl border border-border bg-background"
          aria-labelledby="own-alternatives"
        >
          <h3
            id="own-alternatives"
            className="border-b border-border px-5 py-3.5 text-sm font-bold"
          >
            Как уложиться в требования
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-left">
                    Решение
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    RPS
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Сессий
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Затраты
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {summary.options.map(
                  ({ title, detail, rps, sessions, capex, changes, needsModelVariant }) => (
                    <tr key={title}>
                      <td className="min-w-36 px-4 py-3">
                        <div className="font-semibold">{title}</div>
                        <div className="text-xs text-muted-foreground">{detail}</div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatNumber(rps, 1)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {formatNumber(sessions)}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                        {capex === 0 ? 'без вложений' : formatMoney(capex)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {needsModelVariant && !changes && (
                          <Button asChild variant="ghost" size="sm">
                            <Link to="/catalog?tab=model">В каталог</Link>
                          </Button>
                        )}
                        {changes && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={'Применить · ' + title}
                            disabled={stale || loading}
                            onClick={() => apply(changes)}
                          >
                            Применить
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline">
          <Link to="/result" state={check}>
            Открыть полный результат
          </Link>
        </Button>
        {onShowCompatibleModels && (
          <Button type="button" variant="outline" onClick={onShowCompatibleModels}>
            Какие модели поместятся
          </Button>
        )}
      </div>
    </section>
  );
}
