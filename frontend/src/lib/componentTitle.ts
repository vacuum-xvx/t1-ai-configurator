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
