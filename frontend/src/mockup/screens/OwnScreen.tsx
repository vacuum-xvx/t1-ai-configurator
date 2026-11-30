// Экран 5 «Своё оборудование» — потянет ли имеющееся железо модель и нагрузку, и чего не хватает
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Metric, Panel, SectionTitle } from '../components/Panel';
import { Choice, NumberField, Segmented } from '../components/Fields';
import { Hint } from '../components/Hint';
import { num, rub } from '../format';
import { fits, gpuOptions, platformOptions } from '../data/select';
import { terms } from '../data/terms';
import {
  defaults as d,
  buildTests,
  kvPrecisions,
  metrics,
  options,
  precisions,
  remedies,
  verdict,
} from '../data/own';

const head = 'text-brand font-bold py-3 px-3';
const right = `${head} text-right`;

function Need({ has, need, unit }: { has: number; need: number; unit?: string }) {
  return (
    <span className="tabular">
      <b className="text-destructive-text">{num(has, unit === 'RPS' ? 1 : 0)}</b>
      <span className="text-muted-foreground">
        {' '}
        из {num(need, unit === 'RPS' ? 1 : 0)} {unit}
      </span>
    </span>
  );
}

export default function OwnScreen() {
  const [mode, setMode] = useState('catalog');
  const [kv, setKv] = useState(d.kv);
  const [gpu, setGpu] = useState(d.gpu);
  const [platform, setPlatform] = useState(d.platform);
  const pickGpu = (g: string) => {
    setGpu(g);
    if (!fits[g]?.includes(platform)) setPlatform(options.platforms[0]);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-5">
      <form
        onSubmit={(e) => e.preventDefault()}
        className="p-5 border border-border rounded-xl bg-background self-start grid grid-cols-2 gap-4"
      >
        <SectionTitle>Оборудование</SectionTitle>
        <Segmented
          className="col-span-2"
          options={[
            ['catalog', 'Из каталога'],
            ['manual', 'Вручную'],
          ]}
          value={mode}
          onChange={setMode}
        />
        {mode === 'catalog' ? (
          <>
            <Choice
              id="build"
              label="Сборка"
              options={options.builds}
              defaultValue={d.build}
              className="col-span-2"
            />
            <p className="col-span-2 -mt-2 text-xs text-muted-foreground">
              Тесты сборки:{' '}
              {buildTests.map((t) => (
                <a key={t.id} href="#/tests" className="text-link hover:underline">
                  {t.label}
                </a>
              ))}
            </p>
          </>
        ) : (
          <>
            <Choice
              id="own-gpu"
              search
              label="GPU"
              options={gpuOptions(options.gpus, platform)}
              value={gpu}
              onChange={pickGpu}
              className="col-span-2"
            />
            <NumberField id="own-cards" label="Карт в сервере" defaultValue={d.cardsPerServer} />
            <NumberField id="own-servers" label="Серверов" defaultValue={d.servers} />
            <Choice
              id="own-platform"
              label="Платформа"
              options={platformOptions(options.platforms, gpu)}
              value={platform}
              onChange={setPlatform}
              className="col-span-2"
            />
          </>
        )}

        <SectionTitle>Модель и нагрузка</SectionTitle>
        <Choice
          id="own-model"
          search
          label="Модель"
          options={options.models}
          defaultValue={d.model}
          className="col-span-2"
        />
        <Choice
          id="own-weights"
          label="Точность весов"
          hint={terms.weights}
          options={precisions.map((p) => p.label)}
          defaultValue={precisions.find((p) => p.id === d.weights)?.label}
          className="col-span-2"
        />
        <Segmented
          className="col-span-2"
          label="Точность KV-кэша"
          hint={terms.kv}
          options={kvPrecisions}
          value={kv}
          onChange={setKv}
        />
        <NumberField id="own-rps" label="Целевой RPS" defaultValue={d.rps} />
        <NumberField
          id="own-sessions"
          label="Сессий"
          hint={terms.sessions}
          defaultValue={d.sessions}
        />
        <NumberField id="own-tin" label="Запрос" defaultValue={d.tokensIn} suffix="ток." />
        <NumberField id="own-tout" label="Ответ" defaultValue={d.tokensOut} suffix="ток." />
        <NumberField
          id="own-ttft"
          label="TTFT p99"
          hint={terms.ttft}
          defaultValue={d.ttft}
          suffix="мс"
        />
        <NumberField
          id="own-tpot"
          label="TPOT p99"
          hint={terms.tpot}
          defaultValue={d.tpot}
          suffix="мс"
        />

        <Button type="submit" size="lg" className="col-span-2 h-10 text-base font-bold">
          Проверить
        </Button>
      </form>

      <div className="flex flex-col gap-5 min-w-0">
        <div className="p-4 rounded-xl bg-yellow-100 text-yellow-950 flex gap-3 items-start">
          <Icon icon="solar:danger-triangle-linear" className="text-2xl shrink-0 text-yellow-700" />
          <div>
            <div className="text-lg font-bold">{verdict.title}</div>
            <div className="text-sm mt-1 flex flex-wrap gap-x-4">
              <Need has={verdict.has.rps} need={verdict.need.rps} unit="RPS" />
              <Need has={verdict.has.sessions} need={verdict.need.sessions} unit="сессий" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {metrics.map((m) => (
            <Metric key={m.label} {...m} />
          ))}
        </div>

        <Panel title="Как закрыть нехватку">
          <div className="border border-border rounded-xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead className={head}>
                    Вариант <Hint>{terms.quality}</Hint>
                  </TableHead>
                  <TableHead className={right}>RPS</TableHead>
                  <TableHead className={right}>Сессий</TableHead>
                  <TableHead className={right}>Затраты за 5 лет</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {remedies.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="px-3">
                      <div className="font-semibold">{r.name}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {r.holds ? (
                          <Badge className="border-0 bg-success text-success-foreground">
                            держит
                          </Badge>
                        ) : (
                          <Badge className="border-0 bg-destructive/15 text-destructive-text">
                            не держит
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground">{r.change}</span>
                        {r.quality === 'lower' && (
                          <Badge className="border-0 bg-yellow-200 text-yellow-900">
                            качество ниже
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 text-right tabular">{num(r.rps, 1)}</TableCell>
                    <TableCell className="px-3 text-right tabular">{r.sessions}</TableCell>
                    <TableCell className="px-3 text-right tabular">
                      {r.capex ? (
                        <>
                          <div className="font-semibold">{rub(r.capex)}</div>
                          <div className="text-xs text-muted-foreground">
                            + {rub(Number(r.opex))} эксплуатация
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">без докупки</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
