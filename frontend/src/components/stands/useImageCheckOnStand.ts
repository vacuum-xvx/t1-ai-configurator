import { useEffect, useRef, useState } from 'react';
import { api } from '@/api';
import type { Stand } from '@/api-types';

/**
 * Проверка образа с самой машины по SSH: образ скачивает она, поэтому её слово решающее.
 * Запускается сама, когда подключение готово и выбран образ, который машина ещё не проверяла.
 * Результат приходит в стенд (imageOnStand) – onStand получает обновлённый стенд.
 */
export function useImageCheckOnStand({
  standId,
  imageRef,
  enabled,
  checkedRef,
  onStand,
}: {
  standId: number | null | undefined;
  imageRef: string;
  /** SSH готов: ключ сервера подтверждён, связь проверена. */
  enabled: boolean;
  /** Для какого образа у стенда уже есть результат. */
  checkedRef: string | null | undefined;
  onStand: (stand: Stand) => void;
}): { checking: boolean; recheck: () => void } {
  const [checkingRef, setCheckingRef] = useState<string | null>(null);
  const attempted = useRef<Set<string>>(new Set());
  const mounted = useRef(true);
  const onStandRef = useRef(onStand);

  useEffect(() => {
    onStandRef.current = onStand;
  }, [onStand]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function run(target: string) {
    if (standId == null) return;
    attempted.current.add(target);
    setCheckingRef(target);
    try {
      let task = await api.checkStandImageOnStand(standId, target);
      // Проверка – один вход по SSH и запрос манифеста: обычно секунды, ждём до минуты
      for (let i = 0; i < 40 && task.status !== 'DONE' && task.status !== 'FAILED'; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (!mounted.current) return;
        task = await api.getStandTask(task.id);
      }
      const stand = await api.getStand(standId);
      if (mounted.current) onStandRef.current(stand);
    } catch {
      // Не смогли поставить задачу – повторить можно вручную
    } finally {
      if (mounted.current) setCheckingRef((current) => (current === target ? null : current));
    }
  }

  useEffect(() => {
    if (!enabled || standId == null || !imageRef) return;
    if (checkedRef === imageRef || attempted.current.has(imageRef)) return;
    // Пауза после выбора: пока вводят ссылку, машину не дёргаем
    const timer = setTimeout(() => void run(imageRef), 800);
    return () => clearTimeout(timer);
    // run читает актуальные standId и imageRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, standId, imageRef, checkedRef]);

  return {
    checking: Boolean(imageRef) && checkingRef === imageRef,
    recheck: () => {
      if (imageRef) void run(imageRef);
    },
  };
}
