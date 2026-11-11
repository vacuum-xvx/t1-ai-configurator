import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useForm } from 'react-hook-form';
import { Field, FieldLabel, FieldError, FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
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
      gpu: 'auto',
      weight_precision: 'fp16',
      kv_precision: 'fp16',
      batch_size: 'auto',
      cards: '4',
    },
    mode: 'onTouched',
    shouldUnregister: true,
  });
  useEffect(() => {
    api.getModels()
      .then((data) => {
        console.log('Модели с бэкенда:', data); 
        setModels(data);
      })
      .catch((error) => {
        console.error(error);
        toast.error('Не удалось загрузить модели. Сервер недоступен.');
      });
  }, []);

  const handleModelChange = (value) => {
    form.setValue('model', value, { shouldValidate: true });
    
    // Ищем модель в массиве, который пришел с бэкенда
    const selected = models.find((m) => String(m.id) === value);
    
    if (selected) {
      // Подставляем реальные поля из ответа бэкенда
      form.setValue('params_b', selected.paramsMrd);
      form.setValue('context', selected.maxContextTokens);
      form.setValue('layers', selected.layersCount);
      form.setValue('heads', selected.attentionHeads);
      form.setValue('kv_heads', selected.kvHeads);
      form.setValue('head_dim', selected.headSize);
    }
  };

  const onSubmit = async (data) => {
    setIsLoading(true);
    const autoGpuId = gpus.length > 0 ? gpus[0].id : 1;
    const basePayload = {
      modelId: Number(data.model),
      gpuId: (!data.gpu || data.gpu === 'auto') ? autoGpuId : Number(data.gpu),
      cardsPerServer: Number(data.cards) || 4,
      sessions: Number(data.sessions),
      inputTokens: Number(data.request),
      outputTokens: Number(data.response),
      contextTokens: Number(data.context),
      weightsPrecision: data.weight_precision ? data.weight_precision.toUpperCase() : 'FP16',
      kvPrecision: data.kv_precision ? data.kv_precision.toUpperCase() : 'FP16',
      targetTtftSeconds: Number(data.ttft),
      targetTpotMs: Number(data.tpot),
    };
    console.log('Отправляем на бэкенд:', basePayload);

    const altPayload = { ...basePayload, cardsPerServer: basePayload.cardsPerServer * 2 };

    try {

      const [resBase, resAlt] = await Promise.all([
        api.calculate(basePayload),
        api.calculate(altPayload),
      ]);

      const variants = [];
      const rejected = [];

      if (resBase.fits) {
        variants.push({
          id: 'variant-b',
          name: `${resBase.gpuName} × ${resBase.selectedGpuCount}`,
          isBest: true,
          precision: data.weight_precision === 'fp8' ? 'FP8: веса и KV-кэш' : '16 бит',
          tco: 'Нет данных',
          tcoPeriod: 'TCO за 5 лет',
          memory: { needed: Math.round(resBase.requiredMemoryGb), available: Math.round(resBase.availableMemoryGb), unit: 'ГБ' },
          power: { value: resBase.serverPowerKw, limit: resBase.rackLimitKw, unit: 'кВт' },
          ttft: `≈ ${resBase.ttftSeconds.toFixed(2)} с`,
          tpot: `≈ ${resBase.tpotMs} мс`,
          server: '1 сервер',
          capex: 'Нет данных',
          speedSource: 'по формуле',
          status: 'available',
        });
      } else {
        rejected.push({
          id: 'rejected-base',
          name: `${resBase.gpuName} × ${resBase.selectedGpuCount}`,
          reason: resBase.message || `Не помещается: нужно ${Math.round(resBase.requiredMemoryGb)} ГБ`,
          details: `Доступно: ${Math.round(resBase.availableMemoryGb)} ГБ`,
        });
      }

      if (resAlt.fits) {
        variants.push({
          id: 'variant-a',
          name: `${resAlt.gpuName} × ${resAlt.selectedGpuCount}`,
          isBest: false,
          precision: data.weight_precision === 'fp8' ? 'FP8: веса и KV-кэш' : '16 бит',
          tco: 'Нет данных',
          tcoPeriod: 'TCO за 5 лет',
          memory: { needed: Math.round(resAlt.requiredMemoryGb), available: Math.round(resAlt.availableMemoryGb), unit: 'ГБ' },
          power: { value: resAlt.serverPowerKw, limit: resAlt.rackLimitKw, unit: 'кВт' },
          ttft: `≈ ${resAlt.ttftSeconds.toFixed(2)} с`,
          tpot: `≈ ${resAlt.tpotMs} мс`,
          server: '1 сервер',
          capex: 'Нет данных',
          speedSource: 'по формуле',
          status: 'similar_in_test',
        });
      } else {
        rejected.push({
          id: 'rejected-alt',
          name: `${resAlt.gpuName} × ${resAlt.selectedGpuCount}`,
          reason: resAlt.message || `Не помещается: нужно ${Math.round(resAlt.requiredMemoryGb)} ГБ`,
          details: `Доступно: ${Math.round(resAlt.availableMemoryGb)} ГБ`,
        });
      }
      if (variants.length === 0) {
        const allAttempts = [...(resBase.attempts || []), ...(resAlt.attempts || [])];
        allAttempts.filter(a => !a.fits).forEach((attempt, idx) => {
          rejected.push({
            id: `attempt-${idx}`,
            name: `${resBase.gpuName} × ${attempt.gpuCount}`,
            reason: attempt.message || attempt.divisionError || `Не помещается`,
            details: `Доступно: ${Math.round(attempt.availableMemoryGb)} ГБ`,
          });
        });
      }

      setResults({
        verdict: variants.length > 0 ? 'Помещается' : 'Не помещается',
        variants,
        rejected,
      });

    } catch (error) {
      console.error(error);
      toast.error('Сервер недоступен, попробуйте позже');
      setResults(null);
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
                          <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {form.formState.errors.model && <FieldError>{form.formState.errors.model.message}</FieldError>}
                  </Field>
                  <div className="col-span-2 text-sm font-bold text-muted-foreground mt-4 border-b border-border pb-1">Нагрузка</div>
                  <Field>
                    <FieldLabel htmlFor="rps">Пиковая нагрузка, RPS</FieldLabel>
                    <Input id="rps" type="number" step="0.01" placeholder="Например, 2,5" {...form.register('rps', { required: 'Укажите RPS', min: { value: 0.01, message: '> 0.01' } })} />
                    {form.formState.errors.rps && <FieldError>{form.formState.errors.rps.message}</FieldError>}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="sessions">Сессий одновременно</FieldLabel>
                    <Input id="sessions" type="number" placeholder="Например, 100" {...form.register('sessions', { required: 'Укажите сессии', min: { value: 1, message: '> 0' } })} />
                    {form.formState.errors.sessions && <FieldError>{form.formState.errors.sessions.message}</FieldError>}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="context">Контекст, токенов</FieldLabel>
                    <Input id="context" type="number" placeholder="Например, 8000" {...form.register('context', { required: 'Укажите контекст', min: { value: 1, message: '> 0' } })} />
                    {form.formState.errors.context && <FieldError>{form.formState.errors.context.message}</FieldError>}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="request">Запрос, токенов</FieldLabel>
                    <Input id="request" type="number" placeholder="Например, 7000" {...form.register('request', { required: 'Укажите запрос', min: { value: 1, message: '> 0' } })} />
                    {form.formState.errors.request && <FieldError>{form.formState.errors.request.message}</FieldError>}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="response">Ответ, токенов</FieldLabel>
                    <Input id="response" type="number" placeholder="Например, 1000" {...form.register('response', { required: 'Укажите ответ', min: { value: 1, message: '> 0' } })} />
                    {form.formState.errors.response && <FieldError>{form.formState.errors.response.message}</FieldError>}
                  </Field>
                  <div className="col-span-2 text-sm font-bold text-muted-foreground mt-4 border-b border-border pb-1">Требования к задержке</div>
                  <Field>
                    <FieldLabel htmlFor="ttft">Первый токен (p99), с</FieldLabel>
                    <Input id="ttft" step="0.01" type="number" placeholder="Например, 0,45" {...form.register('ttft', { required: 'Укажите TTFT', min: { value: 0.05, message: '> 0.05' } })} />
                    {form.formState.errors.ttft && <FieldError>{form.formState.errors.ttft.message}</FieldError>}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="tpot">Следующий токен (p99), мс</FieldLabel>
                    <Input id="tpot" type="number" placeholder="Например, 40" {...form.register('tpot', { required: 'Укажите TPOT', min: { value: 1, message: '> 0' } })} />
                    {form.formState.errors.tpot && <FieldError>{form.formState.errors.tpot.message}</FieldError>}
                  </Field>
                </FieldGroup>

                <Button type="submit" className="w-full mt-6" disabled={!form.formState.isValid || isLoading}>
                  {isLoading ? 'Считаем...' : 'Рассчитать'}
                </Button>
              </form>
            </div>

            <div className="flex flex-col w-full">
              {results ? (
                <div className="flex flex-col gap-4">
                  <div className={`p-4 rounded-xl font-bold text-xl ${results.verdict === 'Помещается' ? 'bg-success/20 text-green-700' : 'bg-destructive/15 text-destructive-text'}`}>
                    {results.verdict}
                  </div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-muted-foreground">
                      <b className="text-foreground">По памяти: {results.variants.length} из {results.variants.length + results.rejected.length}</b> · по возрастанию стоимости
                    </span>
                  </div>
                  {results.variants.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-8 bg-card rounded-xl border border-border mt-4">
                      <Icon icon="solar:danger-circle-linear" className="text-destructive text-4xl mb-3" />
                      <h3 className="text-lg font-bold">Ничего не подошло</h3>
                      <p className="text-muted-foreground text-sm text-center">Попробуйте изменить параметры нагрузки или выбрать другую модель</p>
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