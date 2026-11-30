// Экран 3 «Сравнение» — A: 22 карты H200, B: 32 карты H100
export const variants = {
  a: { title: 'A', name: '22 карты H200', servers: '3 сервера' },
  b: { title: 'B', name: '32 карты H100', servers: '4 сервера' },
};

export const conclusion =
  'Вариант A дешевле на 40,7 млн руб. за 5 лет (−21,4 %) и держит ту же нагрузку на 10 картах меньше';

// best: 'min' — лучше меньше, 'max' — лучше больше, null — не сравниваем
export const rows = [
  { label: 'Требуемая видеопамять', a: 182.5, b: 182.5, unit: 'ГБ', digits: 1, best: null },
  { label: 'Доступная видеопамять', a: 253.8, b: 288.0, unit: 'ГБ', digits: 1, best: 'max' },
  { label: 'Throughput', a: 6636, b: 6484, unit: 'ток/с', digits: 0, best: 'max' },
  { label: 'TTFT p99', a: 214, b: 107, unit: 'мс', digits: 0, best: 'min' },
  { label: 'TPOT p99', a: 24, b: 17, unit: 'мс', digits: 0, best: 'min' },
  { label: 'RPS', a: 13.0, b: 12.8, unit: '', digits: 1, best: 'max' },
  { label: 'Карт', a: 22, b: 32, unit: '', digits: 0, best: 'min' },
  { label: 'Серверов', a: 3, b: 4, unit: '', digits: 0, best: 'min' },
  { label: 'Стоек', a: 3, b: 4, unit: '', digits: 0, best: 'min' },
  { label: 'Мощность', a: 23.4, b: 31.2, unit: 'кВт', digits: 1, best: 'min' },
  { label: 'CAPEX', a: 95.7, b: 121.2, unit: 'млн руб.', digits: 1, best: 'min' },
  { label: 'TCO за 5 лет', a: 149.2, b: 189.9, unit: 'млн руб.', digits: 1, best: 'min' },
];

// График 1: TCO накопительно по годам, млн руб.
export const tcoByYear = {
  labels: ['1-й год', '2-й год', '3-й год', '4-й год', '5-й год'],
  a: [98.7, 111.3, 124.0, 136.6, 149.2],
  b: [125.3, 141.4, 157.6, 173.8, 189.9],
};

// График 2: CAPEX и эксплуатация за 5 лет, млн руб.
export const costSplit = [
  { name: 'A · 22 карты H200', values: [95.7, 53.5] },
  { name: 'B · 32 карты H100', values: [121.2, 68.7] },
];
