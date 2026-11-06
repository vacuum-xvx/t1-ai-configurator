import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useForm } from 'react-hook-form';
import { Field, FieldLabel, FieldError, FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';

export default function CalculatePage() {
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
    },
    mode: 'onChange',
  });

  const onSubmit = (data) => {
    console.log('Данные формы:', data);
  };

  return (
    <section>
      <Tabs defaultValue="new" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger
            value="new"
            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            Новый подбор
          </TabsTrigger>
          <TabsTrigger
            value="own"
            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            Своё оборудование
          </TabsTrigger>
        </TabsList>

        <TabsContent value="new">
          <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-6 mt-4">
            <div className="p-5 border border-border rounded-xl bg-background self-start">
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {/* Модель — на всю ширину */}
                <Field>
                  <FieldLabel htmlFor="model">Модель</FieldLabel>
                  <Select
                    value={form.watch('model')}
                    onValueChange={(value) =>
                      form.setValue('model', value, { shouldValidate: true })
                    }
                  >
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
                  <FieldLabel htmlFor="load">Тип нагрузки</FieldLabel>
                  <Select
                    value={form.watch('load')}
                    onValueChange={(value) =>
                      form.setValue('load', value, { shouldValidate: true })
                    }
                  >
                    <SelectTrigger id="load">
                      <SelectValue placeholder="Выберите тип нагрузки" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inference">Инференс</SelectItem>
                    </SelectContent>
                  </Select>
                  {form.formState.errors.load && (
                    <FieldError>{form.formState.errors.load.message}</FieldError>
                  )}
                </Field>

                <FieldGroup className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel htmlFor="rps">Пиковая нагрузка, RPS</FieldLabel>
                    <Input
                      id="rps"
                      type="number"
                      step="0.01"
                      placeholder="2.5"
                      {...form.register('rps', {
                        required: 'Заполните поле «Пиковая нагрузка»',
                        min: {
                          value: 0.01,
                          message: 'Значение должно быть больше 0.01',
                        },
                        max: {
                          value: 10000,
                          message: 'Значение должно быть от 0,01 до 10 000',
                        },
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
                        required: 'Заполните поле «Число сессий»',
                        min: {
                          value: 1,
                          message: 'Значение должно быть больше нуля',
                        },
                        max: {
                          value: 100000,
                          message: 'Значение должно быть от 1 до 100 000',
                        },
                      })}
                    />
                    {form.formState.errors.sessions && (
                      <FieldError>{form.formState.errors.sessions.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="context">Контекст, токенов</FieldLabel>
                    <Input
                      id="context"
                      type="number"
                      placeholder="8000"
                      {...form.register('context', {
                        required: 'Заполните поле «Контекст»',
                        min: {
                          value: 1,
                          message: 'Значение должно быть больше нуля',
                        },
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
                      placeholder="7000"
                      {...form.register('request', {
                        required: 'Заполните поле «Запрос, токенов»',
                        min: {
                          value: 1,
                          message: 'Значение должно быть больше нуля',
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
                        required: 'Заполните поле «Ответ, токенов»',
                        min: {
                          value: 1,
                          message: 'Значение должно быть больше нуля',
                        },
                      })}
                    />
                    {form.formState.errors.response && (
                      <FieldError>{form.formState.errors.response.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="ttft">Первый токен, 99%</FieldLabel>
                    <Input
                      id="ttft"
                      type="number"
                      placeholder="0,45"
                      {...form.register('ttft', {
                        required: 'Заполните поле «Первый токен»',
                        min: {
                          value: 0.001,
                          message: 'Значение должно быть больше нуля',
                        },
                      })}
                    />
                    {form.formState.errors.ttft && (
                      <FieldError>{form.formState.errors.ttft.message}</FieldError>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="tpot">Следующий токен, 99%</FieldLabel>
                    <Input
                      id="tpot"
                      type="number"
                      placeholder="40"
                      {...form.register('tpot', {
                        required: 'Заполните поле «Следующий токен»',
                        min: {
                          value: 1,
                          message: 'Значение должно быть больше нуля',
                        },
                        max: {
                          value: 100000,
                          message: 'Значение должно быть от 1 до 100 000',
                        },
                      })}
                    />
                    {form.formState.errors.tpot && (
                      <FieldError>{form.formState.errors.tpot.message}</FieldError>
                    )}
                  </Field>
                </FieldGroup>

                <Button type="submit" className="w-full">
                  Рассчитать
                </Button>
              </form>
            </div>
            <div className="hidden lg:flex items-center justify-center border border-dashed border-border rounded-xl text-muted-foreground">
              Здесь появятся результаты расчёта
            </div>
          </div>
        </TabsContent>

        <TabsContent value="own">{/* форма своего оборудования */}</TabsContent>
      </Tabs>
    </section>
  );
}
