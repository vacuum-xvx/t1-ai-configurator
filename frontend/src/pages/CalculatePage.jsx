import { useForm } from 'react-hook-form';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api } from '@/api';
import { ResultVariantCard } from '@/components/result/result-variant-card';
import { RejectedVariants } from '@/components/result/rejected-variant-card';
import { Switch } from '@/components/ui/switch';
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
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(true);

  const form = useForm({
    defaultValues: {
      model: '',
      weight_precision: '16',
      ttft_ms: '500',
      tpot_ms: '50',
      rps: '10',
      sessions: '100',
      request: '2000',
      response: '500',
      batch_mode: 'auto',
      reserve_percent: '20',
      rack_limit: '8',
      gpu: 'auto',
      server_platform: 'auto',
      kv_precision: '16',
      n_plus_one: true,
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    api
      .getModels()
      .then(setModels)
      .catch(() => toast.error('Ошибка загрузки моделей'));
    api
      .getGpus()
      .then(setGpus)
      .catch(() => toast.error('Ошибка загрузки GPU'));
  }, []);

  const selectedModel = models.find((m) => String(m.id) === String(form.watch('model')));

  const reqLen = Number(form.watch('request')) || 0;
  const resLen = Number(form.watch('response')) || 0;
  const currentCtx = reqLen + resLen;
  const maxCtx = selectedModel?.maxContextTokens || 0;

  const onSubmit = async (data) => {
    setIsLoading(true);

    const payload = {
      scenario: 'NEW_SELECTION',
      model: {
        modelId: Number(data.model),
        maxContextTokens: maxCtx,
      },
      weightsPrecision: data.weight_precision === 'fp8' ? 'FP8' : 'FP16',
      kvPrecision:
        data.kv_precision === 'fp8' ? 'FP8' : data.kv_precision === 'int8' ? 'INT8' : 'FP16',
      load: {
        inputTokens: Number(data.request),
        outputTokens: Number(data.response),
        contextTokens: currentCtx,
        sessions: Number(data.sessions),
        targetTtftSeconds: Number(data.ttft_ms) / 1000,
        targetTpotMs: Number(data.tpot_ms),
        targetRps: Number(data.rps),
      },
      equipment: data.gpu !== 'auto' ? { gpuId: Number(data.gpu) } : null,
      serverPlatform: data.server_platform !== 'auto' ? data.server_platform : null,
      reservePercent: Number(data.reserve_percent),
      nPlusOne: data.n_plus_one,
      rackLimitKw: Number(data.rack_limit),
      author: 'user',
      comment: 'Подбор через интерфейс',
    };

    try {
      const res = await api.calculate(payload);

      const isSuccess = !!(res.selected && res.result);
      const variants = [];
      const rejected = [];
      const formatMln = (val) => (val / 1000000).toFixed(1) + ' млн ₽';

      if (isSuccess) {
        variants.push({
          id: 'best-variant',
          name: `${res.selected.gpuName} × ${res.selected.gpuCount}`,
          isBest: true,
          tco: res.result.cost?.totalTcoRub ? formatMln(res.result.cost.totalTcoRub) : 'Нет данных',
          tcoPeriod: `TCO за ${res.result.cost?.horizonYears || 5} лет`,
          memory: {
            needed: Math.round(res.result.memory.totalGb),
            available: Math.round(res.result.memory.availableGb),
            unit: 'ГБ',
          },
          power: {
            value: (res.result.placement.totalPowerKw || 0).toFixed(1),
            limit: Number(data.rack_limit),
            unit: 'кВт',
          },
          ttft: `≈ ${Math.round(res.result.performance.ttftMs)} мс`,
          tpot: `≈ ${Math.round(res.result.performance.tpotMs)} мс`,
          server: `${res.result.placement.servers || 1} сервер(ов)`,
          capex: res.result.cost?.capexRub ? formatMln(res.result.cost.capexRub) : 'Нет данных',
          speedSource: 'по формуле',
          precision: data.weight_precision === 'fp8' ? 'FP8' : '16 бит',
          status: 'available',
        });
      }

      if (res.rejectedCandidates) {
        res.rejectedCandidates.forEach((candidate, idx) => {
          rejected.push({
            id: `rejected-${idx}`,
            name: `${candidate.gpuName} × ${candidate.tp}`,
            reason: candidate.reason || 'Не подходит',
            details: candidate.code ? `Код: ${candidate.code}` : '',
          });
        });
      }

      setResults({ verdict: isSuccess ? 'Помещается' : 'Не помещается', variants, rejected });
    } catch (error) {
      console.error(error);
      toast.error(error.message || 'Сервер недоступен или ошибка в данных');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1200px] mx-auto">
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
          <Card className="p-5 rounded-xl border-border bg-background shadow-none">
            <h3 className="font-bold text-lg">Модель</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field className="col-span-2 md:col-span-1">
                <FieldLabel>Модель из каталога</FieldLabel>
                <Select
                  value={form.watch('model')}
                  onValueChange={(v) => form.setValue('model', v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Выберите модель" />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((m) => (
                      <SelectItem key={m.id} value={String(m.id)}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field className="col-span-2 md:col-span-1">
                <FieldLabel>
                  Точность весов{' '}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon
                        icon="solar:question-circle-linear"
                        className="inline text-muted-foreground"
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Точность хранения весов модели</p>
                    </TooltipContent>
                  </Tooltip>
                </FieldLabel>
                <Select
                  value={form.watch('weight_precision')}
                  onValueChange={(v) => form.setValue('weight_precision', v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="16">BF16 / FP16</SelectItem>
                    <SelectItem value="fp8">FP8</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <div className="col-span-2 text-sm text-muted-foreground flex items-center gap-1 mt-1">
                Тип нагрузки: инференс
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Icon icon="solar:question-circle-linear" />
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Тип нагрузки задан методикой</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </Card>

          <Card className="p-5 rounded-xl border-border bg-background shadow-none">
            <h3 className="font-bold text-lg">Нормы задержки, p99</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel>
                  TTFT{' '}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon
                        icon="solar:question-circle-linear"
                        className="inline text-muted-foreground"
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Время до первого токена</p>
                    </TooltipContent>
                  </Tooltip>
                </FieldLabel>
                <div className="relative">
                  <Input type="number" className="pr-10" {...form.register('ttft_ms')} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                    мс
                  </span>
                </div>
              </Field>
              <Field>
                <FieldLabel>
                  TPOT{' '}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon
                        icon="solar:question-circle-linear"
                        className="inline text-muted-foreground"
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Задержка следующего токена</p>
                    </TooltipContent>
                  </Tooltip>
                </FieldLabel>
                <div className="relative">
                  <Input type="number" className="pr-10" {...form.register('tpot_ms')} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                    мс
                  </span>
                </div>
              </Field>
            </div>
          </Card>
        </div>
        <Card className="p-5 rounded-xl border-border bg-background shadow-none">
          <h3 className="font-bold text-lg">Нагрузка</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Field>
              <FieldLabel>Целевой RPS</FieldLabel>
              <div className="relative">
                <Input type="number" className="pr-14" {...form.register('rps')} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                  запр/с
                </span>
              </div>
            </Field>
            <Field>
              <FieldLabel>Сессий одновременно</FieldLabel>
              <Input type="number" {...form.register('sessions')} />
            </Field>
            <Field>
              <FieldLabel>Запрос</FieldLabel>
              <div className="relative">
                <Input type="number" className="pr-10" {...form.register('request')} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                  ток.
                </span>
              </div>
            </Field>
            <Field>
              <FieldLabel>Ответ</FieldLabel>
              <div className="relative">
                <Input type="number" className="pr-10" {...form.register('response')} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                  ток.
                </span>
              </div>
            </Field>
          </div>
          <div className="mt-3 text-sm text-muted-foreground">
            Контекст {currentCtx} из {maxCtx} токенов
            <Tooltip>
              <TooltipTrigger asChild>
                <Icon icon="solar:question-circle-linear" className="inline ml-1" />
              </TooltipTrigger>
              <TooltipContent>
                <p>Сумма токенов запроса и ответа</p>
              </TooltipContent>
            </Tooltip>
            {currentCtx > maxCtx && (
              <span className="text-destructive-text font-bold ml-2">Превышает максимум!</span>
            )}
          </div>
        </Card>
        <Card className="p-5 rounded-xl border-border bg-background shadow-none">
          <div
            className="flex items-center gap-2 cursor-pointer"
            onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
          >
            <Icon
              icon={isAdvancedOpen ? 'solar:alt-arrow-down-linear' : 'solar:alt-arrow-right-linear'}
            />
            <h3 className="font-bold text-lg">Дополнительно</h3>
          </div>

          {isAdvancedOpen && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <Field>
                <FieldLabel>
                  Батч на экземпляр
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon
                        icon="solar:question-circle-linear"
                        className="inline text-muted-foreground"
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>
                        Сколько запросов один экземпляр модели обрабатывает одновременно. «Авто» —
                        самый большой батч, при котором TPOT укладывается в норму и хватает
                        видеопамяти
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </FieldLabel>
                <ToggleGroup
                  type="single"
                  value={form.watch('batch_mode')}
                  onValueChange={(v) => v && form.setValue('batch_mode', v)}
                  className="bg-muted p-1 rounded-lg w-fit justify-center"
                >
                  <ToggleGroupItem
                    value="auto"
                    className="flex-1 justify-center rounded-md px-6 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  >
                    Авто
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="manual"
                    className="flex-1 justify-center rounded-md px-6 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  >
                    Вручную
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>

              <Field>
                <FieldLabel>
                  Запас по RPS{' '}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon
                        icon="solar:question-circle-linear"
                        className="inline text-muted-foreground"
                      />
                    </TooltipTrigger>
                  </Tooltip>
                </FieldLabel>
                <div className="relative">
                  <Input type="number" className="pr-8" {...form.register('reserve_percent')} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                    %
                  </span>
                </div>
              </Field>

              <Field>
                <FieldLabel>Лимит стойки</FieldLabel>
                <div className="relative">
                  <Input type="number" className="pr-10" {...form.register('rack_limit')} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                    кВт
                  </span>
                </div>
              </Field>
              <Field>
                <FieldLabel>GPU</FieldLabel>
                <Select value={form.watch('gpu')} onValueChange={(v) => form.setValue('gpu', v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Любые из каталога</SelectItem>
                    {gpus.map((g) => (
                      <SelectItem key={g.id} value={String(g.id)}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Серверная платформа</FieldLabel>
                <Select
                  value={form.watch('server_platform')}
                  onValueChange={(v) => form.setValue('server_platform', v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Любые из каталога</SelectItem>
                    <SelectItem value="supermicro-421ge">Supermicro 421GE</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>
                  Точность KV-кэша
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon
                        icon="solar:question-circle-linear"
                        className="inline text-muted-foreground"
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>
                        FP8 вдвое уменьшает KV-кэш — полезно на длинном контексте. Качество почти не
                        меняется
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </FieldLabel>
                <ToggleGroup
                  type="single"
                  value={form.watch('kv_precision')}
                  onValueChange={(v) => v && form.setValue('kv_precision', v)}
                  className="bg-muted p-1 rounded-lg w-fit justify-center"
                >
                  <ToggleGroupItem
                    value="16"
                    className="flex-1 justify-center rounded-md px-4 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  >
                    16 бит
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="fp8"
                    className="flex-1 justify-center rounded-md px-4 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  >
                    FP8
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="int8"
                    className="flex-1 justify-center rounded-md px-4 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  >
                    INT8
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>
              <Field className="flex flex-row items-center justify-between gap-3 pt-8">
                <FieldLabel className="font-normal mb-0">Запасной экземпляр (N+1)</FieldLabel>

                <Switch
                  checked={form.watch('n_plus_one')}
                  onCheckedChange={(checked) => form.setValue('n_plus_one', checked)}
                />
              </Field>
            </div>
          )}
        </Card>

        <div className="flex items-center gap-4 mt-2">
          <Button
            type="submit"
            size="lg"
            className="px-8 bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
            disabled={isLoading}
          >
            {isLoading ? 'Подбираем...' : 'Подобрать'}
          </Button>
        </div>
      </form>

      {results && (
        <div className="mt-8 flex flex-col gap-4">
          <div
            className={`p-4 rounded-xl font-bold text-xl ${results.verdict.includes('Помещается') ? 'bg-success/20 text-green-700' : 'bg-destructive/15 text-destructive-text'}`}
          >
            {results.verdict}
          </div>
          {results.variants.map((variant) => (
            <ResultVariantCard key={variant.id} variant={variant} />
          ))}
          <RejectedVariants rejected={results.rejected} />
        </div>
      )}
    </div>
  );
}
