import type { CalculationForm } from '@/calculation-form';
import type { GpuConfiguration, ServerPlatform } from '@/api-types';
import type { Task } from './CalculationTasks';

export type CalculationDrafts = Partial<Record<Task, CalculationForm>>;

// Профиль нагрузки общий, ограничения новой поставки и оборудование заказчика — отдельные.
// В частности, выбранная на проверке GPU не должна ограничить перебор для новой поставки.
export function switchTask(
  task: Task,
  next: Task,
  data: CalculationForm,
  drafts: CalculationDrafts,
  platforms: ServerPlatform[],
  build?: GpuConfiguration
) {
  const saved = drafts[next];
  const manual = data.model === 'manual';
  const restoreManual = next === 'new' && saved?.model === 'manual' && !data.model;
  const form: Partial<CalculationForm> = {
    ...saved,
    model: restoreManual ? saved.model : manual ? '' : data.model,
    weight_precision: restoreManual ? saved.weight_precision : manual ? '' : data.weight_precision,
    rps: data.rps,
    sessions: data.sessions,
    request: data.request,
    response: data.response,
    ttft_ms: data.ttft_ms,
    tpot_ms: data.tpot_ms,
    batch_mode: data.batch_mode,
    batch_size: data.batch_size,
    reserve_percent: data.reserve_percent,
    rack_limit: data.rack_limit,
    kv_precision: data.kv_precision,
    n_plus_one: data.n_plus_one,
  };

  if (next !== 'new' && !(task === 'new' && saved)) {
    const serverId = build?.platformId ?? build?.fromPlatformId ?? data.server_platform;
    const server = platforms.find((p) => String(p.id) === String(serverId));
    const sameServer = saved && saved.server_platform === String(serverId);
    form.server_platform = String(serverId);
    form.existing_servers = String(
      build?.servers ?? (task === 'new' ? server?.serverCount : data.existing_servers) ?? 1
    );
    if (next === 'check' && !sameServer) {
      form.equipment_mode = 'manual';
      form.gpu = task === 'new' && data.gpu !== 'auto' ? data.gpu : String(server?.gpuId ?? 'auto');
      form.cards_per_server = String(server?.gpuCount ?? server?.gpuSlots ?? 1);
      form.configuration = '';
    }
  }
  const current = build
    ? { ...data, server_platform: String(build.platformId ?? build.fromPlatformId ?? 'auto') }
    : data;
  return { copiedForm: form, drafts: { ...drafts, [task]: current } };
}
