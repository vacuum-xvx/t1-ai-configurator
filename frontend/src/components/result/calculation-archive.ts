import { api } from '@/api';
import type { CalculationInput } from '@/api-types';
import { csvNumber, downloadCalculationCsv } from './result-data';

const archiveHeader = 'Тип;Раздел;Показатель;Значение;Единица измерения';
const resultSections = new Set([
  'Выбранный вариант',
  'Все подходящие кандидаты',
  'Итоговые показатели',
]);
const unitlessResultMetrics = new Set(['throughput', 'rps', 'ttftK', 'tpotK']);
const internalResultFields = new Set([
  'scenario',
  'сценарий',
  'сценарийрасчета',
  'calculationtype',
  'типрасчета',
  'sourcetype',
  'типисточника',
  'quantizationmethod',
  'методквантования',
]);

export interface CalculationArchive {
  input: Map<string, string>;
  model: Map<string, string>;
  version: string | undefined;
}

export function archiveNumber(archive: CalculationArchive, field: string) {
  const value = archive.input.get(field);
  if (!value) return null;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

export function offerLimits(archive: CalculationArchive, load: CalculationInput['load']) {
  const ttftSeconds = load?.targetTtftSeconds ?? archiveNumber(archive, 'load.targetTtftSeconds');
  return {
    ttft: ttftSeconds == null ? null : ttftSeconds * 1000,
    tpot: load?.targetTpotMs ?? archiveNumber(archive, 'load.targetTpotMs'),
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

export async function downloadResultCsv(fileName: string, file: Blob) {
  const [header, ...records] = readCsv(await file.text());
  if (header?.join(';') !== archiveHeader) {
    throw new Error('Выгрузка расчёта имеет неизвестный формат.');
  }

  const visibleRecords = records.filter(([, section, field, value]) => {
    const name = field
      ?.split('.')
      .at(-1)
      ?.toLowerCase()
      .replaceAll('ё', 'е')
      .replace(/\[\d+\]|[\s_]/g, '');
    const isSettingsComment =
      section === 'Настройки на момент расчёта' && (name === 'comment' || name === 'комментарий');
    return (
      !internalResultFields.has(name ?? '') &&
      !isSettingsComment &&
      !/^(true|false)$/i.test(value?.trim() ?? '')
    );
  });

  const formatted = visibleRecords.map((record) => {
    const [type, section, field, value, unit] = record;
    if (!value) return record;

    if (type === 'Метаданные' && section === 'Расчёт' && field === 'Дата создания') {
      const date = value.replace(/(T\d{2}:\d{2}:\d{2})\.\d+(?=(?:Z|[+-]\d{2}:?\d{2})?$)/i, '$1');
      return [type, section, field, date, unit];
    }

    const metric = field.split('.').at(-1) ?? '';
    if (
      type === 'Данные' &&
      resultSections.has(section) &&
      (unit || unitlessResultMetrics.has(metric)) &&
      /^-?\d+(?:[.,]\d+(?:e[+-]?\d+)?|e[+-]?\d+)$/i.test(value)
    ) {
      const number = Number(value.replace(',', '.'));
      if (Number.isFinite(number) && Math.abs(number) <= Number.MAX_SAFE_INTEGER) {
        return [type, section, field, csvNumber(number, 2), unit];
      }
    }

    return record;
  });

  downloadCalculationCsv(fileName, [header, ...formatted]);
}

export async function loadCalculationArchive(
  id: string | number,
  signal: AbortSignal
): Promise<CalculationArchive> {
  // Нужны только вход, снимок модели и версия настроек – тысячи вариантов не качаем
  const file = await api.exportCalculationCsv(id, signal, false);
  const [header, ...rows] = readCsv(await file.text());
  if (header?.join(';') !== archiveHeader) {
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
