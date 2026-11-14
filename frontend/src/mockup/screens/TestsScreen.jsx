// Экран 4 «Тесты» — каталог тестов, заявки на тест и карточка теста (#/tests/27)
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
import { RequestBadge, SourceBadge } from '../components/Badges';
import { Choice } from '../components/Fields';
import { go } from '../useHashRoute';
import { num } from '../format';
import { catalog, filters, requests, testCard } from '../data/tests';

const head = 'text-brand font-bold py-3 px-3';
const tab =
  'px-6 py-1 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm';

function Filters() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
      <div className="relative col-span-2 md:col-span-3 xl:col-span-1">
        <Icon
          icon="solar:magnifer-linear"
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <Input placeholder="Поиск..." className="pl-9" aria-label="Поиск" />
      </div>
      <Choice
        id="f-model"
        label="Модель"
        options={filters.models}
        defaultValue={filters.models[0]}
      />
      <Choice id="f-gpu" label="GPU" options={filters.gpus} defaultValue={filters.gpus[0]} />
      <Choice
        id="f-source"
        label="Источник"
        options={filters.sources}
        defaultValue={filters.sources[0]}
      />
      <Choice
        id="f-runtime"
        label="Рантайм"
        options={filters.runtimes}
        defaultValue={filters.runtimes[0]}
      />
      <Choice
        id="f-period"
        label="Период"
        options={filters.periods}
        defaultValue={filters.periods[0]}
      />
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
            <TableHead className={head}>GPU × карт</TableHead>
            <TableHead className={`${head} text-right`}>TP</TableHead>
            <TableHead className={head}>Рантайм</TableHead>
            <TableHead className={head}>Точность</TableHead>
            <TableHead className={`${head} text-right`}>T_in / T_out</TableHead>
            <TableHead className={`${head} text-right`}>S</TableHead>
            <TableHead className={`${head} text-right`}>TTFT p99</TableHead>
            <TableHead className={`${head} text-right`}>TPOT p99</TableHead>
            <TableHead className={`${head} text-right`}>Throughput, ток/с</TableHead>
            <TableHead className={`${head} text-right`}>RPS</TableHead>
            <TableHead className={head}>Источник</TableHead>
            <TableHead className={head}>Дата</TableHead>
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
              <TableCell className="px-3 text-right tabular">{t.tp}</TableCell>
              <TableCell className="px-3">{t.runtime}</TableCell>
              <TableCell className="px-3">{t.precision}</TableCell>
              <TableCell className="px-3 text-right tabular">{t.tokens}</TableCell>
              <TableCell className="px-3 text-right tabular">{t.s}</TableCell>
              <TableCell className="px-3 text-right tabular">{t.ttft} мс</TableCell>
              <TableCell className="px-3 text-right tabular">{t.tpot} мс</TableCell>
              <TableCell className="px-3 text-right tabular">{num(t.throughput)}</TableCell>
              <TableCell className="px-3 text-right tabular">{num(t.rps, 1)}</TableCell>
              <TableCell className="px-3">
                <SourceBadge source={t.source} />
              </TableCell>
              <TableCell className="px-3 tabular">{t.date}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RequestsTable() {
  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="border-b border-navy hover:bg-transparent">
            <TableHead className={head}>№</TableHead>
            <TableHead className={head}>Модель и GPU</TableHead>
            <TableHead className={head}>Нагрузка</TableHead>
            <TableHead className={head}>Статус</TableHead>
            <TableHead className={head}>Создана</TableHead>
            <TableHead className={head}>Действие</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="px-3 tabular">{r.id}</TableCell>
              <TableCell className="px-3 font-semibold">{r.target}</TableCell>
              <TableCell className="px-3 tabular">{r.load}</TableCell>
              <TableCell className="px-3">
                <RequestBadge status={r.status} note={r.note} />
              </TableCell>
              <TableCell className="px-3 tabular">{r.created}</TableCell>
              <TableCell className="px-3">
                {r.action === 'cancel' && (
                  <Button variant="outline" size="sm">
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
        <div className="text-muted-foreground mb-4">{t.title}</div>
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

export default function TestsScreen({ param }) {
  if (param === String(testCard.id)) return <TestCard />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Тесты скорости</h1>
        <div className="flex gap-2">
          <Button variant="outline">
            <Icon icon="solar:upload-linear" />
            Импорт CSV
          </Button>
          <Button>
            <Icon icon="solar:add-circle-linear" />
            Добавить тест
          </Button>
        </div>
      </div>
      <Tabs defaultValue="catalog" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="catalog" className={tab}>
            Каталог тестов
          </TabsTrigger>
          <TabsTrigger value="requests" className={tab}>
            Заявки на тест
          </TabsTrigger>
        </TabsList>
        <TabsContent value="catalog" className="flex flex-col gap-4">
          <Panel>
            <Filters />
          </Panel>
          <CatalogTable />
        </TabsContent>
        <TabsContent value="requests">
          <RequestsTable />
        </TabsContent>
      </Tabs>
    </div>
  );
}
