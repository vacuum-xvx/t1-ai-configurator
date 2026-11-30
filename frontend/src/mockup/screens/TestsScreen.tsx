// Экран 4 «Тесты» — каталог тестов, заявки на тест и карточка теста (#/tests/27)
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Panel } from '../components/Panel';
import { Bell } from '../components/Bell';
import { allowNotify, notify } from '../notify';
import { RequestBadge, SourceBadge } from '../components/Badges';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Hint } from '../components/Hint';
import { terms } from '../data/terms';
import { go } from '../useHashRoute';
import { num } from '../format';
import { catalog, filters, requests, testCard, type MockRequest } from '../data/tests';

const head = 'text-brand font-bold py-3 px-3';
const tab =
  'px-6 py-1 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm';

function FilterSelect({ label, options }: { label: string; options: string[] }) {
  return (
    <Select defaultValue={options[0]}>
      <SelectTrigger aria-label={label} className="h-10 w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Filters() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <div className="relative col-span-2 md:col-span-3 xl:col-span-1">
        <Icon
          icon="solar:magnifer-linear"
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <Input placeholder="Поиск" className="pl-9" aria-label="Поиск" />
      </div>
      <FilterSelect label="Модель" options={filters.models} />
      <FilterSelect label="GPU" options={filters.gpus} />
      <FilterSelect label="Источник" options={filters.sources} />
      <FilterSelect label="Рантайм" options={filters.runtimes} />
      <FilterSelect label="Период" options={filters.periods} />
    </div>
  );
}

function CatalogTable() {
  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="border-b border-navy hover:bg-transparent">
            <TableHead className={head}>Модель</TableHead>
            <TableHead className={head}>Сборка</TableHead>
            <TableHead className={head}>Точность</TableHead>
            <TableHead className={`${head} text-right`}>Запрос → ответ</TableHead>
            <TableHead className={`${head} text-right`}>
              Одновременно <Hint>{terms.testS}</Hint>
            </TableHead>
            <TableHead className={`${head} text-right`}>
              TTFT p99 <Hint>{terms.ttft}</Hint>
            </TableHead>
            <TableHead className={`${head} text-right`}>
              TPOT p99 <Hint>{terms.tpot}</Hint>
            </TableHead>
            <TableHead className={`${head} text-right`}>RPS</TableHead>
            <TableHead className={head}>Источник</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {catalog.map((t) => (
            <TableRow
              key={t.id}
              onClick={t.link ? () => go(t.link) : undefined}
              className={t.link ? 'cursor-pointer' : ''}
              title={t.link ? `Открыть тест № ${t.id}` : undefined}
            >
              <TableCell className="px-3 font-semibold">
                {t.link ? (
                  <span className="text-link underline-offset-4 hover:underline">{t.model}</span>
                ) : (
                  t.model
                )}
              </TableCell>
              <TableCell className="px-3">{t.gpu}</TableCell>
              <TableCell className="px-3">{t.precision}</TableCell>
              <TableCell className="px-3 text-right tabular">{t.tokens}</TableCell>
              <TableCell className="px-3 text-right tabular">{t.s}</TableCell>
              <TableCell className="px-3 text-right tabular">{t.ttft} мс</TableCell>
              <TableCell className="px-3 text-right tabular">{t.tpot} мс</TableCell>
              <TableCell className="px-3 text-right tabular">{num(t.rps, 1)}</TableCell>
              <TableCell className="px-3">
                <SourceBadge source={t.source} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// Шаг очереди раз в 10 с (Ф2.7): «выполняется» → «готово», первая «ждёт агента» → «выполняется»
function advance(list: MockRequest[]): MockRequest[] {
  const next = list.map<MockRequest>((r) =>
    r.status === 'running' ? { ...r, status: 'done', action: 'open', link: 'tests/27' } : r
  );
  const queued = next.findIndex((r) => r.status === 'queued');
  if (queued >= 0) next[queued] = { ...next[queued], status: 'running', action: undefined };
  return next;
}

function RequestsTable() {
  const [list, setList] = useState(requests);
  // Уведомление — вне setState: StrictMode вызывает функцию обновления дважды
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
  }, [list]);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = advance(listRef.current);
      next.forEach((r, i) => {
        if (r.status === 'done' && listRef.current[i].status !== 'done' && r.watch) {
          notify(`Тест по заявке № ${r.id} готов`, r.target);
        }
      });
      setList(next);
    }, 10000);
    return () => clearInterval(timer);
  }, []);
  const patch = (id: number, change: Partial<MockRequest>) =>
    setList((l) => l.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const cancel = (id: number) => patch(id, { status: 'cancelled', action: undefined });
  const watch = async (r: MockRequest) => {
    await allowNotify();
    patch(r.id, { watch: !r.watch });
  };

  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="border-b border-navy hover:bg-transparent">
            <TableHead className={head}>№</TableHead>
            <TableHead className={head}>Модель и GPU</TableHead>
            <TableHead className={head}>Нагрузка</TableHead>
            <TableHead className={head}>
              Статус <Hint>{terms.agent}</Hint>
            </TableHead>
            <TableHead className={head}>Создана</TableHead>
            <TableHead className={head}>Автор</TableHead>
            <TableHead className={head}>Действие</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="px-3 tabular">{r.id}</TableCell>
              <TableCell className="px-3 font-semibold">{r.target}</TableCell>
              <TableCell className="px-3 tabular">{r.load}</TableCell>
              <TableCell className="px-3">
                <RequestBadge status={r.status} note={r.note} />
              </TableCell>
              <TableCell className="px-3 tabular">{r.created}</TableCell>
              <TableCell className="px-3">{r.author}</TableCell>
              <TableCell className="px-3">
                {['queued', 'running'].includes(r.status) && (
                  <Bell on={!!r.watch} onClick={() => watch(r)} />
                )}
                {r.action === 'cancel' && r.status === 'queued' && (
                  <Button variant="outline" size="sm" onClick={() => cancel(r.id)}>
                    Отменить
                  </Button>
                )}
                {r.action === 'open' && (
                  <a
                    href={`#/${r.link}`}
                    className="text-link font-medium underline-offset-4 hover:underline"
                  >
                    Открыть тест
                  </a>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function TestCard() {
  const t = testCard;
  return (
    <div className="flex flex-col gap-5">
      <a
        href="#/tests"
        className="inline-flex items-center gap-1 text-link font-medium w-fit hover:underline underline-offset-4"
      >
        <Icon icon="solar:alt-arrow-left-linear" />К тестам
      </a>
      <Panel>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <h1 className="text-2xl">Тест № {t.id}</h1>
          <SourceBadge source="sim" />
        </div>
        <div className="text-muted-foreground mb-2">{t.title}</div>
        <div className="text-sm mb-4 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            Задержки симулятора: <b className="text-foreground">{t.simConfig}</b>{' '}
            <Hint>{terms.sim}</Hint>
          </span>
          <span>
            Источник:{' '}
            <a href="#/tests" className="text-link hover:underline">
              {t.source}
            </a>
          </span>
        </div>
        <dl className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {t.params.map(([k, v]) => (
            <div key={k} className="bg-card rounded-lg p-3 min-w-0">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-bold tabular truncate">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="Перцентили">
        <div className="border border-border rounded-xl overflow-hidden max-w-2xl">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead className={head}>Метрика</TableHead>
                <TableHead className={`${head} text-right`}>p50</TableHead>
                <TableHead className={`${head} text-right`}>p90</TableHead>
                <TableHead className={`${head} text-right`}>p99</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {t.percentiles.map((p) => (
                <TableRow key={p.metric}>
                  <TableCell className="px-3 font-semibold">{p.metric}</TableCell>
                  <TableCell className="px-3 text-right tabular">
                    {p.p50} {p.unit}
                  </TableCell>
                  <TableCell className="px-3 text-right tabular">
                    {p.p90} {p.unit}
                  </TableCell>
                  <TableCell className="px-3 text-right tabular font-bold">
                    {p.p99} {p.unit}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
      <Panel title="Команда запуска">
        <pre className="bg-foreground text-background rounded-lg p-4 text-[13px] font-mono whitespace-pre-wrap break-all">
          {t.command}
        </pre>
      </Panel>
    </div>
  );
}

export default function TestsScreen({ param }: { param?: string }) {
  if (param === String(testCard.id)) return <TestCard />;

  return (
    <Tabs defaultValue="catalog" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="h-10!">
          <TabsTrigger value="catalog" className={tab}>
            Каталог тестов
          </TabsTrigger>
          <TabsTrigger value="requests" className={tab}>
            Заявки на тест
          </TabsTrigger>
        </TabsList>
        <div className="flex gap-2">
          <Button variant="outline" size="lg">
            <Icon icon="solar:upload-linear" />
            Импорт CSV
          </Button>
          <Button size="lg">
            <Icon icon="solar:add-circle-linear" />
            Добавить тест
          </Button>
        </div>
      </div>
      <TabsContent value="catalog" className="flex flex-col gap-4">
        <Filters />
        <CatalogTable />
      </TabsContent>
      <TabsContent value="requests" className="flex flex-col gap-2">
        <RequestsTable />
      </TabsContent>
    </Tabs>
  );
}
