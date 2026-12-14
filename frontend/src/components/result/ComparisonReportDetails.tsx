import type { ReactNode } from 'react';
import type { CalculationInput } from '@/api-types';
import { archiveNumber, offerLimits, type CalculationArchive } from './calculation-archive';
import { formatNumber, type CandidateRow } from './result-data';

export interface ReportVariant {
  calculationId: number | string;
  candidate: CandidateRow;
  archive: CalculationArchive;
  request: CalculationInput | null | undefined;
  settingsVersion: number | null | undefined;
  settingsVersionId: number | null | undefined;
  settingsVersionDate: string | null | undefined;
  catalogSnapshotDate: string | null | undefined;
}

function measurement(value: number | null, unit: string, digits = 0) {
  return value == null ? null : formatNumber(value, digits) + ' ' + unit;
}

export function OfferTask({ variant, heading }: { variant: ReportVariant; heading?: ReactNode }) {
  const { archive, candidate, request } = variant;
  const load = request?.load;
  const model = archive.model.get('name') ?? candidate.modelName;
  const weights = request?.weightsPrecision ?? archive.input.get('weightsPrecision');
  const kv = request?.kvPrecision ?? archive.input.get('kvPrecision');
  const limits = offerLimits(archive, load);
  const inputTokens = load?.inputTokens ?? archiveNumber(archive, 'load.inputTokens');
  const outputTokens = load?.outputTokens ?? archiveNumber(archive, 'load.outputTokens');
  const targetRps = load?.targetRps ?? archiveNumber(archive, 'load.targetRps');
  const totalSessions = load?.totalSessions ?? archiveNumber(archive, 'load.totalSessions');
  const tokens =
    inputTokens == null || outputTokens == null
      ? null
      : 'запрос на ' +
        formatNumber(inputTokens) +
        ' ток., ответ на ' +
        formatNumber(outputTokens) +
        ' ток.';

  const details = [
    ['Модель', [model, weights && 'веса ' + weights, kv && 'KV-кэш ' + kv]],
    [
      'Нагрузка',
      [
        measurement(targetRps, 'запросов/с', 1),
        measurement(totalSessions, 'одновременных сессий'),
        tokens,
      ],
    ],
    [
      'Требования к скорости',
      [
        limits.ttft != null && 'TTFT ≤ ' + formatNumber(limits.ttft) + ' мс',
        limits.tpot != null &&
          'TPOT ≤ ' + formatNumber(limits.tpot, Number.isInteger(limits.tpot) ? 0 : 1) + ' мс',
      ],
    ],
  ] as const;

  return (
    <section>
      {heading ?? <h2>Задача</h2>}
      <table className="offer-kv">
        <tbody>
          {details.map(([label, values]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{values.filter(Boolean).join(', ') || 'нет данных'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function dateLabel(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('ru-RU');
}

export function OfferSources({
  variant,
  priceNote,
}: {
  variant: ReportVariant;
  priceNote: string;
}) {
  const { archive, candidate } = variant;
  const version = archive.version ?? variant.settingsVersion;
  const settingsDate = dateLabel(variant.settingsVersionDate);
  const versionLabel =
    version != null
      ? 'настройки v' + version
      : variant.settingsVersionId != null
        ? 'ID версии настроек ' + variant.settingsVersionId
        : '';
  const settingsReference =
    versionLabel && (settingsDate ? versionLabel + ' от ' + settingsDate : versionLabel);
  const catalogDate = dateLabel(variant.catalogSnapshotDate);
  const calculationReference = [
    'Расчёт по методике Т1',
    settingsReference,
    catalogDate && 'цены и характеристики из каталога на ' + catalogDate,
  ]
    .filter(Boolean)
    .join(', ');
  const tests = candidate.tests.filter(({ id }) => id != null).slice(0, 2);

  return (
    <>
      <p>
        {priceNote}. {calculationReference}. Предложение не является публичной офертой.
      </p>
      {tests.length > 0 && (
        <p>
          Тесты{' '}
          {tests.map(({ id }, index) => (
            <span key={id}>
              {index > 0 && ', '}
              <a href={new URL('/tests/' + id, location.origin).href}>№ {id}</a>
            </span>
          ))}
          .
        </p>
      )}
    </>
  );
}
