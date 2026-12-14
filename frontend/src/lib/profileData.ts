import { api } from '@/api';
import type { CalculationHistoryItem } from '@/api-types';

const normalize = (value?: string | null) => value?.trim().toLowerCase();

export async function getOwnCalculations(
  username: string,
  signal?: AbortSignal,
  limit: number = Infinity
): Promise<CalculationHistoryItem[]> {
  const author = normalize(username);
  const items = new Map<number, CalculationHistoryItem>();

  for (let page = 0; ; page++) {
    const query = new URLSearchParams({ author: username, size: '100', page: String(page) });
    const result = await api.getCalculationHistory(query.toString(), signal);
    for (const item of result.content) {
      if (normalize(item.author) === author) items.set(item.id, item);
      if (items.size === limit) return [...items.values()];
    }
    if (result.last || page + 1 >= result.totalPages) return [...items.values()];
  }
}
