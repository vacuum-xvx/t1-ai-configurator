// Выгрузка части весов в ОЗУ (vLLM --cpu-offload-gb): оценка и стенды, где её можно проверить.
// По договорённости с заказчиком подбор и TCO выгрузку не учитывают – только ручной тест на стенде.
import { useEffect, useState } from 'react';
import { api } from '@/api';
import type { Stand } from '@/api-types';

export type OffloadEstimate = {
  /** ГБ с каждой карты – так выгрузку задаёт vLLM. */
  perCard: number;
  /** Всего в ОЗУ: perCard × число карт. */
  total: number;
  /** Не хватает больше, чем весят все веса, – выгрузкой не запустить (KV-кэш остаётся на картах). */
  possible: boolean;
};

/** Выносим дефицит видеопамяти, на карту – целыми ГБ с округлением вверх. */
export function offloadEstimate(
  missingGb: number,
  cards: number,
  weightsGb: number
): OffloadEstimate {
  // Целыми гигабайтами с карты, вверх: чуть больше выгрузки ничему не мешает, а число понятное
  const perCard = Math.ceil((missingGb + 0.05) / cards);
  const total = perCard * cards;
  return { perCard, total, possible: total < weightsGb };
}

/** SSH-стенды на связи с автоуправлением: на них сервис сам запустит vLLM с выгрузкой. */
export function useOffloadStands(enabled: boolean) {
  const [stands, setStands] = useState<Stand[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api.getStands(controller.signal).then(
      (items) =>
        setStands(
          items.filter(
            (stand) => stand.status === 'ONLINE' && stand.ssh?.enabled && stand.ssh.autoManage
          )
        ),
      () => setStands([])
    );
    return () => controller.abort();
  }, [enabled]);
  return stands;
}

/** Хватит ли свободной ОЗУ стенда: вынесенные веса и запас системе – как проверяет исполнитель. */
export function standRamFits(stand: Stand, totalGb: number) {
  const available = stand.ssh?.ramAvailableGb;
  return available == null || available >= totalGb * 1.1 + 4;
}

/** «свободно 120 из 256 ГБ ОЗУ» – для подписи у стенда. */
export function standRamLabel(stand: Stand) {
  const { ramAvailableGb: free, ramTotalGb: total } = stand.ssh ?? {};
  if (free == null) return null;
  return `свободно ${Math.round(free)}${total != null ? ' из ' + Math.round(total) : ''} ГБ ОЗУ`;
}

/**
 * Почему тест с выгрузкой на стендах с этой картой не запустить – для подписи вместо кнопки.
 * null – есть подходящий стенд или стендов с этой картой нет вовсе (тогда молчим).
 */
export function offloadBlockReason(
  stands: Stand[] | null,
  gpuId: number | null | undefined,
  cards: number,
  totalGb: number
) {
  const sameGpu = (stands ?? []).filter((stand) => stand.gpu?.id === gpuId);
  if (!sameGpu.length) return null;
  if (sameGpu.some((stand) => stand.gpuCount >= cards && standRamFits(stand, totalGb))) return null;
  const enoughCards = sameGpu.filter((stand) => stand.gpuCount >= cards);
  if (!enoughCards.length) {
    const most = Math.max(...sameGpu.map((stand) => stand.gpuCount));
    return `на стенде ${most} карт${most === 1 ? 'а' : most < 5 ? 'ы' : ''}, нужно ${cards}`;
  }
  return 'на стенде мало ОЗУ';
}

/** Стенд с этой картой и достаточным числом карт. */
export function offloadStandFor(
  stands: Stand[] | null,
  gpuId: number | null | undefined,
  cards: number
) {
  if (!stands || gpuId == null) return null;
  return stands.find((stand) => stand.gpu?.id === gpuId && stand.gpuCount >= cards) ?? null;
}
