import type { AiModel } from '@/api-types';

export const normFamily = (value: string) => value.toLowerCase().replace(/[\s_\-.]+/g, '');

export type ModelScope = 'all' | 'families' | 'models';

/** Популярные семейства открытых моделей. Совпадение – по вхождению в HF ID или название. */
export const MODEL_FAMILY_PRESETS = [
  'Qwen3',
  'Qwen2.5',
  'Llama-3',
  'DeepSeek',
  'Mistral',
  'Gemma',
  'GLM',
  'gpt-oss',
  'Phi',
  'Nemotron',
];

const norm = normFamily;

export function scopeOf(supportsAll: boolean, families: string[]): ModelScope {
  if (supportsAll) return 'all';
  return families.length > 0 ? 'families' : 'models';
}

export function familyMatches(family: string, model: Pick<AiModel, 'name' | 'hfId'>): boolean {
  return norm(`${model.hfId ?? ''} ${model.name}`).includes(norm(family));
}

/** Сервер хранит семейства в нижнем регистре – показываем как в списке популярных. */
export function familyLabel(family: string): string {
  return MODEL_FAMILY_PRESETS.find((preset) => norm(preset) === norm(family)) ?? family;
}
