// Экран 6 «Настройки» (Ф2.3) — коэффициенты по группам, статьи затрат, версии.
// Изменённое подсвечено; «Сохранить» создаёт новую версию; старая версия открывается только для чтения.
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
import {
  costs as initialCosts,
  groups,
  versionDiffs,
  type MockCost,
  type SettingValue,
  versions as initialVersions,
} from '../data/settings';

const head = 'text-brand font-bold py-3 px-4';
const items = groups.flatMap((g) => g.items);
const current = Object.fromEntries(items.map((c) => [c.id, c.value]));

// Снимок значений каждой версии: текущая + отличия старых
const initialSnapshots = Object.fromEntries(
  initialVersions.map((v) => [v.id, { ...current, ...versionDiffs[v.id] }])
);

// Значение для подписи «было …»: тумблер словами
const show = (v: SettingValue) => (typeof v === 'boolean' ? (v ? 'вкл.' : 'выкл.') : v);

// Поле значения: текст с запятой (type=number показал бы точку) и единица справа
function ValueInput({
  id,
  label,
  value,
  onChange,
  unit,
  placeholder,
  changed,
  readOnly,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  placeholder?: string;
  changed?: boolean;
  readOnly?: boolean;
}) {
  return (
    <div className="relative">
      <Input
        id={id}
        aria-label={label}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 tabular font-bold ${unit ? 'pr-24' : ''} ${changed ? 'border-yellow-500 bg-yellow-50' : ''} ${readOnly ? 'bg-muted/40' : ''}`}
      />
      {unit && (
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">
          {unit}
        </span>
      )}
    </div>
  );
}

export default function SettingsScreen() {
  const [versions, setVersions] = useState(initialVersions);
  const [snapshots, setSnapshots] = useState(initialSnapshots);
  const [values, setValues] = useState(current);
  const [costs, setCosts] = useState(initialCosts);
  const [viewing, setViewing] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  // Источник нового значения: вводится рядом с изменённым коэффициентом, после сохранения — с датой
  const [sources, setSources] = useState<Record<string, string>>({});
  const [savedSources, setSavedSources] = useState<Record<string, string>>({});

  const latest = versions[0].id;
  const saved = snapshots[latest];
  const shown = viewing ? snapshots[viewing] : values;
  // В просмотре старой версии подсвечиваем отличия от текущей, иначе — несохранённые правки
  const changed = (id: string) => shown[id] !== saved[id];
  const edited = items.filter((c) => values[c.id] !== saved[c.id]);
  const changedCount = edited.length;
  const missingSource = edited.some((c) => !sources[c.id]?.trim());

  const set = (id: string, v: SettingValue) => setValues((s) => ({ ...s, [id]: v }));
  const setCost = (id: string, patch: Partial<MockCost>) =>
    setCosts((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const save = () => {
    const id = latest + 1;
    const v = { id, date: '14.11.2026', author: 'Вы', comment: comment || 'Без комментария' };
    setVersions([v, ...versions]);
    setSnapshots((s) => ({ ...s, [id]: values }));
    setComment('');
    setSavedSources((s) => ({
      ...s,
      ...Object.fromEntries(edited.map((c) => [c.id, `${sources[c.id]} · 14.11.2026`])),
    }));
    setSources({});
  };

  return (
    <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_400px] gap-5 items-start">
      <div className="flex flex-col gap-5 min-w-0">
        {viewing && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-yellow-100 text-yellow-950">
            <span>
              <b>Версия № {viewing}</b> — только просмотр, отличия от № {latest} подсвечены
            </span>
            <Button size="sm" variant="outline" onClick={() => setViewing(null)}>
              К текущей
            </Button>
          </div>
        )}

        <Panel title="Коэффициенты расчёта">
          <div className="border border-border rounded-xl overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead className={head}>Параметр</TableHead>
                  <TableHead className={`${head} w-[220px]`}>Значение</TableHead>
                  <TableHead className={head}>Источник</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.map((g) => [
                  <TableRow key={g.title} className="hover:bg-transparent bg-muted/40">
                    <TableCell
                      colSpan={3}
                      className="px-4 py-1.5 text-xs font-bold uppercase text-muted-foreground"
                    >
                      {g.title}
                    </TableCell>
                  </TableRow>,
                  ...g.items.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="px-4 font-medium">{c.name}</TableCell>
                      <TableCell className="px-4 py-1.5">
                        {typeof c.value === 'boolean' ? (
                          <Switch
                            label={c.name}
                            checked={Boolean(shown[c.id])}
                            onChange={(v) => !viewing && set(c.id, v)}
                          />
                        ) : (
                          <ValueInput
                            id={`coef-${c.id}`}
                            label={c.name}
                            value={String(shown[c.id])}
                            onChange={(v) => set(c.id, v)}
                            unit={c.unit}
                            changed={changed(c.id)}
                            readOnly={!!viewing}
                          />
                        )}
                      </TableCell>
                      <TableCell className="px-4 text-muted-foreground">
                        {changed(c.id) && !viewing ? (
                          <div className="flex items-center gap-2">
                            <Input
                              aria-label={`Источник: ${c.name}`}
                              placeholder="Источник: ссылка или документ"
                              value={sources[c.id] ?? ''}
                              onChange={(e) =>
                                setSources((x) => ({ ...x, [c.id]: e.target.value }))
                              }
                              className={`h-9 ${sources[c.id]?.trim() ? '' : 'border-yellow-500'}`}
                            />
                            <span className="text-xs text-yellow-800 whitespace-nowrap">
                              было {show(saved[c.id])}
                            </span>
                          </div>
                        ) : changed(c.id) ? (
                          <span className="text-yellow-800">сейчас {show(saved[c.id])}</span>
                        ) : savedSources[c.id] ? (
                          savedSources[c.id]
                        ) : c.url ? (
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-link hover:underline"
                          >
                            {c.source}
                          </a>
                        ) : (
                          c.source
                        )}
                      </TableCell>
                    </TableRow>
                  )),
                ])}
              </TableBody>
            </Table>
          </div>
        </Panel>

        <Panel
          title="Статьи затрат TCO"
          actions={
            !viewing && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setCosts((list) => [
                    ...list,
                    {
                      id: `new${list.length}`,
                      name: '',
                      how: 'руб. в год',
                      value: '',
                      on: true,
                      isNew: true,
                    },
                  ])
                }
              >
                <Icon icon="solar:add-circle-linear" />
                Добавить статью
              </Button>
            )
          }
        >
          <div className="border border-border rounded-xl overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  <TableHead className={head}>Статья</TableHead>
                  <TableHead className={head}>Как считается</TableHead>
                  <TableHead className={`${head} w-[200px]`}>Значение</TableHead>
                  <TableHead className={`${head} w-16`}>Вкл.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {costs.map((c) => (
                  <TableRow key={c.id} className={c.on ? '' : 'text-muted-foreground'}>
                    <TableCell className="px-4 font-medium">
                      {c.isNew ? (
                        <Input
                          aria-label="Название статьи"
                          placeholder="Название"
                          value={c.name}
                          onChange={(e) => setCost(c.id, { name: e.target.value })}
                          className="h-9"
                        />
                      ) : (
                        c.name
                      )}
                    </TableCell>
                    <TableCell className="px-4">{c.how}</TableCell>
                    <TableCell className="px-4 py-1.5">
                      {!c.on ? (
                        '—'
                      ) : c.value === null ? (
                        <span className="text-muted-foreground">из коэффициентов</span>
                      ) : (
                        <ValueInput
                          id={`cost-${c.id}`}
                          label={c.name || 'Значение'}
                          value={c.value}
                          onChange={(v) => setCost(c.id, { value: v })}
                          unit="руб."
                          placeholder="0"
                          readOnly={!!viewing}
                        />
                      )}
                    </TableCell>
                    <TableCell className="px-4">
                      <Switch
                        label={c.name || 'Новая статья'}
                        checked={c.on}
                        onChange={(v) => !viewing && setCost(c.id, { on: v })}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Panel>
      </div>

      <Panel title="Версии" className="2xl:sticky 2xl:top-5">
        <ul className="flex flex-col gap-1 mb-4">
          {versions.map((v) => {
            const active = (viewing ?? latest) === v.id;
            return (
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => setViewing(v.id === latest ? null : v.id)}
                  className={`w-full flex items-start justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted ${active ? 'bg-card' : ''}`}
                >
                  <span className="min-w-0">
                    <span className="font-semibold">№ {v.id}</span>
                    <span className="text-muted-foreground tabular">
                      {' '}
                      · {v.date} · {v.author}
                    </span>
                    <span className="block text-xs text-muted-foreground truncate">
                      {v.comment}
                    </span>
                  </span>
                  {v.id === latest && (
                    <Badge className="border-0 bg-success text-success-foreground">текущая</Badge>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {!viewing && (
          <>
            {missingSource && (
              <p className="text-sm text-yellow-800 mb-3">Укажите источник у изменённых значений</p>
            )}
            <Field className="mb-3">
              <FieldLabel htmlFor="version-comment">Комментарий к изменению</FieldLabel>
              <Input
                id="version-comment"
                placeholder="Что и почему"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={changedCount === 0 || missingSource}
                onClick={save}
              >
                <Icon icon="solar:diskette-linear" />
                Сохранить как № {latest + 1}
              </Button>
              <Button
                variant="outline"
                disabled={changedCount === 0}
                onClick={() => {
                  setValues(saved);
                  setSources({});
                }}
              >
                Отменить
              </Button>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
