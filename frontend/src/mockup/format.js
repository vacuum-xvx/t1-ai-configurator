// Форматы макета: десятичная запятая и пробел между разрядами (локаль ru-RU)
const formatters = new Map();

function formatter(min, max) {
  const key = `${min}-${max}`;
  if (!formatters.has(key)) {
    formatters.set(
      key,
      new Intl.NumberFormat('ru-RU', { minimumFractionDigits: min, maximumFractionDigits: max })
    );
  }
  return formatters.get(key);
}

// Число с фиксированным количеством знаков после запятой
export const num = (value, digits = 0) => formatter(digits, digits).format(value);

// Деньги — млн руб. с одним-двумя знаками
export const rub = (value) => `${formatter(1, 2).format(value)} млн руб.`;

// Мощность — кВт с одним знаком
export const kw = (value) => `${num(value, 1)} кВт`;

// Время — мс целым числом
export const ms = (value) => `${num(value, 0)} мс`;

// Карты по-русски: 1 карта, 2 карты, 5 карт
export function cards(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} карта`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} карты`;
  return `${n} карт`;
}

// Параллелизм TP словами: «модель на 2 картах»
export const onCards = (n) => (n === 1 ? 'модель на 1 карте' : `модель на ${n} картах`);

// Разница со знаком: −40,7 / +3 / 0
export function diff(value, digits = 0) {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${num(Math.abs(value), digits)}`;
}

// Сколько дней назад дата «дд.мм.гггг» из строки источника (на 14.11.2026 — «сегодня» макета); null — даты нет
export function daysOld(text, today = new Date(2026, 10, 14)) {
  const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(text ?? '');
  if (!m) return null;
  return Math.round((today - new Date(+m[3], +m[2] - 1, +m[1])) / 86400000);
}
