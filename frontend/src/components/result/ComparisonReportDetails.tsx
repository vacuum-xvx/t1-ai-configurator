import type { ReactNode } from 'react';
import type { CalculationArchive } from './calculation-archive';
import { configurationLabel, type CandidateRow } from './result-data';

export interface ReportVariant {
  calculationId: number | string;
  candidate: CandidateRow;
  archive: CalculationArchive;
  settingsVersion: number | null | undefined;
  settingsVersionId: number | null | undefined;
}

interface ReportRow {
  key?: string;
  label: string;
  a: ReactNode;
  b: ReactNode;
}

const missing = 'нет данных';
const scenarios: Record<string, string> = {
  NEW_SELECTION: 'Новый расчёт',
  OWN_EQUIPMENT: 'Своё оборудование',
};
const settingsLabels: Record<string, string> = {
  card_memory_share: 'Доля видеопамяти под модель',
  activation_runtime_reserve: 'Запас на активации',
  ttft_k: 'Поправка для TTFT',
  tpot_k: 'Поправка для TPOT',
  rps_reserve: 'Запас по RPS',
  n_plus_one: 'Запасной экземпляр (N+1)',
  rack_power_limit_kw: 'Лимит стойки',
  horizon_years: 'Горизонт TCO',
  pue: 'PUE',
  electricity_tariff: 'Тариф на электроэнергию',
  warranty_rate: 'Доля затрат на гарантию в год',
  warranty_percent: 'Доля затрат на гарантию в год',
};
const costUnits: Record<string, string> = {
  FIXED_PER_YEAR: '₽ в год',
  PER_SERVER_PER_YEAR: '₽ за сервер в год',
  PER_RACK_PER_YEAR: '₽ за стойку в год',
  CAPEX_PERCENT_PER_YEAR: '% от CAPEX в год',
};

const inputFields = [
  ['weightsPrecision', 'Точность весов'],
  ['kvPrecision', 'Точность KV-кэша'],
  ['load.inputTokens', 'Токенов на входе'],
  ['load.outputTokens', 'Токенов на выходе'],
  ['load.contextTokens', 'Контекст, токенов'],
  ['load.totalSessions', 'Сессий всего'],
  ['load.sessionsPerCopy', 'Сессий на копию'],
  ['load.targetRps', 'Целевой RPS'],
  ['load.targetTtftSeconds', 'Целевой TTFT, с'],
  ['load.targetTpotMs', 'Целевой TPOT, мс'],
  ['equipment.cardsPerServer', 'Установлено GPU на сервер'],
  ['equipment.servers', 'Имеющиеся серверы'],
  ['equipment.racks', 'Имеющиеся стойки'],
  ['comment', 'Комментарий к расчёту'],
];

function decimal(value: string) {
  return /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) ? value.replace('.', ',') : value;
}

function sourceLabel(source?: string, date?: string) {
  return [source, date].filter(Boolean).join(', ');
}

function ModelSource({ variant }: { variant: ReportVariant }) {
  const { model } = variant.archive;
  return sourceLabel(model.get('source'), model.get('sourceDate')) || missing;
}

function SettingsVersion({ variant }: { variant: ReportVariant }) {
  const version = variant.archive.version ?? variant.settingsVersion;
  if (version != null) return '№ ' + version;
  if (variant.settingsVersionId != null) return 'ID ' + variant.settingsVersionId;
  return missing;
}

function SettingValue({ setting }: { setting?: Map<string, string> }) {
  const value = setting?.get('value');
  if (value == null) return missing;
  const source = sourceLabel(setting?.get('source'), setting?.get('sourceDate'));
  return (
    <>
      {[decimal(value), setting?.get('unit')].filter(Boolean).join(' ')}
      {source && <small>{source}</small>}
      {setting?.get('comment') && <small>{setting.get('comment')}</small>}
    </>
  );
}

function CostValue({ cost }: { cost?: Map<string, string> }) {
  const value = cost?.get('value');
  const type = cost?.get('calculationType');
  if (value == null) return missing;
  return [decimal(value), type && (costUnits[type] ?? type)].filter(Boolean).join(' ');
}

function inputRows(a: ReportVariant, b: ReportVariant): ReportRow[] {
  const scenario = (variant: ReportVariant) => {
    const value = variant.archive.input.get('scenario');
    return value ? (scenarios[value] ?? value) : missing;
  };

  return [
    { label: 'Расчёт', a: '№ ' + a.calculationId, b: '№ ' + b.calculationId },
    {
      label: 'Версия настроек',
      a: <SettingsVersion variant={a} />,
      b: <SettingsVersion variant={b} />,
    },
    { label: 'Сценарий', a: scenario(a), b: scenario(b) },
    {
      label: 'Модель',
      a: a.archive.model.get('name') ?? a.candidate.modelName,
      b: b.archive.model.get('name') ?? b.candidate.modelName,
    },
    {
      label: 'Конфигурация',
      a: configurationLabel(a.candidate),
      b: configurationLabel(b.candidate),
    },
    ...inputFields.flatMap(([field, label]) => {
      const first = a.archive.input.get(field);
      const second = b.archive.input.get(field);
      return first || second
        ? [{ label, a: first && decimal(first), b: second && decimal(second) }]
        : [];
    }),
  ];
}

function ReportTable({ rows }: { rows: ReportRow[] }) {
  return (
    <table className="comparison-report-data">
      <thead>
        <tr>
          <th scope="col">Параметр</th>
          <th scope="col">A</th>
          <th scope="col">B</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, label, a, b }) => (
          <tr key={key ?? label}>
            <th scope="row">{label}</th>
            <td>{a || missing}</td>
            <td>{b || missing}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BenchmarkSources({ variant }: { variant: ReportVariant }) {
  if (!variant.candidate.tests.length) return missing;
  return (
    <ul>
      {variant.candidate.tests.map((test, index) => {
        const archived = test.id == null ? undefined : variant.archive.tests.get(String(test.id));
        const name = [test.id != null ? 'Тест № ' + test.id : null, test.name]
          .filter(Boolean)
          .join(' ');
        const facts = [
          test.sourceType ?? archived?.get('sourceType'),
          [archived?.get('runtime'), archived?.get('runtimeVersion')].filter(Boolean).join(' '),
          archived?.get('measuredAt'),
        ].filter(Boolean);
        const link =
          test.id == null ? undefined : new URL('/tests/' + test.id, location.origin).href;
        return (
          <li key={test.id ?? index}>
            {link ? <a href={link}>{name}</a> : name || 'Тест'}
            {facts.length > 0 && <small>{facts.join(', ')}</small>}
          </li>
        );
      })}
    </ul>
  );
}

export default function ComparisonReportDetails({ a, b }: { a: ReportVariant; b: ReportVariant }) {
  const settings = new Set([...a.archive.settings.keys(), ...b.archive.settings.keys()]);
  const costs = new Set([...a.archive.costs.keys(), ...b.archive.costs.keys()]);
  const assumptionRows = [
    ...[...settings].map((key) => ({
      key: 'setting-' + key,
      label: settingsLabels[key] ?? key,
      a: <SettingValue setting={a.archive.settings.get(key)} />,
      b: <SettingValue setting={b.archive.settings.get(key)} />,
    })),
    ...[...costs].map((name) => ({
      key: 'cost-' + name,
      label: name,
      a: <CostValue cost={a.archive.costs.get(name)} />,
      b: <CostValue cost={b.archive.costs.get(name)} />,
    })),
  ];

  return (
    <>
      <section>
        <h2>Входные данные</h2>
        <ReportTable rows={inputRows(a, b)} />
        {(!a.archive.input.size || !b.archive.input.size) && (
          <p>Часть входных данных отсутствует в выгрузке сохранённого расчёта.</p>
        )}
      </section>
      <section>
        <h2>Источники</h2>
        <ReportTable
          rows={[
            {
              label: 'Источник характеристик модели',
              a: <ModelSource variant={a} />,
              b: <ModelSource variant={b} />,
            },
            {
              label: 'Использованные тесты',
              a: <BenchmarkSources variant={a} />,
              b: <BenchmarkSources variant={b} />,
            },
            {
              label: 'Статус TTFT',
              a: a.candidate.speed.ttft.text,
              b: b.candidate.speed.ttft.text,
            },
            {
              label: 'Статус TPOT',
              a: a.candidate.speed.tpot.text,
              b: b.candidate.speed.tpot.text,
            },
          ]}
        />
      </section>
      <section>
        <h2>Допущения</h2>
        <p>
          Эксплуатационные затраты равны TCO минус CAPEX. Для линий с пометкой «оценка» затраты без
          гарантии распределены равномерно по годам.
        </p>
        {assumptionRows.length > 0 ? <ReportTable rows={assumptionRows} /> : <p>{missing}</p>}
      </section>
    </>
  );
}
