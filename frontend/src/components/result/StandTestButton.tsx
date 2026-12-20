import { useRef, useState } from 'react';
import { useIsDemo } from '@/lib/role';
import { FlaskConical } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { CalculationInput, StandJob } from '@/api-types';
import { DEFAULT_BENCH_TOOL } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import { isActiveStandJob, serversPerCopy, type CandidateRow } from './result-data';
import { Button } from '@/components/ui/button';

function positiveNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

const same = (a?: string | null, b?: string | null) =>
  (a ?? '').trim().toUpperCase() === (b ?? '').trim().toUpperCase();

export default function StandTestButton({
  row,
  calculationId,
  calculationInput,
  formData,
  jobs = [],
  onCreated,
  label = 'Тестировать',
  className,
}: {
  row: CandidateRow;
  calculationId?: number | null;
  calculationInput?: CalculationInput;
  formData?: Partial<CalculationForm>;
  /** Заявки на тесты – чтобы не отправлять одну конфигурацию дважды. */
  jobs?: StandJob[];
  onCreated?: (job: StandJob) => void;
  label?: string;
  className?: string;
}) {
  // Демо-вход не ставит заявки на стенды
  const demo = useIsDemo();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [isSending, setIsSending] = useState(false);

  const load = calculationInput?.load;
  const modelId = positiveNumber(
    row.modelId ?? calculationInput?.model?.modelId ?? formData?.model
  );
  const gpuId = positiveNumber(row.gpuId);
  const platformId = positiveNumber(row.platformId);
  const gpuCount = positiveNumber(row.placement?.cardsPerCopy ?? row.gpuCount ?? row.tp);
  const tp = positiveNumber(row.tp);
  const weightsPrecision = row.weightsPrecision ?? calculationInput?.weightsPrecision;
  const kvPrecision = row.kvPrecision ?? calculationInput?.kvPrecision;
  const concurrency = formData?.batch_mode === 'manual' ? formData.batch_size : formData?.sessions;

  const payload = {
    calculationId: positiveNumber(calculationId),
    variant: {
      model: { id: modelId },
      gpu: { id: gpuId },
      platform: platformId == null ? null : { id: platformId },
      gpuCount,
      tp,
      weightsPrecision,
      kvPrecision,
    },
    load: {
      inputTokens: positiveNumber(load?.inputTokens ?? formData?.request),
      outputTokens: positiveNumber(load?.outputTokens ?? formData?.response),
      // Батч кандидата: при «Авто» у каждого свой
      concurrency: positiveNumber(row.sessionsPerCopy ?? load?.sessionsPerCopy ?? concurrency),
      requestRate: positiveNumber(load?.targetRps ?? formData?.rps),
    },
  };

  async function submit() {
    if (pending.current) return;

    if (
      !payload.calculationId ||
      !modelId ||
      !gpuId ||
      !gpuCount ||
      !tp ||
      !weightsPrecision ||
      !kvPrecision
    ) {
      toast.error('В результате не хватает данных для заявки. Выполните подбор заново.');
      return;
    }

    pending.current = true;
    setIsSending(true);
    try {
      const job = await api.createStandJob(payload);
      onCreated?.(job);
      toast.success('Заявка №' + job.id + ' создана', {
        action: {
          label: 'К заявкам',
          onClick: () => navigate('/tests?tab=jobs'),
        },
      });
    } catch (cause) {
      const error = getApiError(cause);
      const fieldErrors = Object.values(error.fieldErrors ?? {}).join(' · ');
      toast.error(error.message || 'Не удалось создать заявку', {
        description: fieldErrors || undefined,
      });
    } finally {
      pending.current = false;
      setIsSending(false);
    }
  }

  if (demo) return null;
  // Копия на нескольких серверах запускается только на кластере: открываем его окно с TP и нагрузкой
  const stages = serversPerCopy(row.placement);
  if (stages > 1) {
    const query = new URLSearchParams({ cluster: '' });
    if (modelId) query.set('model', String(modelId));
    if (tp) query.set('tp', String(tp));
    query.set('pp', String(stages));
    if (payload.load.inputTokens) query.set('input', String(payload.load.inputTokens));
    if (payload.load.outputTokens) query.set('output', String(payload.load.outputTokens));
    if (payload.load.concurrency) query.set('concurrency', String(payload.load.concurrency));
    return (
      <Button
        variant="outline"
        size="sm"
        type="button"
        className={className}
        title={'Копия на ' + stages + ' серверах: TP=' + tp + ', PP=' + stages}
        onClick={() => navigate('/stands?' + query.toString())}
      >
        <FlaskConical aria-hidden="true" /> Тест на кластере
      </Button>
    );
  }
  const queued = jobs.find(
    (job) =>
      isActiveStandJob(job) &&
      job.status !== 'CANCELLING' &&
      !job.targetStand &&
      !job.targetStandId &&
      (job.benchTool ?? DEFAULT_BENCH_TOOL) === DEFAULT_BENCH_TOOL &&
      job.variant.model.id === modelId &&
      job.variant.gpu.id === gpuId &&
      (job.variant.platform?.id ?? null) === platformId &&
      job.variant.gpuCount === gpuCount &&
      job.variant.tp === tp &&
      same(job.variant.weightsPrecision, weightsPrecision) &&
      same(job.variant.kvPrecision, kvPrecision) &&
      job.load.inputTokens === payload.load.inputTokens &&
      job.load.outputTokens === payload.load.outputTokens &&
      job.load.concurrency === payload.load.concurrency &&
      (job.load.requestRate ?? null) === payload.load.requestRate
  );
  if (queued) {
    return (
      <Button
        variant="outline"
        size="sm"
        type="button"
        className={className}
        disabled
        title={'Эта конфигурация уже ждёт теста: заявка №' + queued.id}
      >
        <FlaskConical aria-hidden="true" /> В очереди
      </Button>
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      type="button"
      className={className}
      disabled={isSending}
      onClick={submit}
    >
      <FlaskConical aria-hidden="true" /> {isSending ? 'Отправляем…' : label}
    </Button>
  );
}
