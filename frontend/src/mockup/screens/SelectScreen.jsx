// Экран 1 «Подбор» — форма нагрузки. «Подобрать» ведёт на результат.
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Panel, SectionTitle } from '../components/Panel';
import { Check, Choice, NumberField } from '../components/Fields';
import { go } from '../useHashRoute';
import { defaults as d, options } from '../data/select';

export default function SelectScreen() {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go('result');
      }}
      className="flex flex-col gap-5"
    >
      <h1 className="text-2xl">Подбор конфигурации</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel>
          <div className="grid grid-cols-2 gap-4">
            <SectionTitle>Модель</SectionTitle>
            <Choice
              id="model"
              label="Модель"
              options={options.models}
              defaultValue={d.model}
              className="col-span-2"
            />
            <Choice
              id="weights"
              label="Точность весов"
              options={options.weights}
              defaultValue={d.weights}
            />
            <Choice id="kv" label="KV-кэш" options={options.kv} defaultValue={d.kv} />
          </div>
        </Panel>

        <Panel>
          <div className="grid grid-cols-2 gap-4">
            <SectionTitle>Нормы p99</SectionTitle>
            <NumberField id="ttft" label="TTFT p99, не более" defaultValue={d.ttft} suffix="мс" />
            <NumberField id="tpot" label="TPOT p99, не более" defaultValue={d.tpot} suffix="мс" />
          </div>
        </Panel>

        <Panel>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <SectionTitle>Нагрузка</SectionTitle>
            <NumberField id="rps" label="Пиковая нагрузка, RPS" defaultValue={d.rps} />
            <NumberField id="sessions" label="Одновременных сессий" defaultValue={d.sessions} />
            <NumberField id="s" label="Сессий на копию, S" defaultValue={d.sessionsPerCopy} />
            <NumberField id="tin" label="T_in, токенов" defaultValue={d.tokensIn} />
            <NumberField id="tout" label="T_out, токенов" defaultValue={d.tokensOut} />
          </div>
        </Panel>

        <Panel>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <SectionTitle>Условия</SectionTitle>
            <NumberField id="reserve" label="Запас по RPS" defaultValue={d.rpsReserve} suffix="%" />
            <NumberField id="horizon" label="Горизонт TCO" defaultValue={d.horizon} suffix="лет" />
            <NumberField id="rack" label="Лимит стойки" defaultValue={d.rackLimit} suffix="кВт" />
            <Choice id="gpus" label="GPU" options={options.gpus} defaultValue={d.gpus} />
            <Choice
              id="platforms"
              label="Платформы"
              options={options.platforms}
              defaultValue={d.platforms}
            />
            <div className="flex items-end pb-2.5">
              <Check id="n1" label="Резерв N+1" defaultChecked={d.nPlusOne} />
            </div>
          </div>
        </Panel>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" className="px-6 text-base font-bold">
          <Icon icon="solar:calculator-linear" />
          Подобрать
        </Button>
        <span className="text-sm text-muted-foreground">
          Расчёт сохранится с версией настроек № {d.settingsVersion}
        </span>
      </div>
    </form>
  );
}
