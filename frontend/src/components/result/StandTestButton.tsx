import { useRef, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { CalculationInput } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import type { CandidateRow } from './result-data';
import { Button } from '@/components/ui/button';
import { createMockStandJob } from '@/mocks/standJobs';

function positiveNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export default function StandTestButton({
  row,
  calculationId,
  calculationInput,
  formData,
  modelName,
  demo,
}: {
  row: CandidateRow;
  calculationId?: number | null;
  calculationInput?: CalculationInput;
  formData?: Partial<CalculationForm>;
  modelName: string;
  demo: boolean;
}) {
  const navigate = useNavigate();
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
        concurrency: positiveNumber(load?.sessionsPerCopy ?? concurrency),
        requestRate: positiveNumber(load?.targetRps ?? formData?.rps),
      },
    };

    if (
      !demo &&
      (!payload.calculationId ||
        !modelId ||
        !gpuId ||
        !gpuCount ||
        !tp ||
        !weightsPrecision ||
        !kvPrecision)
    ) {
      toast.error('В результате не хватает данных для заявки. Выполните подбор заново.');
      return;
    }

    pending.current = true;
    setIsSending(true);
    try {
      const job = demo
        ? createMockStandJob(payload, {
            model: modelName,
            gpu: row.gpuName,
            platform: row.platformName,
          })
        : await api.createStandJob(payload);
      toast.success('Заявка №' + job.id + ' создана', {
        description: demo ? 'Демо-заявка сохранена.' : undefined,
        action: {
          label: 'К заявкам',
          onClick: () => navigate('/tests?tab=jobs' + (demo ? '&demo=1' : '')),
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

  return (
    <Button variant="outline" size="sm" type="button" disabled={isSending} onClick={submit}>
      <FlaskConical aria-hidden="true" /> {isSending ? 'Отправляем…' : 'На тест'}
    </Button>
  );
}
