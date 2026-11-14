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

// Разница со знаком: −40,7 / +3 / 0
export function diff(value, digits = 0) {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${num(Math.abs(value), digits)}`;
}
