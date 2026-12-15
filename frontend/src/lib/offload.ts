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

/** Выносим ровно дефицит видеопамяти, на карту – с округлением вверх (API отдаёт дефицит до десятых). */
export function offloadEstimate(
  missingGb: number,
  cards: number,
  weightsGb: number
): OffloadEstimate {
  const perCard = Math.ceil(((missingGb + 0.05) / cards) * 10) / 10;
  const total = Math.round(perCard * cards * 10) / 10;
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

/** Стенд с этой картой и достаточным числом карт. */
export function offloadStandFor(
  stands: Stand[] | null,
  gpuId: number | null | undefined,
  cards: number
) {
  if (!stands || gpuId == null) return null;
  return stands.find((stand) => stand.gpu?.id === gpuId && stand.gpuCount >= cards) ?? null;
}
