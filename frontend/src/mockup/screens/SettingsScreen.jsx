// Экран 6 «Настройки» — коэффициенты расчёта, состав затрат и версии настроек
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Panel } from '../components/Panel';
import { Switch } from '../components/Switch';
import { coefficients, costs, nextVersion, versions } from '../data/settings';

const head = 'text-brand font-bold py-3 px-4';

export default function SettingsScreen() {
  const [enabled, setEnabled] = useState(() => Object.fromEntries(costs.map((c) => [c.id, c.on])));

  return (
    <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
      <Panel title="Коэффициенты расчёта">
        <div className="border border-border rounded-xl overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead className={head}>Параметр</TableHead>
                <TableHead className={head}>Значение</TableHead>
                <TableHead className={head}>Источник</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {coefficients.map((c) => (
                <TableRow key={c.name}>
                  <TableCell className="px-4 font-medium whitespace-normal">{c.name}</TableCell>
                  <TableCell className="px-4 tabular font-bold">{c.value}</TableCell>
                  <TableCell className="px-4 text-muted-foreground whitespace-normal min-w-[220px]">
                    {c.source}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-1 gap-5 items-start">
        <Panel title="Состав затрат TCO">
          <ul className="flex flex-col gap-3">
            {costs.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3">
                <span className="font-medium">{c.name}</span>
                <Switch
                  label={c.name}
                  checked={enabled[c.id]}
                  onChange={(v) => setEnabled((s) => ({ ...s, [c.id]: v }))}
                />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Версии настроек">
          <ul className="flex flex-col gap-2 mb-4">
            {versions.map((v) => (
              <li
                key={v.id}
                className={`flex items-center justify-between rounded-lg px-3 py-2 ${v.current ? 'bg-card' : ''}`}
              >
                <span className="font-semibold">
                  № {v.id}{' '}
                  <span className="font-normal text-muted-foreground tabular">· {v.date}</span>
                </span>
                {v.current && (
                  <Badge className="border-0 bg-success text-success-foreground">текущая</Badge>
                )}
              </li>
            ))}
          </ul>
          <Field className="mb-3">
            <FieldLabel htmlFor="version-comment">Комментарий к версии</FieldLabel>
            <Input id="version-comment" placeholder="Что изменили и почему" />
          </Field>
          <Button className="w-full">
            <Icon icon="solar:diskette-linear" />
            Сохранить как версию № {nextVersion}
          </Button>
        </Panel>
      </div>
    </div>
  );
}
