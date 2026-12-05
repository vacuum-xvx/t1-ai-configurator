import { api } from '@/api';

export interface CalculationArchive {
  input: Map<string, string>;
  model: Map<string, string>;
  settings: Map<string, Map<string, string>>;
  tests: Map<string, Map<string, string>>;
  costs: Map<string, Map<string, string>>;
  version: string | undefined;
}

function readCsv(text: string) {
  const csv = text.replace(/^\ufeff/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (character === '"') {
      if (quoted && csv[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && character === ';') {
      row.push(field);
      field = '';
    } else if (!quoted && (character === '\n' || character === '\r')) {
      rows.push([...row, field]);
      if (character === '\r' && csv[index + 1] === '\n') index += 1;
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error('Выгрузка расчёта содержит незакрытое поле.');
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

function indexedRecords(section: Map<string, string>) {
  const records = new Map<string, Map<string, string>>();
  for (const [path, value] of section) {
    const match = /^\[(\d+)\]\.([^.]+)$/.exec(path);
    if (!match) continue;

    const [, index, field] = match;
    const record = records.get(index) ?? new Map<string, string>();
    record.set(field, value);
    records.set(index, record);
  }
  return [...records.values()];
}

export async function loadCalculationArchive(
  id: string | number,
  signal: AbortSignal
): Promise<CalculationArchive> {
  const file = await api.exportCalculationCsv(id, signal);
  const [header, ...rows] = readCsv(await file.text());
  if (header?.join(';') !== 'Тип;Раздел;Показатель;Значение;Единица измерения') {
    throw new Error('Выгрузка расчёта имеет неизвестный формат.');
  }

  const sections = new Map<string, Map<string, string>>();
  for (const [, section, path, value] of rows) {
    if (!section || !path || !value) continue;
    const fields = sections.get(section) ?? new Map<string, string>();
    fields.set(path, value);
    sections.set(section, fields);
  }

  const section = (name: string) => sections.get(name) ?? new Map<string, string>();
  const settings = new Map<string, Map<string, string>>();
  for (const record of indexedRecords(section('Настройки на момент расчёта'))) {
    const key = record.get('key') ?? record.get('settingKey');
    if (key) settings.set(key, record);
  }
  const tests = new Map<string, Map<string, string>>();
  for (const record of indexedRecords(section('Тесты на момент расчёта'))) {
    const testId = record.get('id');
    if (testId) tests.set(testId, record);
  }
  const costs = new Map<string, Map<string, string>>();
  for (const record of indexedRecords(section('Статьи расходов на момент расчёта'))) {
    const name = record.get('name');
    if (name && record.get('enabled') === 'true') costs.set(name, record);
  }

  return {
    input: section('Входные данные'),
    model: section('Снимок модели'),
    settings,
    tests,
    costs,
    version: section('Расчёт').get('Номер версии настроек'),
  };
}
