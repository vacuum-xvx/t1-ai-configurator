import { useRef, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useNavigate, useOutletContext } from 'react-router';
import { toast } from 'sonner';
import { getApiError, type AuthUser } from '@/api';
import { submitProfileJob } from '@/lib/profileData';
import type { CalculationInput, StandJob } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import { isActiveStandJob, type CandidateRow } from './result-data';
import { Button } from '@/components/ui/button';

function positiveNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

const same = (a?: string | null, b?: string | null) =>
  (a ?? '').trim().toUpperCase() === (b ?? '').trim().toUpperCase();

/** Незавершённая заявка на ту же конфигурацию: модель, GPU, TP и точности. Бэкенд вторую такую не примет. */
function activeJobFor(
  row: CandidateRow,
  calculationInput: CalculationInput | undefined,
  jobs: StandJob[]
) {
  const modelId = positiveNumber(row.modelId ?? calculationInput?.model?.modelId);
  const weights = row.weightsPrecision ?? calculationInput?.weightsPrecision;
  const kv = row.kvPrecision ?? calculationInput?.kvPrecision;
  return jobs.find(
    (job) =>
      isActiveStandJob(job) &&
      job.variant.model.id === modelId &&
      job.variant.gpu.id === positiveNumber(row.gpuId) &&
      job.variant.tp === positiveNumber(row.tp) &&
      same(job.variant.weightsPrecision, weights) &&
      same(job.variant.kvPrecision, kv)
  );
}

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
  const navigate = useNavigate();
  const username = useOutletContext<AuthUser | undefined>()?.username;
  const pending = useRef(false);
  const [isSending, setIsSending] = useState(false);

  async function submit() {
    if (pending.current) return;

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
    const concurrency =
      formData?.batch_mode === 'manual' ? formData.batch_size : formData?.sessions;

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
      const job = await submitProfileJob(username, payload);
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

  const queued = activeJobFor(row, calculationInput, jobs);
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
