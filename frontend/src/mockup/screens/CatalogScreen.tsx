// Экран «Каталог» — справочники моделей, GPU, платформ и сборок: поиск, добавление, импорт CSV.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { tabs, type MockCatalogRow, type MockCatalogTab } from '../data/catalog';
import { daysOld } from '../format';

const ALL = 'Все';

// Фильтр по колонке: варианты — уникальные значения (у «Точностей» — каждая отдельно)
function ColumnFilter({
  title,
  rows,
  field,
  value,
  onChange,
}: {
  title: string;
  rows: MockCatalogRow[];
  field: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const values = [
    ...new Set(rows.flatMap((r) => String(r[field] ?? 'нет данных').split(', '))),
  ].sort();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={title} className="h-9 w-auto min-w-36">
        <span className="text-muted-foreground">{title}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {[ALL, ...values].map((v) => (
          <SelectItem key={v} value={v}>
            {v}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const head = 'text-brand font-bold py-3 px-3';
const tab =
  'px-5 py-1 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm';

function CatalogTable({
  columns,
  rows,
  query,
  filters = [],
  onEdit,
  snoozed,
  onSnooze,
}: {
  columns: MockCatalogTab['columns'];
  rows: MockCatalogRow[];
  query: string;
  filters?: string[];
  onEdit: (row: MockCatalogRow) => void;
  snoozed: string[];
  onSnooze: (name: string) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const title = (field: string) =>
    (columns.find(([key]) => key === field)?.[1] ?? field).split(',')[0];
  const shown = rows.filter(
    (r) =>
      r.name.toLowerCase().includes(query.toLowerCase()) &&
      filters.every(
        (f) =>
          !picked[f] ||
          picked[f] === ALL ||
          String(r[f] ?? 'нет данных')
            .split(', ')
            .includes(picked[f])
      )
  );
  return (
    <div className="flex flex-col gap-3">
      {filters.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <ColumnFilter
              key={f}
              title={title(f)}
              rows={rows}
              field={f}
              value={picked[f] ?? ALL}
              onChange={(v) => setPicked((p) => ({ ...p, [f]: v }))}
            />
          ))}
        </div>
      )}
      <div className="border border-border rounded-xl overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-b border-navy hover:bg-transparent">
              {columns.map(([key, title, kind]) => (
                <TableHead key={key} className={`${head} ${kind === 'num' ? 'text-right' : ''}`}>
                  {title}
                </TableHead>
              ))}
              <TableHead className="px-3" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.name}>
                {columns.map(([key, , kind]) => (
                  <TableCell
                    key={key}
                    className={`px-3 ${kind === 'num' ? 'text-right tabular' : ''} ${key === 'name' ? 'font-semibold' : ''} ${key === 'source' ? 'text-muted-foreground' : ''}`}
                  >
                    {r[key] ?? <span className="text-muted-foreground">нет данных</span>}
                    {key === 'source' &&
                      (daysOld(r.source) ?? 0) > 90 &&
                      !snoozed.includes(r.name) && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded px-1.5 py-px text-[11px] font-medium bg-yellow-200 text-yellow-900">
                          старше 90 дней:
                          <button type="button" className="underline" onClick={() => onEdit(r)}>
                            обновить
                          </button>
                          ·
                          <button
                            type="button"
                            className="underline"
                            onClick={() => onSnooze(r.name)}
                          >
                            актуальна, +30 дн.
                          </button>
                        </span>
                      )}
                    {key === 'source' && snoozed.includes(r.name) && (
                      <span className="ml-2 text-[11px] text-muted-foreground">
                        проверка до 14.12.2026
                      </span>
                    )}
                  </TableCell>
                ))}
                <TableCell className="px-3 text-right">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Изменить ${r.name}`}
                    onClick={() => onEdit(r)}
                  >
                    <Icon icon="solar:pen-linear" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// Форма записи: поля — колонки вкладки; у правки есть «Удалить» с подтверждением
function RecordDialog({
  tab,
  row,
  onClose,
  onSave,
  onDelete,
}: {
  tab: MockCatalogTab;
  row: MockCatalogRow | null;
  onClose: () => void;
  onSave: (row: MockCatalogRow) => void;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{row ? row.name : `Новая запись · ${tab.title}`}</DialogTitle>
        </DialogHeader>
        <form
          id="record"
          className="grid grid-cols-2 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            const data = Object.fromEntries(
              [...values].map(([key, value]) => [key, String(value)])
            );
            onSave({ ...data, name: String(values.get('name') ?? '') });
          }}
        >
          {tab.columns.map(([key, title]) => (
            <Field key={key} className={key === 'name' ? 'col-span-2' : ''}>
              <FieldLabel htmlFor={`f-${key}`}>{title}</FieldLabel>
              <Input
                id={`f-${key}`}
                name={key}
                defaultValue={row?.[key] ?? ''}
                placeholder="нет данных"
                required={key === 'name'}
              />
            </Field>
          ))}
        </form>
        <DialogFooter className="sm:justify-between">
          {row ? (
            confirm ? (
              <span className="flex items-center gap-2">
                Удалить?
                <Button variant="destructive" size="sm" onClick={onDelete}>
                  Да
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirm(false)}>
                  Нет
                </Button>
              </span>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(true)}>
                <Icon icon="solar:trash-bin-trash-linear" />
                Удалить
              </Button>
            )
          ) : (
            <span />
          )}
          <Button type="submit" form="record">
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function CatalogScreen() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('models');
  const [rows, setRows] = useState(() => Object.fromEntries(tabs.map((t) => [t.id, t.rows])));
  const [editing, setEditing] = useState<{ row: MockCatalogRow | null } | null>(null); // { row } или { row: null } для новой записи
  const [imported, setImported] = useState(false);
  // Цены, которые подтвердили «актуальна» — следующая проверка через 30 дней
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];

  const close = () => setEditing(null);
  const save = (data: MockCatalogRow) => {
    if (!editing) return;
    setRows((all) => ({
      ...all,
      [active]: editing.row
        ? all[active].map((r) => (r === editing.row ? { ...r, ...data } : r))
        : [...all[active], data],
    }));
    close();
  };
  const remove = () => {
    if (!editing) return;
    setRows((all) => ({ ...all, [active]: all[active].filter((r) => r !== editing.row) }));
    close();
  };

  return (
    <Tabs value={active} onValueChange={setActive} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="h-10!">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className={tab}>
              {t.title}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="flex flex-wrap gap-2">
          <div className="relative w-56">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              placeholder="Поиск"
              aria-label="Поиск"
              className="pl-9 h-10"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Button variant="outline" size="lg" onClick={() => setImported(true)}>
            <Icon icon="solar:upload-linear" />
            Импорт CSV
          </Button>
          <Button size="lg" onClick={() => setEditing({ row: null })}>
            <Icon icon="solar:add-circle-linear" />
            Добавить
          </Button>
        </div>
      </div>
      {imported && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-yellow-100 text-yellow-950 text-sm">
          <span>
            <b>gpus.csv:</b> загружено 11 строк, 1 с ошибкой — строка 7: не указана память
          </span>
          <Button variant="ghost" size="sm" onClick={() => setImported(false)}>
            Закрыть
          </Button>
        </div>
      )}
      {tabs.map((t) => (
        <TabsContent key={t.id} value={t.id}>
          <CatalogTable
            columns={t.columns}
            rows={rows[t.id]}
            query={query}
            filters={t.filters}
            snoozed={snoozed}
            onSnooze={(name) => setSnoozed((x) => [...x, name])}
            onEdit={(row) => setEditing({ row })}
          />
        </TabsContent>
      ))}
      {editing && (
        <RecordDialog
          tab={current}
          row={editing.row}
          onClose={close}
          onSave={save}
          onDelete={remove}
        />
      )}
    </Tabs>
  );
}
