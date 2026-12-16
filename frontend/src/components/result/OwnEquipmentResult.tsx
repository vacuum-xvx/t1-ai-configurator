import type { CalculationDetails, CalculationInput } from '@/api-types';
import { Card } from '@/components/ui/card';
import {
  copiesOnServers,
  fittingQuantizationOptions,
  formatMoney,
  formatNumber,
  reportedAdditionalRacks,
} from './result-data';

export default function OwnEquipmentResult({
  result,
  input,
  hasCandidate,
  rejectedForMemory,
}: {
  result?: CalculationDetails | null;
  input?: CalculationInput;
  hasCandidate: boolean;
  rejectedForMemory: boolean;
}) {
  const { memory, performance, placement, cost, alternatives, warnings } = result ?? {};
  const memoryShortage =
    memory?.totalGb != null && memory.availableGb != null
      ? Math.max(0, memory.totalGb - memory.availableGb)
      : null;
  const memoryDoesNotFit = rejectedForMemory || (memoryShortage ?? 0) > 0;
  const equipment = input?.equipment;
  // Стойки необязательны: не указаны – не учитываем, докупать не предлагаем
  const additionalRacks =
    equipment != null && equipment.racks == null
      ? 0
      : placement?.racks != null && equipment?.racks != null
        ? Math.max(0, placement.racks - equipment.racks)
        : reportedAdditionalRacks(warnings);
  const dataSufficient =
    hasCandidate &&
    !memoryDoesNotFit &&
    placement?.equipmentSufficient === true &&
    !additionalRacks;
  const verdict = memoryDoesNotFit
    ? 'Модель не помещается в видеопамять'
    : !hasCandidate
      ? 'Оборудование не проходит проверку'
      : dataSufficient
        ? 'Имеющегося оборудования достаточно'
        : placement?.equipmentSufficient === false || additionalRacks
          ? 'Имеющегося оборудования недостаточно'
          : 'Достаточность оборудования не рассчитана';

  const copiesOnExisting =
    placement?.existingServers != null
      ? copiesOnServers(placement, placement.existingServers)
      : null;
  const existingCopies =
    copiesOnExisting != null
      ? Math.max(0, copiesOnExisting - (placement?.reserveCopies ?? 0))
      : null;
  const existingRps =
    existingCopies != null && performance?.rps != null ? existingCopies * performance.rps : null;
  const existingSessions =
    existingCopies != null && input?.load?.sessionsPerCopy != null
      ? existingCopies * input.load.sessionsPerCopy
      : null;
  const existingPower =
    placement?.existingServers != null && placement.serverPowerKw != null
      ? placement.existingServers * placement.serverPowerKw
      : null;
  const opex =
    cost?.capexRub != null && cost.totalTcoRub != null ? cost.totalTcoRub - cost.capexRub : null;
  const performanceMetrics = memoryDoesNotFit
    ? []
    : [
        ['RPS на имеющемся оборудовании', formatNumber(existingRps, 1)],
        ['Сессий на имеющемся оборудовании', formatNumber(existingSessions)],
        ['Достигаемый RPS после размещения', formatNumber(performance?.achievedRps, 1)],
        ['TTFT p99, мс', formatNumber(performance?.ttftMs)],
        ['TPOT p99, мс', formatNumber(performance?.tpotMs)],
      ];
  const metrics = [
    ...performanceMetrics,
    ['Мощность одного сервера, кВт', formatNumber(placement?.serverPowerKw, 2)],
    ['Мощность имеющихся серверов, кВт', formatNumber(existingPower, 2)],
    ['Мощность после размещения, кВт', formatNumber(placement?.totalPowerKw, 2)],
    ['Не хватает видеопамяти, ГБ', formatNumber(memoryShortage, 1)],
  ];
  const additions = [
    ['Дополнительные серверы', formatNumber(placement?.additionalServers)],
    ['Дополнительные GPU', formatNumber(placement?.additionalCards)],
    ['Дополнительные стойки', formatNumber(additionalRacks)],
    ['CAPEX на докупку', formatMoney(cost?.capexRub)],
    ['Эксплуатация за весь период', formatMoney(opex)],
    ['Электроэнергия в год', formatMoney(cost?.electricityPerYearRub)],
    ['TCO', formatMoney(cost?.totalTcoRub)],
  ];

  return (
    <section aria-label="Результат проверки оборудования" className="grid gap-3">
      <h2
        className={
          'rounded-xl px-4 py-3 text-lg ' +
          (dataSufficient ? 'bg-green-100 text-green-950' : 'bg-amber-100 text-amber-950')
        }
      >
        {verdict}
      </h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {metrics.map(([label, value]) => (
          <Card key={label} className="gap-1 bg-muted/60 px-4 py-3 shadow-none">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </Card>
        ))}
      </dl>
      <Card className="gap-3 px-4 py-3 shadow-none">
        <h3>
          Докупка и эксплуатация
          {cost?.horizonYears != null ? ' · ' + formatNumber(cost.horizonYears) + ' лет' : ''}
        </h3>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {additions.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {alternatives && (
        <Card className="gap-3 px-4 py-3 shadow-none">
          <h3>Варианты размещения</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {alternatives.fp8?.totalGb != null && (
              <li>
                При FP8 требуется {formatNumber(alternatives.fp8.totalGb, 1)} ГБ видеопамяти
                {alternatives.fp8.fits === true ? '. Модель помещается.' : '.'}
              </li>
            )}
            {fittingQuantizationOptions(alternatives).map(
              ({ weightsPrecision, kvPrecision, detail }) =>
                weightsPrecision === alternatives.fp8?.weightsPrecision &&
                kvPrecision === alternatives.fp8?.kvPrecision &&
                alternatives.fp8?.fits === true &&
                alternatives.fp8.totalGb != null ? null : (
                  <li key={weightsPrecision}>
                    Веса в {weightsPrecision}. {detail}
                  </li>
                )
            )}
            {alternatives.maxFittingContextTokens != null && (
              <li>
                Доступный контекст: {formatNumber(alternatives.maxFittingContextTokens)} токенов.
              </li>
            )}
            {alternatives.recommendedCardsPerServer != null && (
              <li>
                GPU на сервер для размещения модели:{' '}
                {formatNumber(alternatives.recommendedCardsPerServer)}.
              </li>
            )}
          </ul>
        </Card>
      )}
    </section>
  );
}
