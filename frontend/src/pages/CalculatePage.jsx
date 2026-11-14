import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useForm } from 'react-hook-form';
import { Field, FieldLabel, FieldError, FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { api } from '@/api';
import { ResultVariantCard } from '@/components/result/result-variant-card';
import { RejectedVariants } from '@/components/result/rejected-variant-card';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';

export default function CalculatePage() {
  const [results, setResults] = useState(null);
  const [models, setModels] = useState([]);
  const [gpus, setGpus] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm({
    defaultValues: {
      model: '',
      modelName: '',
      load: 'inference',
      rps: '',
      sessions: '',
      context: '',
      request: '',
      response: '',
      ttft: '0.45',
      tpot: '40',
      layers: '',
      heads: '',
      kv_heads: '',
      head_dim: '',
      params_b: '',
      manual_weight_precision: 'BF16',
      manual_kv_precision: 'BF16',
    },
    mode: 'onTouched',
    shouldUnregister: true,
  });

  useEffect(() => {
    api
      .getModels()
      .then(setModels)
      .catch(() => toast.error('Не удалось загрузить модели'));
    api
      .getGpus()
      .then(setGpus)
      .catch(() => toast.error('Не удалось загрузить видеокарты'));
  }, []);

  const handleModelChange = (value) => {
    form.setValue('model', value, { shouldValidate: true });

    if (value === 'manual') {
      form.setValue('modelName', '');
      form.setValue('params_b', '');
      form.setValue('context', '');
      form.setValue('layers', '');
      form.setValue('heads', '');
      form.setValue('kv_heads', '');
      form.setValue('head_dim', '');
      return;
    }

    const selected = models.find((m) => String(m.id) === value);
    if (selected) {
      form.setValue('context', selected.maxContextTokens);
    }
  };

  const onSubmit = async (data) => {
    setIsLoading(true);
    if (!gpus || gpus.length === 0) {
      toast.error('В каталоге нет доступных видеокарт.');
      setIsLoading(false);
      return;
    }

    const validGpuId = gpus[0].id;
    const isManual = data.model === 'manual';

    let catalogPrecision = 'BF16';
    if (!isManual) {
      const selectedModel = models.find((m) => String(m.id) === String(data.model));
      if (selectedModel && selectedModel.precisions) {
        const available = selectedModel.precisions.split(';').map((p) => p.trim());
        const valid = available.find((p) =>
          ['FP16', 'BF16', 'FP8', 'INT8', 'FP4', 'NVFP4'].includes(p)
        );
        if (valid) catalogPrecision = valid;
      }
    }

    const finalWeightPrecision = isManual
      ? data.manual_weight_precision || 'BF16'
      : catalogPrecision;

    const finalKvPrecision = isManual ? data.manual_kv_precision || 'BF16' : catalogPrecision;

    const commonFields = {
      gpuId: validGpuId,
      cardsPerServer: 8,
      sessions: Number(data.sessions),
      inputTokens: Number(data.request),
      outputTokens: Number(data.response),
      contextTokens: Number(data.context),
      weightsPrecision: finalWeightPrecision,
      kvPrecision: finalKvPrecision,
      targetTtftSeconds: Number(data.ttft),
      targetTpotMs: Number(data.tpot),
    };

    const payload = isManual
      ? {
          modelName: data.modelName || 'Ручная модель',
          paramsMrd: Number(data.params_b),
          layersCount: Number(data.layers),
          attentionHeads: Number(data.heads),
          kvHeads: Number(data.kv_heads),
          headSize: Number(data.head_dim),
          maxContextTokens: Number(data.context),
          ...commonFields,
        }
      : {
          modelId: Number(data.model),
          ...commonFields,
        };

    try {
      const res = await api.calculate(payload);

      const variants = [];
      const rejected = [];
      if (res.fits) {
        variants.push({
          id: `variant-${res.selectedGpuCount}`,
          name: `${res.gpuName} × ${res.selectedGpuCount}`,
          isBest: true,
          tco: 'Нет данных',
          tcoPeriod: 'TCO за 5 лет',
          memory: {
            needed: Math.round(res.requiredMemoryGb),
            available: Math.round(res.availableMemoryGb),
            unit: 'ГБ',
          },
          power: { value: res.serverPowerKw, limit: res.rackLimitKw, unit: 'кВт' },
          ttft: `≈ ${res.ttftSeconds.toFixed(2)} с`,
          tpot: `≈ ${Math.round(res.tpotMs)} мс`,
          server: '1 сервер',
          capex: 'Нет данных',
          speedSource: 'по формуле',
          status: 'available',
        });
      }
      if (res.attempts && res.attempts.length > 0) {
        res.attempts.forEach((attempt) => {
          if (!attempt.fits) {
            rejected.push({
              id: `rejected-${attempt.gpuCount}`,
              name: `${res.gpuName} × ${attempt.gpuCount}`,
              reason:
                attempt.divisionError ||
                `Не помещается: не хватает ${Math.round(attempt.missingMemoryGb)} ГБ`,
              details: `Доступно: ${Math.round(attempt.availableMemoryGb)} ГБ`,
            });
          }
        });
      }
      setResults({ verdict: res.fits ? 'Помещается' : 'Не помещается', variants, rejected });
    } catch (error) {
      console.error(error);
      toast.error(error.message || 'Сервер недоступен или ошибка в данных');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section>
      <Tabs defaultValue="new" className="flex flex-col gap-4 m-8">
        <TabsContent value="new">
          <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-6 mt-4">
            <div className="p-5 border border-border rounded-xl bg-background self-start">
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FieldGroup className="grid grid-cols-2 gap-4">
                  <Field className="col-span-2">
                    <FieldLabel htmlFor="model">Модель</FieldLabel>
                    <Select value={form.watch('model')} onValueChange={handleModelChange}>
                      <SelectTrigger id="model">
                        <SelectValue placeholder="Выберите модель" />
                      </SelectTrigger>
                      <SelectContent>
                        {models.map((m) => (
                          <SelectItem key={m.id} value={String(m.id)}>
                            {m.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="manual">Ввести вручную</SelectItem>
                      </SelectContent>
                    </Select>
                    {form.formState.errors.model && (
                      <FieldError>{form.formState.errors.model.message}</FieldError>
                    )}
                  </Field>

                  {form.watch('model') === 'manual' && (
                    <>
                      <Field className="col-span-2">
                        <FieldLabel htmlFor="modelName">Название модели</FieldLabel>
                        <Input
                          id="modelName"
                          placeholder="Например, Моя модель"
                          {...form.register('modelName', { required: 'Укажите название' })}
                        />
                        {form.formState.errors.modelName && (
                          <FieldError>{form.formState.errors.modelName.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="params_b">Параметры (млрд)</FieldLabel>
                        <Input
                          id="params_b"
                          type="number"
                          step="0.01"
                          placeholder="70"
                          {...form.register('params_b', {
                            required: 'Укажите параметры',
                            min: { value: 0.1, message: '> 0.1' },
                          })}
                        />
                        {form.formState.errors.params_b && (
                          <FieldError>{form.formState.errors.params_b.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="context">Макс. контекст</FieldLabel>
                        <Input
                          id="context"
                          type="number"
                          placeholder="128000"
                          {...form.register('context', {
                            required: 'Укажите контекст',
                            min: { value: 1, message: '> 0' },
                          })}
                        />
                        {form.formState.errors.context && (
                          <FieldError>{form.formState.errors.context.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="layers">Слои</FieldLabel>
                        <Input
                          id="layers"
                          type="number"
                          placeholder="80"
                          {...form.register('layers', {
                            required: 'Укажите слои',
                            min: { value: 1, message: '> 0' },
                          })}
                        />
                        {form.formState.errors.layers && (
                          <FieldError>{form.formState.errors.layers.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="heads">Головы внимания</FieldLabel>
                        <Input
                          id="heads"
                          type="number"
                          placeholder="64"
                          {...form.register('heads', {
                            required: 'Укажите головы',
                            min: { value: 1, message: '> 0' },
                          })}
                        />
                        {form.formState.errors.heads && (
                          <FieldError>{form.formState.errors.heads.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="kv_heads">KV-головы</FieldLabel>
                        <Input
                          id="kv_heads"
                          type="number"
                          placeholder="8"
                          {...form.register('kv_heads', {
                            required: 'Укажите KV-головы',
                            min: { value: 1, message: '> 0' },
                          })}
                        />
                        {form.formState.errors.kv_heads && (
                          <FieldError>{form.formState.errors.kv_heads.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="head_dim">Размер головы</FieldLabel>
                        <Input
                          id="head_dim"
                          type="number"
                          placeholder="128"
                          {...form.register('head_dim', {
                            required: 'Укажите размер',
                            min: { value: 1, message: '> 0' },
                          })}
                        />
                        {form.formState.errors.head_dim && (
                          <FieldError>{form.formState.errors.head_dim.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel>Точность весов</FieldLabel>
                        <Select
                          value={form.watch('manual_weight_precision')}
                          onValueChange={(val) => form.setValue('manual_weight_precision', val)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="BF16">BF16</SelectItem>
                            <SelectItem value="FP16">FP16</SelectItem>
                            <SelectItem value="FP8">FP8</SelectItem>
                            <SelectItem value="INT8">INT8</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field>
                        <FieldLabel>Точность KV</FieldLabel>
                        <Select
                          value={form.watch('manual_kv_precision')}
                          onValueChange={(val) => form.setValue('manual_kv_precision', val)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="BF16">BF16</SelectItem>
                            <SelectItem value="FP16">FP16</SelectItem>
                            <SelectItem value="FP8">FP8</SelectItem>
                            <SelectItem value="INT8">INT8</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                    </>
                  )}

                  <div className="col-span-2 text-sm font-bold text-muted-foreground mt-4 border-b border-border pb-1">
                    Нагрузка
                  </div>
                  <Field>
                    <FieldLabel htmlFor="rps">Пиковая нагрузка, RPS</FieldLabel>
                    <Input
                      id="rps"
                      type="number"
                      step="0.01"
                      placeholder="2,5"
                      {...form.register('rps', {
                        required: 'Укажите RPS',
                        min: { value: 0.01, message: '> 0.01' },
                      })}
                    />
                    {form.formState.errors.rps && (
                      <FieldError>{form.formState.errors.rps.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="sessions">Сессий одновременно</FieldLabel>
                    <Input
                      id="sessions"
                      type="number"
                      placeholder="100"
                      {...form.register('sessions', {
                        required: 'Укажите сессии',
                        min: { value: 1, message: '> 0' },
                      })}
                    />
                    {form.formState.errors.sessions && (
                      <FieldError>{form.formState.errors.sessions.message}</FieldError>
                    )}
                  </Field>

                  {form.watch('model') !== 'manual' && (
                    <Field className="col-span-2">
                      <FieldLabel htmlFor="context_display">Контекст, токенов</FieldLabel>
                      <Input
                        id="context_display"
                        type="number"
                        readOnly
                        {...form.register('context', {
                          required: 'Выберите модель',
                          min: { value: 1, message: '> 0' },
                        })}
                      />
                      {form.formState.errors.context && (
                        <FieldError>{form.formState.errors.context.message}</FieldError>
                      )}
                    </Field>
                  )}

                  <Field>
                    <FieldLabel htmlFor="request">Запрос, токенов</FieldLabel>
                    <Input
                      id="request"
                      type="number"
                      placeholder="7000"
                      {...form.register('request', {
                        required: 'Укажите запрос',
                        min: { value: 1, message: '> 0' },
                        validate: (value) => {
                          const context = Number(form.getValues('context'));
                          const response = Number(form.getValues('response'));
                          if (context && response && Number(value) + response > context)
                            return 'Запрос + ответ превышает контекст';
                          return true;
                        },
                      })}
                    />
                    {form.formState.errors.request && (
                      <FieldError>{form.formState.errors.request.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="response">Ответ, токенов</FieldLabel>
                    <Input
                      id="response"
                      type="number"
                      placeholder="1000"
                      {...form.register('response', {
                        required: 'Укажите ответ',
                        min: { value: 1, message: '> 0' },
                        validate: (value) => {
                          const context = Number(form.getValues('context'));
                          const request = Number(form.getValues('request'));
                          if (context && request && Number(value) + request > context)
                            return 'Запрос + ответ превышает контекст';
                          return true;
                        },
                      })}
                    />
                    {form.formState.errors.response && (
                      <FieldError>{form.formState.errors.response.message}</FieldError>
                    )}
                  </Field>

                  <div className="col-span-2 text-sm font-bold text-muted-foreground mt-4 border-b border-border pb-1">
                    Требования к задержке
                  </div>

                  <Field>
                    <FieldLabel
                      className="min-h-[40px] flex items-start leading-tight"
                      htmlFor="ttft"
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="cursor-help border-b border-dashed border-muted-foreground">
                            ttft, с
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Время до первого токена (TTFT)</p>
                        </TooltipContent>
                      </Tooltip>
                    </FieldLabel>
                    <Input
                      id="ttft"
                      step="0.01"
                      type="number"
                      placeholder="Например, 0,45"
                      {...form.register('ttft', {
                        required: 'Укажите TTFT',
                        min: { value: 0.05, message: '> 0.05' },
                      })}
                    />
                    {form.formState.errors.ttft && (
                      <FieldError>{form.formState.errors.ttft.message}</FieldError>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel
                      className="min-h-[40px] flex items-start leading-tight"
                      htmlFor="tpot"
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="cursor-help border-b border-dashed border-muted-foreground">
                            tpot, мс
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Задержка следующего токена (TPOT)</p>
                        </TooltipContent>
                      </Tooltip>
                    </FieldLabel>
                    <Input
                      id="tpot"
                      type="number"
                      placeholder="Например, 40"
                      {...form.register('tpot', {
                        required: 'Укажите TPOT',
                        min: { value: 1, message: '> 0' },
                      })}
                    />
                    {form.formState.errors.tpot && (
                      <FieldError>{form.formState.errors.tpot.message}</FieldError>
                    )}
                  </Field>
                </FieldGroup>

                <Button
                  type="submit"
                  className="w-full mt-6"
                  disabled={!form.formState.isValid || isLoading}
                >
                  {isLoading ? 'Считаем...' : 'Рассчитать'}
                </Button>
              </form>
            </div>

            <div className="flex flex-col w-full">
              {results ? (
                <div className="flex flex-col gap-4">
                  <div
                    className={`p-4 rounded-xl font-bold text-xl ${results.verdict === 'Помещается' ? 'bg-success/20 text-green-700' : 'bg-destructive/15 text-destructive-text'}`}
                  >
                    {results.verdict}
                  </div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-muted-foreground">
                      <b className="text-foreground">
                        По памяти: {results.variants.length} из{' '}
                        {results.variants.length + results.rejected.length}
                      </b>{' '}
                      · по возрастанию стоимости
                    </span>
                  </div>
                  {results.variants.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-8 bg-card rounded-xl border border-border mt-4">
                      <Icon
                        icon="solar:danger-circle-linear"
                        className="text-destructive text-4xl mb-3"
                      />
                      <h3 className="text-lg font-bold">Ничего не подошло</h3>
                      <p className="text-muted-foreground text-sm text-center">
                        Попробуйте изменить параметры нагрузки или выбрать другую модель
                      </p>
                    </div>
                  ) : (
                    results.variants.map((variant) => (
                      <ResultVariantCard key={variant.id} variant={variant} />
                    ))
                  )}
                  <RejectedVariants rejected={results.rejected} />
                </div>
              ) : (
                <div className="flex items-center justify-center border border-dashed border-border rounded-xl text-muted-foreground min-h-[400px]">
                  Заполните форму и нажмите «Рассчитать»
                </div>
              )}
            </div>
          </div>
        </TabsContent>
        <TabsContent value="own">{/* ... */}</TabsContent>
      </Tabs>
    </section>
  );
}
