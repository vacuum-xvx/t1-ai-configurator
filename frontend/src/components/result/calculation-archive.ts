import { api } from '@/api';

export interface CalculationArchive {
  input: Map<string, string>;
  model: Map<string, string>;
  version: string | undefined;
}

export function archiveNumber(archive: CalculationArchive, field: string) {
  const value = archive.input.get(field);
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function offerLimits(archive: CalculationArchive) {
  const ttftSeconds = archiveNumber(archive, 'load.targetTtftSeconds');
  return {
    ttft: ttftSeconds == null ? null : ttftSeconds * 1000,
    tpot: archiveNumber(archive, 'load.targetTpotMs'),
  };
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
  const reportSections = new Set(['Входные данные', 'Снимок модели', 'Расчёт']);
  for (const [, section, path, value] of rows) {
    if (!reportSections.has(section) || !path || !value) continue;
    const fields = sections.get(section) ?? new Map<string, string>();
    fields.set(path, value);
    sections.set(section, fields);
  }

  const section = (name: string) => sections.get(name) ?? new Map<string, string>();

  return {
    input: section('Входные данные'),
    model: section('Снимок модели'),
    version: section('Расчёт').get('Номер версии настроек'),
  };
}
