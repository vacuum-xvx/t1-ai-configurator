// Поля ТЗ заказчика → поля мастера расчёта.
import type { CalculationForm } from '@/calculation-form';

export const PRECISIONS = ['', 'BF16', 'FP16', 'FP8', 'INT8', 'INT4', 'FP4', 'NVFP4'];
const LOW_BIT = new Set(['INT4', 'FP4', 'NVFP4']);
/** Сколько токенов ответа закладываем: с рассуждением модель пишет заметно длиннее. */
const ANSWER_TOKENS = 1024;
const REASONING_TOKENS = 4096;

export interface TzValues {
  model: number | null;
  precision: string;
  noLowBit: boolean;
  users: string;
  tokensPerSecond: string;
  ttftSeconds: string;
  context: string;
  prompt: string;
  reasoning: boolean;
}

export const initialTz: TzValues = {
  model: null,
  precision: '',
  noLowBit: false,
  users: '10',
  tokensPerSecond: '20',
  ttftSeconds: '2',
  context: '32768',
  prompt: '16384',
  reasoning: false,
};

const positive = (value: string) => {
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) && number > 0 ? number : null;
};

/** Поля ТЗ → поля мастера. Возвращает ошибки по полям, если что-то не сходится. */
export function tzToForm(values: TzValues): {
  form?: Partial<CalculationForm>;
  errors: Partial<Record<keyof TzValues, string>>;
} {
  const errors: Partial<Record<keyof TzValues, string>> = {};
  const users = positive(values.users);
  const speed = positive(values.tokensPerSecond);
  const ttft = positive(values.ttftSeconds);
  const context = positive(values.context);
  const prompt = positive(values.prompt);
  if (!users || !Number.isInteger(users)) errors.users = 'Целое число больше 0';
  if (!speed) errors.tokensPerSecond = 'Число больше 0';
  if (!ttft) errors.ttftSeconds = 'Число больше 0';
  if (!context) errors.context = 'Число больше 0';
  if (!prompt) errors.prompt = 'Число больше 0';
  if (context && prompt && prompt >= context) errors.prompt = 'Промпт должен быть меньше контекста';
  if (values.noLowBit && LOW_BIT.has(values.precision)) {
    errors.precision = 'ТЗ запрещает квантизацию ниже 8 бит';
  }
  if (Object.keys(errors).length || !users || !speed || !ttft || !context || !prompt) {
    return { errors };
  }

  const request = Math.round(prompt);
  const response = Math.max(
    1,
    Math.min(Math.round(context) - request, values.reasoning ? REASONING_TOKENS : ANSWER_TOKENS)
  );
  const tpotMs = Math.max(5, Math.round(1000 / speed));
  // Каждый пользователь шлёт следующий запрос, как только получил ответ:
  // RPS = пользователи / время одного ответа (TTFT + генерация)
  const answerSeconds = ttft + (response * tpotMs) / 1000;
  const rps = Math.max(0.01, Math.round((users / answerSeconds) * 100) / 100);

  return {
    errors,
    form: {
      ...(values.model != null && { model: String(values.model) }),
      ...(values.precision && { weight_precision: values.precision }),
      sessions: String(users),
      rps: String(rps),
      ttft_ms: String(Math.round(ttft * 1000)),
      tpot_ms: String(tpotMs),
      request: String(request),
      response: String(response),
    },
  };
}
