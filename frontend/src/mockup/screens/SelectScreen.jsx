// Экран 1 «Новый подбор». Сверху — то, что инженер знает от заказчика: модель, нагрузка, нормы.
// Всё остальное подставлено из настроек и спрятано в «Дополнительно».
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Choice, NumberField, Segmented } from '../components/Fields';
import { Switch } from '../components/Switch';
import { Hint } from '../components/Hint';
import { go } from '../useHashRoute';
import { num } from '../format';
import { terms } from '../data/terms';
import { defaults as d, models, options } from '../data/select';

function Card({ title, children }) {
  return (
    <section className="p-5 border border-border rounded-xl bg-background">
      <h2 className="text-base mb-4">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({ label, hint, checked, onChange }) {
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
  const [kvFp8, setKvFp8] = useState(d.kvFp8);
  const [reserve, setReserve] = useState(d.reserve);
  const context = models.find((m) => m.name === d.model).context;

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
              label="Модель из каталога"
              options={[...models.map((m) => m.name), 'Ввести вручную']}
              defaultValue={d.model}
            />
            <Segmented
              label="Точность весов"
              options={[
                ['16', '16 бит'],
                ['8', 'FP8'],
              ]}
              value={weights}
              onChange={setWeights}
            />
          </div>
        </Card>

        <Card title="Нормы задержки, p99">
          <div className="grid grid-cols-2 gap-4">
            <NumberField
              id="ttft"
              label="TTFT"
              hint={terms.ttft}
              defaultValue={d.ttft}
              suffix="мс"
            />
            <NumberField
              id="tpot"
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
            label="Сессий одновременно"
            hint={terms.sessions}
            defaultValue={d.sessions}
          />
          <NumberField id="tin" label="Запрос" defaultValue={d.tokensIn} suffix="ток." />
          <NumberField id="tout" label="Ответ" defaultValue={d.tokensOut} suffix="ток." />
        </div>
        <p className="text-xs text-muted-foreground mt-3 tabular">
          Контекст {num(d.tokensIn + d.tokensOut)} из {num(context)} токенов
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
              kvFp8 && 'KV в FP8',
              `стойка ${d.rackLimit} кВт`,
              'любые GPU',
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
              <NumberField id="batch" label="Запросов одновременно" defaultValue={d.batchValue} />
            )}
          </div>
          <NumberField
            id="margin"
            label="Запас по RPS"
            hint={terms.rpsMargin}
            defaultValue={d.rpsMargin}
            suffix="%"
          />
          <NumberField id="rack" label="Лимит стойки" defaultValue={d.rackLimit} suffix="кВт" />
          <Choice id="gpu" label="GPU" options={options.gpus} defaultValue={d.gpu} />
          <Choice
            id="platform"
            label="Серверная платформа"
            options={options.platforms}
            defaultValue={d.platform}
          />
          <div className="flex flex-col justify-end">
            <Toggle
              label="Запасной экземпляр (N+1)"
              hint={terms.reserve}
              checked={reserve}
              onChange={setReserve}
            />
            <Toggle
              label="FP8 для KV-кэша"
              hint={terms.kvFp8}
              checked={kvFp8}
              onChange={setKvFp8}
            />
          </div>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" className="h-10 px-6 text-base font-bold">
          Подобрать
        </Button>
        <span className="text-sm text-muted-foreground">
          Настройки расчёта № {d.settingsVersion}
        </span>
      </div>
    </form>
  );
}
