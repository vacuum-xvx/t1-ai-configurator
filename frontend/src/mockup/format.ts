// Форматы макета: десятичная запятая и пробел между разрядами (локаль ru-RU)
const formatters = new Map<string, Intl.NumberFormat>();

function formatter(min: number, max: number) {
  const key = `${min}-${max}`;
  let result = formatters.get(key);
  if (!result) {
    result = new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    });
    formatters.set(key, result);
  }
  return result;
}

// Число с фиксированным количеством знаков после запятой
export const num = (value: number, digits = 0) => formatter(digits, digits).format(value);

// Деньги — млн руб. с одним-двумя знаками
export const rub = (value: number) => `${formatter(1, 2).format(value)} млн руб.`;

// Мощность — кВт с одним знаком
export const kw = (value: number) => `${num(value, 1)} кВт`;

// Время — мс целым числом
export const ms = (value: number) => `${num(value, 0)} мс`;

// Карты по-русски: 1 карта, 2 карты, 5 карт
export function cards(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} карта`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} карты`;
  return `${n} карт`;
}

// Параллелизм TP словами: «модель на 2 картах»
export const onCards = (n: number) => (n === 1 ? 'модель на 1 карте' : `модель на ${n} картах`);

// Разница со знаком: −40,7 / +3 / 0
export function diff(value: number, digits = 0) {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${num(Math.abs(value), digits)}`;
}

// Сколько дней назад дата «дд.мм.гггг» из строки источника (на 14.11.2026 — «сегодня» макета); null — даты нет
export function daysOld(text: string | null | undefined, today = new Date(2026, 10, 14)) {
  const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(text ?? '');
  if (!m) return null;
  return Math.round((today.getTime() - new Date(+m[3], +m[2] - 1, +m[1]).getTime()) / 86400000);
}
