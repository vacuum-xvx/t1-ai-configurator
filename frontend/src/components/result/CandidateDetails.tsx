import type { ReactNode } from 'react';
import type { CostDetails, PlacementDetails, YearCost } from '@/api-types';
import { InfoHint } from '@/components/ui/info-hint';
import { formatMoney, formatNumber, type CandidateRow } from './result-data';

function unit(value: unknown, suffix: string, digits = 1) {
  const text = formatNumber(value, digits);
  return text === '–' ? text : text + ' ' + suffix;
}

function rackHeight(placement?: PlacementDetails | null) {
  if (placement?.serverHeightU == null) return '–';
  // U – юнит, стандартная высота в стойке (44,45 мм). Нет высоты в каталоге – прикинули по картам
  return (
    placement.serverHeightU +
    'U' +
    (placement.serverHeightEstimated ? ' – примерно, по числу карт (в каталоге высоты нет)' : '')
  );
}

/** «4 – по месту» или «5 – по питанию»: во что упёрлась стойка. */
function rackFit(placement?: PlacementDetails | null) {
  const fit = formatNumber(placement?.serversPerRack);
  const { serversPerRackByPower: power, serversPerRackBySpace: space } = placement ?? {};
  if (power == null || space == null) return fit;
  if (power === space) return fit + ' – питание и место';
  return fit + (space < power ? ' – по месту' : ' – по питанию');
}

function DetailsGroup({
  title,
  hint,
  entries,
}: {
  title: string;
  hint?: ReactNode;
  entries: [string, ReactNode][];
}) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-background p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        {title}
        {hint && <InfoHint>{hint}</InfoHint>}
      </h3>
      <dl className="grid gap-1 text-sm">
        {entries.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 [overflow-wrap:anywhere]">
            <dt className="min-w-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function CostTable({
  title,
  firstColumn,
  columns,
  rows,
}: {
  title: string;
  firstColumn: string;
  columns: [string, string][];
  rows: ({ key: string | number | null | undefined; label: ReactNode } & Record<
    string,
    ReactNode
  >)[];
}) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-background p-4">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <div className="min-w-0">
        <table className="w-full table-fixed text-sm [overflow-wrap:anywhere]">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="pb-2 pr-3 text-left font-medium">
                {firstColumn}
              </th>
              {columns.map(([label]) => (
                <th key={label} scope="col" className="px-2 pb-2 text-right font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, ...values }) => (
              <tr key={key} className="border-b border-border last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  {label}
                </th>
                {columns.map(([label, key]) => (
                  <td key={label} className="px-2 py-2 text-right tabular-nums">
                    {formatMoney(values[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function costArticles(cost?: CostDetails | null, yearlyCosts?: YearCost[] | null) {
  if (!cost) return [];

  const years = cost.horizonYears == null ? null : Number(cost.horizonYears);
  const completeSchedule = years == null || yearlyCosts?.length === years ? yearlyCosts : null;

  function periodTotal(
    field: keyof YearCost,
    perYearRub: number | null | undefined,
    chargedYears = years
  ) {
    const amounts = completeSchedule?.map((year) => year[field]) ?? [];
    if (amounts.length && amounts.every((amount) => amount != null)) {
      return amounts.reduce((total, amount) => total + Number(amount), 0);
    }
    return perYearRub != null && chargedYears != null ? perYearRub * chargedYears : null;
  }

  return [
    {
      key: 'electricity',
      label: 'Электроэнергия',
      perYearRub: cost.electricityPerYearRub,
      totalRub: periodTotal('electricityRub', cost.electricityPerYearRub),
    },
    {
      key: 'warranty',
      label: 'Гарантия',
      perYearRub: cost.warrantyPerYearRub,
      totalRub: periodTotal(
        'warrantyRub',
        cost.warrantyPerYearRub,
        years == null ? null : Math.max(0, years - 1)
      ),
    },
    ...(cost.costItems?.length
      ? cost.costItems.map((item) => ({
          ...item,
          key: 'cost-' + item.name,
          label: item.name,
          totalRub:
            item.totalRub ??
            (item.perYearRub != null && years != null ? item.perYearRub * years : null),
        }))
      : [
          {
            key: 'other',
            label: 'Прочие расходы',
            perYearRub: cost.otherCostsPerYearRub,
            totalRub: periodTotal('otherCostsRub', cost.otherCostsPerYearRub),
          },
        ]),
  ];
}

export default function CandidateDetails({ row }: { row: CandidateRow }) {
  const { memory, placement, performance, cost, yearlyCosts } = row;
  if (!memory && !placement && !performance && !cost) {
    return (
      <p className="text-sm text-muted-foreground">
        Детализация для этого варианта пока недоступна в API.
      </p>
    );
  }

  const annualCosts = costArticles(cost, yearlyCosts);
  const hasAnnualCosts = annualCosts.some(
    (item) => item.perYearRub != null || item.totalRub != null
  );

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 [contain:inline-size]">
      <div className="grid gap-3 md:grid-cols-3">
        {memory && (
          <DetailsGroup
            title="Видеопамять на копию"
            entries={[
              ['Веса', unit(memory.weightsGb, 'ГБ')],
              ['KV-кэш', unit(memory.kvGb, 'ГБ')],
              ['Требуется всего', unit(memory.totalGb, 'ГБ')],
              ['Доступно', unit(memory.availableGb, 'ГБ')],
              [
                'Свободно',
                unit(
                  memory.availableGb != null && memory.totalGb != null
                    ? memory.availableGb - memory.totalGb
                    : null,
                  'ГБ'
                ),
              ],
              [
                'Занято',
                unit(
                  memory.availableGb && memory.totalGb != null
                    ? (memory.totalGb / memory.availableGb) * 100
                    : null,
                  '%',
                  0
                ),
              ],
              [
                'Доступно на карту',
                unit(
                  memory.availableGb != null && placement?.cardsPerCopy
                    ? memory.availableGb / placement.cardsPerCopy
                    : null,
                  'ГБ'
                ),
              ],
            ]}
          />
        )}
        {placement && (
          <DetailsGroup
            title="Копии и скорость"
            hint="Копия – один запущенный экземпляр модели со всеми весами. Копий нужно столько, чтобы выдержать нагрузку: по сессиям или по RPS, что больше. Резервная (N+1) подменит упавшую."
            entries={[
              ['По RPS', formatNumber(placement.rpsCopies)],
              ['По сессиям', formatNumber(placement.sessionCopies)],
              ['Резервные', formatNumber(placement.reserveCopies)],
              ['Всего', formatNumber(placement.totalCopies)],
              ['Сессий на копию', formatNumber(row.sessionsPerCopy)],
              ['RPS одной копии', formatNumber(performance?.rps, 1)],
              [
                'RPS всего / цель',
                formatNumber(performance?.achievedRps ?? row.achievedRps, 1) +
                  ' / ' +
                  formatNumber(performance?.targetRps, 1),
              ],
              ['TTFT p99', unit(row.ttftMs, 'мс', 0)],
              ['TPOT p99', unit(row.tpotMs, 'мс', 1)],
              ['Генерация', unit(performance?.throughput, 'ток/с', 0)],
            ]}
          />
        )}
        {(placement || performance) && (
          <DetailsGroup
            title="Карты, серверы, стойки"
            hint={
              <>
                Карт всего = копий × карт на копию. Копия не делится между серверами, поэтому
                серверов = копий ÷ копий в сервере, с округлением вверх: последний сервер может быть
                неполным. Серверов в стойке – меньшее из двух: сколько полных серверов влезает в
                лимит мощности стойки (в форме расчёта или в настройках) и сколько по месту (высота
                стойки минус место под сеть и питание, делённое на высоту сервера). Стоек = серверов
                ÷ серверов в стойке, вверх. Общая мощность – по фактическим картам.
              </>
            }
            entries={[
              ['Карт на копию', formatNumber(placement?.cardsPerCopy)],
              ['Карт всего', formatNumber(placement?.totalCards)],
              (placement?.serversPerCopy ?? 1) > 1
                ? ([
                    'Серверов на копию',
                    formatNumber(placement?.serversPerCopy) +
                      ' по ' +
                      formatNumber(
                        (placement?.cardsPerCopy ?? 0) / (placement?.serversPerCopy ?? 1)
                      ) +
                      ' GPU',
                  ] as [string, string])
                : (['Максимум копий на сервер', formatNumber(placement?.copiesPerServer)] as [
                    string,
                    string,
                  ]),
              ['Серверов всего', formatNumber(placement?.servers)],
              ['Мощность полного сервера', unit(placement?.serverPowerKw, 'кВт')],
              ['Высота сервера', rackHeight(placement)],
              ['Серверов в стойке', rackFit(placement)],
              ['Стоек', formatNumber(placement?.racks)],
              ['Мощность всего', unit(placement?.totalPowerKw, 'кВт')],
            ]}
          />
        )}
      </div>
      {hasAnnualCosts && (
        <CostTable
          title="Затраты по статьям"
          firstColumn="Статья"
          columns={[
            ['В год', 'perYearRub'],
            ['За весь период', 'totalRub'],
          ]}
          rows={annualCosts}
        />
      )}
      {yearlyCosts && yearlyCosts.length > 0 && (
        <CostTable
          title="Затраты по годам"
          firstColumn="Год"
          columns={[
            ['CAPEX', 'capexRub'],
            ['Электроэнергия', 'electricityRub'],
            ['Гарантия', 'warrantyRub'],
            ['Прочие расходы', 'otherCostsRub'],
            ['Итого', 'totalRub'],
          ]}
          rows={yearlyCosts.map((year) => ({
            ...year,
            key: year.year,
            label: formatNumber(year.year),
          }))}
        />
      )}
    </div>
  );
}
