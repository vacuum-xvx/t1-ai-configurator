// Экран 1 «Новый подбор». Сверху — то, что инженер знает от заказчика: модель, нагрузка, нормы.
// Всё остальное подставлено из настроек и спрятано в «Дополнительно».
import { useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Choice, NumberField, Segmented } from '../components/Fields';
import { Switch } from '../components/Switch';
import { Hint } from '../components/Hint';
import { go } from '../useHashRoute';
import { num } from '../format';
import { terms } from '../data/terms';
import {
  defaults as d,
  kvPrecisions,
  manualFields,
  models,
  fits,
  options,
  gpuOptions,
  platformOptions,
  precisions,
} from '../data/select';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="p-5 border border-border rounded-xl bg-background">
      <h2 className="text-base mb-4">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 h-10">
      <span className="text-sm font-medium inline-flex items-center gap-1">
        {label}
        {hint && <Hint>{hint}</Hint>}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </label>
  );
}

export default function SelectScreen() {
  const [weights, setWeights] = useState(d.weights);
  const [batch, setBatch] = useState(d.batch);
  const [kv, setKv] = useState(d.kv);
  const [reserve, setReserve] = useState(d.reserve);
  const [model, setModel] = useState(d.model);
  const [gpu, setGpu] = useState(d.gpu);
  const [platform, setPlatform] = useState(d.platform);
  // Сменили GPU, а выбранная платформа ему не подходит — сбрасываем на «любые»
  const pickGpu = (g: string) => {
    setGpu(g);
    if (fits[g] && !fits[g]?.includes(platform)) setPlatform(options.platforms[0]);
  };
  const [tokens, setTokens] = useState({ tin: d.tokensIn, tout: d.tokensOut });
  const manual = model === 'Ввести вручную';
  const context = manual ? 128000 : (models.find((m) => m.name === model)?.context ?? 0);
  const used = tokens.tin + tokens.tout;
  // Значения, которые проверяем друг против друга
  const [v, setV] = useState({
    ttft: d.ttft,
    tpot: d.tpot,
    sessions: d.sessions,
    batch: d.batchValue,
    rack: d.rackLimit,
    n: 70.6,
    nAct: 70.6,
  });
  const track = (key: keyof typeof v) => (value: number) => setV((x) => ({ ...x, [key]: value }));
  // error — расчёт невозможен, кнопка неактивна; warn — посчитаем, но данные спорят
  const issues = [
    used > context && {
      level: 'warn',
      text: `Запрос + ответ (${num(used)}) больше контекста модели (${num(context)})`,
    },
    v.ttft < v.tpot && {
      level: 'warn',
      text: 'TTFT меньше TPOT. Проверьте заданные значения.',
    },
    batch === 'manual' &&
      v.batch > v.sessions && {
        level: 'warn',
        text: `Батч ${v.batch} больше числа сессий ${v.sessions} — экземпляр не загрузится полностью`,
      },
    (v.rack < 8 || v.rack > 20) && { level: 'error', text: 'Лимит стойки по ТЗ — от 8 до 20 кВт' },
    manual && v.nAct > v.n && { level: 'error', text: 'Активных параметров больше, чем всего' },
  ].filter((issue) => issue !== false);
  const blocked = issues.some((i) => i.level === 'error');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go('result');
      }}
      className="max-w-[960px] flex flex-col gap-5"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-5">
        <Card title="Модель">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 items-end">
            <Choice
              id="model"
              search
              label="Модель из каталога"
              options={[...models.map((m) => m.name), 'Ввести вручную']}
              defaultValue={d.model}
              onChange={setModel}
            />
            <Field>
              <FieldLabel htmlFor="weights" className="gap-1">
                Точность весов <Hint>{terms.weights}</Hint>
              </FieldLabel>
              <Select value={weights} onValueChange={setWeights}>
                <SelectTrigger id="weights" className="w-full h-10 sm:w-[260px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {precisions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      <span className="flex w-full justify-between gap-4">
                        {p.label}
                        {!manual && (
                          <span className="text-muted-foreground tabular">{p.gb} ГБ</span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {manual && (
            <div className="grid grid-cols-3 gap-4 mt-4">
              {manualFields.map(([id, label, suffix, example]) => (
                <NumberField
                  key={id}
                  onChange={id === 'n' || id === 'nAct' ? track(id) : undefined}
                  id={`m-${id}`}
                  label={label}
                  defaultValue={example}
                  suffix={suffix}
                />
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-3 inline-flex items-center gap-1">
            Тип нагрузки: инференс <Hint>{terms.workload}</Hint>
          </p>
        </Card>

        <Card title="Нормы задержки, p99">
          <div className="grid grid-cols-2 gap-4">
            <NumberField
              id="ttft"
              onChange={track('ttft')}
              label="TTFT"
              hint={terms.ttft}
              defaultValue={d.ttft}
              suffix="мс"
            />
            <NumberField
              id="tpot"
              onChange={track('tpot')}
              label="TPOT"
              hint={terms.tpot}
              defaultValue={d.tpot}
              suffix="мс"
            />
          </div>
        </Card>
      </div>

      <Card title="Нагрузка">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <NumberField id="rps" label="Целевой RPS" defaultValue={d.rps} suffix="запр/с" />
          <NumberField
            id="sessions"
            onChange={track('sessions')}
            label="Сессий одновременно"
            hint={terms.sessions}
            defaultValue={d.sessions}
          />
          <NumberField
            id="tin"
            label="Запрос"
            defaultValue={d.tokensIn}
            suffix="ток."
            onChange={(v) => setTokens((t) => ({ ...t, tin: v }))}
          />
          <NumberField
            id="tout"
            label="Ответ"
            defaultValue={d.tokensOut}
            suffix="ток."
            onChange={(v) => setTokens((t) => ({ ...t, tout: v }))}
          />
        </div>
        <p
          className={`text-xs mt-3 tabular inline-flex items-center gap-1 ${used > context ? 'text-destructive-text font-semibold' : 'text-muted-foreground'}`}
        >
          Контекст {num(used)} из {num(context)} токенов
          <Hint>{terms.context}</Hint>
        </p>
      </Card>

      <details className="group p-5 border border-border rounded-xl bg-background">
        <summary className="flex flex-wrap items-center gap-x-3 gap-y-1 cursor-pointer list-none">
          <Icon
            icon="solar:alt-arrow-right-linear"
            className="transition-transform group-open:rotate-90"
          />
          <span className="font-bold">Дополнительно</span>
          <span className="text-sm text-muted-foreground group-open:hidden">
            {[
              batch === 'auto' ? 'батч авто' : 'батч вручную',
              `запас ${d.rpsMargin} %`,
              reserve && 'N+1',
              kv !== '16' && `KV в ${kvPrecisions.find(([id]) => id === kv)?.[1]}`,
              `стойка ${d.rackLimit} кВт`,
              gpu === options.gpus[0] ? 'любые GPU' : gpu,
              platform !== options.platforms[0] && platform,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </summary>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4 mt-5">
          <div className="flex flex-col gap-2">
            <Segmented
              label="Батч на экземпляр"
              hint={terms.batch}
              options={[
                ['auto', 'Авто'],
                ['manual', 'Вручную'],
              ]}
              value={batch}
              onChange={setBatch}
            />
            {batch === 'manual' && (
              <NumberField
                id="batch"
                label="Запросов одновременно"
                defaultValue={d.batchValue}
                onChange={track('batch')}
              />
            )}
          </div>
          <NumberField
            id="margin"
            label="Запас по RPS"
            hint={terms.rpsMargin}
            defaultValue={d.rpsMargin}
            suffix="%"
          />
          <NumberField
            id="rack"
            label="Лимит стойки"
            defaultValue={d.rackLimit}
            suffix="кВт"
            onChange={track('rack')}
          />
          <Choice
            id="gpu"
            search
            label="GPU"
            options={gpuOptions(options.gpus, platform)}
            value={gpu}
            onChange={pickGpu}
          />
          <Choice
            id="platform"
            search
            label="Серверная платформа"
            options={platformOptions(options.platforms, gpu)}
            value={platform}
            onChange={setPlatform}
          />
          <Segmented
            label="Точность KV-кэша"
            hint={terms.kv}
            options={kvPrecisions}
            value={kv}
            onChange={setKv}
          />
          <div className="flex flex-col justify-end">
            <Toggle
              label="Запасной экземпляр (N+1)"
              hint={terms.reserve}
              checked={reserve}
              onChange={setReserve}
            />
          </div>
        </div>
      </details>

      {issues.length > 0 && (
        <ul className="flex flex-col gap-1.5 p-4 rounded-xl bg-yellow-50 border border-yellow-300">
          {issues.map((i) => (
            <li
              key={i.text}
              className={`flex items-center gap-2 text-sm ${i.level === 'error' ? 'text-destructive-text font-semibold' : 'text-yellow-900'}`}
            >
              <Icon
                icon={
                  i.level === 'error' ? 'solar:close-circle-linear' : 'solar:danger-triangle-linear'
                }
                className="shrink-0"
              />
              {i.text}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          size="lg"
          disabled={blocked}
          className="h-10 px-6 text-base font-bold"
        >
          Подобрать
        </Button>
        <span className="text-sm text-muted-foreground">
          Настройки расчёта № {d.settingsVersion}
        </span>
      </div>
    </form>
  );
}
