import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useForm } from 'react-hook-form';
import { Field, FieldLabel, FieldError, FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import modelsData from '@/mocks/models.json';
import mockResults from '@/mocks/result.json';
import { ResultVariantCard } from '@/components/result/result-variant-card';
import { RejectedVariants } from '@/components/result/rejected-variant-card';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { useState } from 'react';

export default function CalculatePage() {
  const [results, setResults] = useState(null);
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
    },
    mode: 'onTouched',
  });

  const onSubmit = (data) => {
    setResults(mockResults);
    console.log('Данные формы', data);
  };

  const handleModelChange = (value) => {
    form.setValue('model', value, { shouldValidate: true });

    if (value === 'manual') {
      form.setValue('params_b', '', { shouldValidate: true });
      form.setValue('context', '', { shouldValidate: true });
      form.setValue('layers', '');
      form.setValue('heads', '');
      form.setValue('kv_heads', '');
      form.setValue('head_dim', '');
      return;
    }

    const selected = modelsData.find((m) => m.id === value);
    if (selected) {
      form.setValue('params_b', selected.params_b);
      form.setValue('context', selected.max_context);
      form.setValue('layers', selected.layers);
      form.setValue('heads', selected.attention_heads);
      form.setValue('kv_heads', selected.kv_heads);
      form.setValue('head_dim', selected.head_dim);
    }
  };

  return (
    <section>
      <Tabs defaultValue="new" className="flex flex-col gap-4 m-8">
        <TabsList>
          <TabsTrigger
            value="new"
            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 rounded-lg"
          >
            Новый подбор
          </TabsTrigger>
          <TabsTrigger
            value="own"
            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 rounded-lg"
          >
            Своё оборудование
          </TabsTrigger>
        </TabsList>

        <TabsContent value="new">
          <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-6 mt-4">
            <div className="p-5 border border-border rounded-xl bg-background self-start">
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FieldGroup className="grid grid-cols-2 gap-4">
                  <div className="col-span-2 text-sm font-bold text-muted-foreground mt-2 border-b border-border pb-1">
                    Модель
                  </div>
                  <Field className="col-span-2">
                    <FieldLabel htmlFor="model">Модель</FieldLabel>
                    <Select value={form.watch('model')} onValueChange={handleModelChange}>
                      <SelectTrigger id="model">
                        <SelectValue placeholder="Выберите модель" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="llama-3.3-70b">Llama 3.3 70B</SelectItem>
                        <SelectItem value="manual">Ввести вручную</SelectItem>
                      </SelectContent>
                    </Select>
                    {form.formState.errors.model && (
                      <FieldError>{form.formState.errors.model.message}</FieldError>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="params_b">Число параметров, млрд</FieldLabel>
                    <Input
                      id="params_b"
                      type="number"
                      placeholder="Например, 70"
                      readOnly={form.watch('model') !== 'manual'}
                      {...form.register('params_b', { required: 'Укажите параметры' })}
                    />
                    {form.formState.errors.params_b && (
                      <FieldError>{form.formState.errors.params_b.message}</FieldError>
                    )}
                  </Field>

                  {form.watch('model') === 'manual' && (
                    <>
                      <Field>
                        <FieldLabel htmlFor="layers">Слои</FieldLabel>
                        <Input
                          id="layers"
                          type="number"
                          placeholder="Например, 80"
                          {...form.register('layers', {
                            required: 'Заполните поле «Слои»',
                            min: { value: 1, message: 'Значение должно быть больше нуля' },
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
                          placeholder="Например, 64"
                          {...form.register('heads', {
                            required: 'Заполните поле «Головы внимания»',
                            min: { value: 1, message: 'Значение должно быть больше нуля' },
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
                          placeholder="Например, 8"
                          {...form.register('kv_heads', {
                            required: 'Заполните поле «KV-головы»',
                            min: { value: 1, message: 'Значение должно быть больше нуля' },
                          })}
                        />
                        {form.formState.errors.kv_heads && (
                          <FieldError>{form.formState.errors.kv_heads.message}</FieldError>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="head_dim">Длина головы</FieldLabel>
                        <Input
                          id="head_dim"
                          type="number"
                          placeholder="Например, 128"
                          {...form.register('head_dim', {
                            required: 'Заполните поле «Длина головы»',
                            min: { value: 1, message: 'Значение должно быть больше нуля' },
                          })}
                        />
                        {form.formState.errors.head_dim && (
                          <FieldError>{form.formState.errors.head_dim.message}</FieldError>
                        )}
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
                      placeholder="Например, 2,5"
                      {...form.register('rps', {
                        required: 'Заполните поле «Пиковая нагрузка»',
                        min: { value: 0.01, message: 'Значение должно быть больше 0.01' },
                        max: { value: 10000, message: 'Значение должно быть от 0,01 до 10 000' },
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
                      placeholder="Например, 100"
                      {...form.register('sessions', {
                        required: 'Заполните поле «Число сессий»',
                        min: { value: 1, message: 'Значение должно быть больше нуля' },
                        max: { value: 100000, message: 'Значение должно быть от 1 до 100 000' },
                      })}
                    />
                    {form.formState.errors.sessions && (
                      <FieldError>{form.formState.errors.sessions.message}</FieldError>
                    )}
                  </Field>

                  <Field className="col-span-2">
                    <FieldLabel htmlFor="context">
                      {form.watch('model') === 'manual'
                        ? 'Макс. контекст модели, токенов'
                        : 'Контекст, токенов'}
                    </FieldLabel>
                    <Input
                      id="context"
                      type="number"
                      placeholder="Например, 8000"
                      readOnly={form.watch('model') !== 'manual'}
                      {...form.register('context', {
                        required: 'Заполните поле «Контекст»',
                        min: { value: 1, message: 'Значение должно быть больше нуля' },
                      })}
                    />
                    {form.formState.errors.context && (
                      <FieldError>{form.formState.errors.context.message}</FieldError>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="request">Запрос, токенов</FieldLabel>
                    <Input
                      id="request"
                      type="number"
                      placeholder="Например, 7000"
                      {...form.register('request', {
                        required: 'Заполните поле «Запрос»',
                        min: { value: 1, message: 'Значение должно быть больше нуля' },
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
                      placeholder="Например, 1000"
                      {...form.register('response', {
                        required: 'Заполните поле «Ответ»',
                        min: { value: 1, message: 'Значение должно быть больше нуля' },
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
                      htmlFor="ttft"
                      className="min-h-[40px] flex items-start leading-tight"
                    >
                      Первый токен (p99), с
                    </FieldLabel>
                    <Input
                      id="ttft"
                      step="0.01"
                      type="number"
                      placeholder="Например, 0,45"
                      {...form.register('ttft', {
                        required: 'Заполните поле «Первый токен»',
                        min: { value: 0.05, message: 'Значение должно быть больше 0.05' },
                      })}
                    />
                    {form.formState.errors.ttft && (
                      <FieldError>{form.formState.errors.ttft.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel
                      htmlFor="tpot"
                      className="min-h-[40px] flex items-start leading-tight"
                    >
                      Следующий токен (p99), мс
                    </FieldLabel>
                    <Input
                      id="tpot"
                      type="number"
                      placeholder="Например, 40"
                      {...form.register('tpot', {
                        required: 'Заполните поле «Следующий токен»',
                        min: { value: 1, message: 'Значение должно быть больше нуля' },
                        max: { value: 100000, message: 'Значение должно быть от 1 до 100 000' },
                      })}
                    />
                    {form.formState.errors.tpot && (
                      <FieldError>{form.formState.errors.tpot.message}</FieldError>
                    )}
                  </Field>
                  <div className="col-span-2 text-sm font-bold text-muted-foreground mt-4 border-b border-border pb-1">
                    Развёртывание
                  </div>
                  <Field>
                    <FieldLabel htmlFor="gpu">GPU из каталога</FieldLabel>
                    <Select
                      value={form.watch('gpu')}
                      onValueChange={(value) => form.setValue('gpu', value)}
                    >
                      <SelectTrigger id="gpu">
                        <SelectValue placeholder="Выберите GPU" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Авто (все доступные)</SelectItem>
                        <SelectItem value="h100">NVIDIA H100</SelectItem>
                        <SelectItem value="metax-c500">MetaX C500</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="weight_precision">Точность весов</FieldLabel>
                    <Select
                      value={form.watch('weight_precision')}
                      onValueChange={(value) => form.setValue('weight_precision', value)}
                    >
                      <SelectTrigger id="weight_precision">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="fp16">FP16 / BF16</SelectItem>
                        <SelectItem value="fp8">FP8</SelectItem>
                        <SelectItem value="int8">INT8</SelectItem>
                        <SelectItem value="int4">FP4</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="kv_precision">Точность KV-кэша</FieldLabel>
                    <Select
                      value={form.watch('kv_precision')}
                      onValueChange={(value) => form.setValue('kv_precision', value)}
                    >
                      <SelectTrigger id="kv_precision">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="fp16">16 бит (FP16/BF16)</SelectItem>
                        <SelectItem value="fp8">8 бит (FP8)</SelectItem>
                        <SelectItem value="int8">INT8</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="batch_size">Размер батча</FieldLabel>
                    <Input
                      id="batch_size"
                      type="number"
                      placeholder="Авто или число"
                      {...form.register('batch_size')}
                    />
                  </Field>
                </FieldGroup>

                <Button type="submit" className="w-full mt-6" disabled={!form.formState.isValid}>
                  Рассчитать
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
                    <Button variant="outline" size="sm">
                      <Icon icon="solar:sort-vertical-linear" className="mr-2" />
                      <span className="text-foreground">TCO</span>
                    </Button>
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

        <TabsContent value="own">{/* форма своего оборудования */}</TabsContent>
      </Tabs>
    </section>
  );
}
