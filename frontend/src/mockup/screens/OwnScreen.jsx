// Экран 5 «Своё оборудование» — проверка, потянет ли имеющееся железо нагрузку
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
import { Choice, NumberField } from '../components/Fields';
import { num } from '../format';
import { defaults as d, metrics, options, remedies, verdict } from '../data/own';

const head = 'text-brand font-bold py-3 px-3';

export default function OwnScreen() {
  const [mode, setMode] = useState('catalog');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-5">
      <Panel className="self-start">
        <form onSubmit={(e) => e.preventDefault()} className="grid grid-cols-2 gap-4">
          <div
            className="col-span-2 grid grid-cols-2 gap-1 bg-muted rounded-lg p-[3px]"
            role="radiogroup"
          >
            {[
              ['catalog', 'Сборка из каталога'],
              ['manual', 'Ввести вручную'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={mode === id}
                onClick={() => setMode(id)}
                className={`rounded-md py-1.5 text-sm font-medium transition-colors ${mode === id ? 'bg-background shadow-sm' : 'text-foreground/60 hover:text-foreground'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Choice
            id="build"
            label="Сборка"
            options={options.builds}
            defaultValue={d.build}
            className="col-span-2"
          />
          <Choice
            id="own-model"
            label="Модель"
            options={options.models}
            defaultValue={d.model}
            className="col-span-2"
          />

          <SectionTitle>Нагрузка</SectionTitle>
          <NumberField id="own-rps" label="RPS" defaultValue={d.rps} />
          <NumberField id="own-sessions" label="Сессий" defaultValue={d.sessions} />
          <NumberField id="own-s" label="S" defaultValue={d.sessionsPerCopy} />
          <div />
          <NumberField id="own-tin" label="T_in" defaultValue={d.tokensIn} />
          <NumberField id="own-tout" label="T_out" defaultValue={d.tokensOut} />

          <SectionTitle>Нормы p99</SectionTitle>
          <NumberField id="own-ttft" label="TTFT" defaultValue={d.ttft} suffix="мс" />
          <NumberField id="own-tpot" label="TPOT" defaultValue={d.tpot} suffix="мс" />

          <Button type="submit" size="lg" className="col-span-2 text-base font-bold">
            <Icon icon="solar:play-linear" />
            Проверить
          </Button>
        </form>
      </Panel>

      <div className="flex flex-col gap-5 min-w-0">
        <div className="p-4 rounded-xl font-bold text-xl bg-yellow-100 text-yellow-900 flex gap-3 items-start">
          <Icon icon="solar:danger-triangle-linear" className="shrink-0 mt-0.5" />
          {verdict}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {metrics.map((m) => (
            <Metric key={m.label} {...m} />
          ))}
        </div>
        <Panel title="Чего не хватает">
          <div className="border border-border rounded-xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead className={head}>Вариант</TableHead>
                  <TableHead className={`${head} text-right`}>Копий</TableHead>
                  <TableHead className={`${head} text-right`}>RPS</TableHead>
                  <TableHead className={`${head} text-right`}>Сессий</TableHead>
                  <TableHead className={head}>Затраты</TableHead>
                  <TableHead className={head}>Итог</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {remedies.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="px-3 font-semibold">{r.name}</TableCell>
                    <TableCell className="px-3 text-right tabular">{r.copies}</TableCell>
                    <TableCell className="px-3 text-right tabular">{num(r.rps, 1)}</TableCell>
                    <TableCell className="px-3 text-right tabular">{r.sessions}</TableCell>
                    <TableCell className="px-3 whitespace-normal min-w-[260px]">{r.cost}</TableCell>
                    <TableCell className="px-3">
                      {r.holds ? (
                        <Badge className="border-0 bg-success text-success-foreground">
                          держит нагрузку
                        </Badge>
                      ) : (
                        <Badge className="border-0 bg-destructive/15 text-destructive-text">
                          нагрузку не держит
                        </Badge>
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
