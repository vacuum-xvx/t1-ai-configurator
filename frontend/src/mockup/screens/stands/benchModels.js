// Модели, доступные для бенчмарка, и оценка их памяти по названию репозитория.
import { BENCH_MODEL_CATALOG } from './utils';
import { useMockup } from '../../store/MockupContext';

// Разрядность по названию репозитория: AWQ/GPTQ — 4 бита, FP8 — 8 бит, иначе BF16
export const quantOf = (id) => (/awq|gptq/i.test(id) ? 'awq' : /fp8/i.test(id) ? 'fp8' : 'bf16');
export const BYTES = { awq: 0.5, fp8: 1, bf16: 2 };

// Список для бенчмарка: готовый набор + модели каталога с HF-ID (в т.ч. добавленные поиском)
export function useBenchModels() {
  const { catalogData } = useMockup();
  const extra = catalogData.models
    .filter((m) => m.hfId && !BENCH_MODEL_CATALOG.some((b) => b.id === m.hfId))
    .map((m) => {
      const n = Number(String(m.n ?? '').replace(',', '.'));
      const quant = quantOf(m.hfId);
      const vram = n ? Math.round(n * BYTES[quant] * 1.2) : 0;
      return { id: m.hfId, quant, vram, tag: n ? `${m.n}B · ~${vram} ГБ` : 'из каталога' };
    });
  return [...BENCH_MODEL_CATALOG, ...extra];
}
