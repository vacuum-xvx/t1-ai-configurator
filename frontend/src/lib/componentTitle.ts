import type { ComponentKind, PriceOffer } from '@/lib/priceFeed';

export const componentTitles: Record<
  ComponentKind,
  { title: string; placeholder: string; prefix: RegExp }
> = {
  platform: {
    title: 'Серверная платформа',
    placeholder: 'Например, ESC8000A или SYS-821GE',
    prefix: /^серверная платформа\s+/i,
  },
  cpu: {
    title: 'Процессор',
    placeholder: 'Например, EPYC 9354 или Xeon 6448Y',
    prefix: /^процессор\s+/i,
  },
  ram: {
    title: 'Оперативная память',
    placeholder: 'Например, 64GB DDR5',
    prefix: /^оперативная память\s+/i,
  },
  disk: {
    title: 'Накопитель',
    placeholder: 'Например, 3.84TB U.2',
    prefix: /^(ssd-накопитель|жесткий диск)\s+/i,
  },
  nic: {
    title: 'Сетевая карта',
    placeholder: 'Например, ConnectX-7 или 100GBE',
    prefix: /^сетевая карта\s+/i,
  },
};

/** Название без вводного слова: «Процессор AMD EPYC 9354P …» → «AMD EPYC 9354P …». */
export function shortTitle(kind: ComponentKind, title: string) {
  return title.replace(componentTitles[kind].prefix, '').trim();
}

/** Быстрые фильтры под серверы: проверены на живых прайсах, у каждого есть позиции с ценой. */
// Кавычки – искать фразу целиком: «"epyc 9"» не найдёт EPYC 4245P по «3.9GHz»
export const componentPresets: Record<ComponentKind, [label: string, query: string][]> = {
  platform: [
    ['Supermicro', 'supermicro'],
    ['ASUS', 'asus'],
    ['Gigabyte', 'gigabyte'],
  ],
  cpu: [
    ['AMD EPYC 9004/9005', '"epyc 9"'],
    ['Xeon Platinum', '"xeon platinum"'],
    ['Xeon Gold', '"xeon gold"'],
  ],
  ram: [
    ['64 ГБ DDR5', '"64gb ddr5"'],
    ['96 ГБ DDR5', '"96gb ddr5"'],
    ['128 ГБ DDR5', '"128gb ddr5"'],
    ['DDR5 ECC', '"ddr5 ecc"'],
  ],
  disk: [
    ['NVMe U.2', 'u.2'],
    ['HDD', 'жесткий'],
  ],
  nic: [
    ['100G', '100gbe'],
    ['200G', '200gbe'],
    ['400G', '400g'],
    ['ConnectX', 'connectx'],
  ],
};

/** Сколько штук предложить сразу: типовой сервер под 8 GPU – 2 CPU, 16 модулей памяти, 2 диска. */
export const componentDefaultQuantity: Record<ComponentKind, number> = {
  platform: 1,
  cpu: 2,
  ram: 16,
  disk: 2,
  nic: 1,
};

export const componentLabels: Record<ComponentKind, string> = {
  platform: 'Платформа',
  cpu: 'CPU',
  ram: 'ОЗУ',
  disk: 'Диски',
  nic: 'Сеть',
};

/** Поля сборки, которые задаёт деталь из прайса (значения – как в форме каталога). */
export function componentFields(
  kind: ComponentKind,
  offer: PriceOffer,
  quantity: number
): Record<string, string | number> {
  const { extra } = offer;
  const name = shortTitle(kind, offer.title);
  const fields: Record<string, string | number | null | undefined> = {};
  if (kind === 'platform') {
    fields.name = name;
    fields.manufacturer = offer.brand || name.split(' ')[0];
  } else if (kind === 'cpu') {
    fields.cpuModel = name;
    fields.cpuCount = quantity;
    fields.cpuTdpW = extra.tdpW;
  } else if (kind === 'ram') {
    fields.ramGb = extra.moduleGb != null ? extra.moduleGb * quantity : null;
  } else if (kind === 'disk') {
    fields.storage = quantity + ' × ' + name;
    fields.storageTb =
      extra.capacityTb != null ? Math.round(extra.capacityTb * quantity * 100) / 100 : null;
  } else {
    fields.network =
      quantity +
      ' × ' +
      (extra.ports != null && extra.portSpeed
        ? extra.ports + ' × ' + extra.portSpeed + ' – '
        : '') +
      name;
  }
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value != null && value !== '')
  ) as Record<string, string | number>;
}

export type PriceLine = {
  kind: ComponentKind | null;
  title: string;
  quantity: number;
  /** Сумма за все штуки; null – цена неизвестна. */
  totalRub: number | null;
};

const money = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
// В названиях деталей бывают свои скобки ([E810CQDA2BLK]) – заметка кончается на «₽]» или «неизвестна]»
const NOTE = /\n?\[Цена из прайсов[\s\S]*?(?:₽|неизвестна)\]/;

/** «[Цена из прайсов, дата: CPU: AMD EPYC 9124 × 2 – 148 972 ₽; …]» – откуда цифра цены. */
export function buildPriceNote(lines: PriceLine[]) {
  return (
    '[Цена из прайсов, ' +
    new Date().toLocaleDateString('ru-RU') +
    ': ' +
    lines
      .map(
        ({ kind, title, quantity, totalRub }) =>
          (kind ? componentLabels[kind] + ': ' : '') +
          title +
          (quantity > 1 ? ' × ' + quantity : '') +
          ' – ' +
          (totalRub == null ? 'цена неизвестна' : money.format(totalRub) + ' ₽')
      )
      .join('; ') +
    ']'
  );
}

/** Заменить заметку о цене в комментарии, остальной текст оставить. */
export function withPriceNote(comment: string | null | undefined, note: string) {
  const rest = String(comment ?? '')
    .replace(NOTE, '')
    .trim();
  return rest ? rest + '\n' + note : note;
}

// В старых заметках вида детали нет – угадываем по названию
function guessKind(title: string): ComponentKind {
  if (/epyc|xeon|ryzen|processor|процессор/i.test(title)) return 'cpu';
  if (/ddr\d|rdimm|lrdimm|\b\d+\s?gb\b.*(ecc|reg)/i.test(title)) return 'ram';
  if (/connectx|e810|qsfp|sfp\+?|\bgbe\b|ethernet|infiniband|сетев/i.test(title)) return 'nic';
  if (/ssd|hdd|nvme|\d+(\.\d+)?\s?tb\b|накопит|диск/i.test(title)) return 'disk';
  return 'platform';
}

/** Состав цены из комментария сборки; пусто – заметки нет. */
export function parsePriceNote(comment: string | null | undefined): PriceLine[] {
  const body = String(comment ?? '')
    .match(NOTE)?.[0]
    .replace(/^\n?\[Цена из прайсов[^:]*:\s*/, '')
    .slice(0, -1);
  if (!body) return [];
  const labels = Object.entries(componentLabels) as [ComponentKind, string][];
  return body.split(/;\s*/).flatMap((part) => {
    const match = part.match(/^(.*?)(?:\s×\s(\d+))?\s–\s(.+)$/);
    if (!match) return [];
    let title = match[1].trim();
    const label = labels.find(([, text]) => title.startsWith(text + ': '));
    if (label) title = title.slice(label[1].length + 2);
    const price = Number(match[3].replace(/[^\d,]/g, '').replace(',', '.'));
    return [
      {
        kind: label ? label[0] : guessKind(title),
        title,
        quantity: Number(match[2] ?? 1),
        totalRub: /\d/.test(match[3]) && Number.isFinite(price) ? price : null,
      },
    ];
  });
}
