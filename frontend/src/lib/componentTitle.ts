import type { ComponentKind } from '@/lib/priceFeed';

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
export const componentPresets: Record<ComponentKind, [label: string, query: string][]> = {
  platform: [
    ['Supermicro', 'supermicro'],
    ['ASUS', 'asus'],
    ['Gigabyte', 'gigabyte'],
  ],
  cpu: [
    ['AMD EPYC 9004/9005', 'epyc 9'],
    ['Xeon Platinum', 'xeon platinum'],
    ['Xeon Gold', 'xeon gold'],
  ],
  ram: [
    ['DDR5 ECC', 'ddr5 ecc'],
    ['64 ГБ DDR5', '64gb ddr5'],
    ['96 ГБ DDR5', '96gb ddr5'],
    ['128 ГБ DDR5', '128gb ddr5'],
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
