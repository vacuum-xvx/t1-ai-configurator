import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { StandJob } from '@/api-types';
import type { NotificationPreferences } from '@/lib/profilePreferences';
import { getOwnStandJobs } from '@/lib/profileData';

type JobsState = { username: string; jobs?: StandJob[]; error?: string };
export const activeJob = ({ status }: StandJob) =>
  status === 'QUEUED' || status === 'ASSIGNED' || status === 'RUNNING' || status === 'CANCELLING';

export function useProfileJobs(
  username: string,
  open: boolean,
  preferences: NotificationPreferences
) {
  const [state, setState] = useState<JobsState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { testDone, testFailed, standOffline } = preferences;

  useEffect(() => {
    if (!open && !testDone && !testFailed && !standOffline) return;
    const controller = new AbortController();
    const { signal } = controller;
    const calculationOwnership = new Map<number, boolean>();
    let previousJobs: Map<number, StandJob['status']> | null = null;
    let previousStands = new Map<number, string>();
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      try {
        const jobs = await getOwnStandJobs(username, calculationOwnership, signal);
        if (signal.aborted) return;
        setState({ username, jobs });
        for (const job of jobs) {
          const previous = previousJobs?.get(job.id);
          if (!previous || previous === job.status) continue;
          const description = ['Заявка № ' + job.id, job.variant.model.name]
            .filter(Boolean)
            .join(' · ');
          if (testDone && job.status === 'DONE') toast.success('Тест завершён', { description });
          if (testFailed && job.status === 'FAILED') {
            toast.error('Тест завершился с ошибкой', { description });
          }
        }
        previousJobs = new Map(jobs.map(({ id, status }) => [id, status]));

        if (standOffline) {
          const ids = new Set(
            jobs.filter(activeJob).map((job) => job.stand?.id ?? job.targetStand?.id)
          );
          ids.delete(undefined);
          if (ids.size > 0) {
            const stands = await api.getStands(signal).catch(() => null);
            if (signal.aborted) return;
            if (stands) {
              for (const stand of stands) {
                if (
                  ids.has(stand.id) &&
                  previousStands.get(stand.id) === 'ONLINE' &&
                  stand.status === 'OFFLINE'
                ) {
                  toast.warning('Стенд ушёл в офлайн', { description: stand.name });
                }
              }
              previousStands = new Map(stands.map(({ id, status }) => [id, status]));
            }
          } else {
            previousStands.clear();
          }
        }
      } catch (cause) {
        if (!signal.aborted && open) {
          setState((previous) => ({
            ...(previous?.username === username ? previous : { username }),
            error: getApiError(cause).message || 'Не удалось загрузить заявки',
          }));
        }
      } finally {
        if (!signal.aborted) timer = setTimeout(load, 15_000);
      }
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [username, open, testDone, testFailed, standOffline, attempt]);

  return {
    jobs: state?.username === username ? state.jobs : undefined,
    error: state?.username === username ? state.error : undefined,
    reload: () => setAttempt((value) => value + 1),
  };
}
