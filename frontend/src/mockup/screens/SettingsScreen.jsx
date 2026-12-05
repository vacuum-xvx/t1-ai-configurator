// Экран «Настройки и TCO»:
// - Коэффициенты расчёта и статьи TCO (согласно матрице прав)
// - Вкладка «Формулы» — строго справочный показ того, как считает система (без редактирования и кнопок),
//   с математическими формулами в академическом LaTeX-виде и пояснениями переменных в ?-тултипах по наведению
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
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
import { Hint } from '../components/Hint';
import { Panel } from '../components/Panel';
import { Switch } from '../components/Switch';
import { useMockup } from '../store/MockupContext';
import { groups, versionDiffs, versions as initialVersions } from '../data/settings';

const head = 'text-xs font-semibold text-muted-foreground py-3 px-4';
const items = groups.flatMap((g) => g.items);
const currentDefaults = Object.fromEntries(items.map((c) => [c.id, c.value]));
const initialSnapshots = Object.fromEntries(
  initialVersions.map((v) => [v.id, { ...currentDefaults, ...versionDiffs[v.id] }])
);
const show = (v) => (typeof v === 'boolean' ? (v ? 'вкл.' : 'выкл.') : v);

// Справочные формулы из docs/methodology-v1.md в строгом LaTeX-виде (только показ, без редактирования)
const LATEX_FORMULAS = [
  {
    id: 'mw',
    title: 'Память под веса модели',
    unit: 'ГБ',
    hint: 'N — общее число параметров модели; b_w — байт на вес (BF16 = 2, FP8/INT8 = 1, INT4 = 0,5); 1,2 — коэффициент запаса на активации и буферы рантайма.',
    render: () => (
      <span className="latex-formula">
        <i>M</i>
        <sub>w</sub>
        <span>=</span>
        <i>N</i>
        <span>·</span>
        <i>b</i>
        <sub>w</sub>
        <span>·</span>
        <i>r</i>
        <sub>w</sub>
      </span>
    ),
  },
  {
    id: 'mkv1',
    title: 'KV-кэш на один токен',
    unit: 'байт / ток.',
    hint: 'L — число слоёв; H_kv — число KV-голов внимания (при TP > H_kv головы дублируются на каждую карту); d — размер головы; b_kv — байт на элемент KV-кэша.',
    render: () => (
      <span className="latex-formula">
        <i>m</i>
        <sub>kv</sub>
        <span>= 2 ·</span>
        <i>L</i>
        <span>· max(</span>
        <i>H</i>
        <sub>kv</sub>
        <span>, TP) ·</span>
        <i>d</i>
        <span>·</span>
        <i>b</i>
        <sub>kv</sub>
      </span>
    ),
  },
  {
    id: 'mkv_total',
    title: 'Полный KV-кэш экземпляра',
    unit: 'ГБ',
    hint: 'S — число одновременных сессий на экземпляр; T_in и T_out — длина входного запроса и генерируемого ответа в токенах.',
    render: () => (
      <span className="latex-formula">
        <i>M</i>
        <sub>kv</sub>
        <span>=</span>
        <i>m</i>
        <sub>kv</sub>
        <span>·</span>
        <i>S</i>
        <span>· (</span>
        <i>T</i>
        <sub>in</sub>
        <span>+</span>
        <i>T</i>
        <sub>out</sub>
        <span>)</span>
      </span>
    ),
  },
  {
    id: 'vram_check',
    title: 'Условие размещения в видеопамяти',
    unit: 'проверка',
    hint: 'u_gpu — доля памяти карты, выделяемая vLLM (по умолчанию 0,92); TP — число карт на 1 копию модели; V — объём видеопамяти одной карты.',
    render: () => (
      <span className="latex-formula">
        <i>M</i>
        <sub>w</sub>
        <span>+</span>
        <i>M</i>
        <sub>kv</sub>
        <span>≤</span>
        <i>u</i>
        <sub>gpu</sub>
        <span>· TP ·</span>
        <i>V</i>
      </span>
    ),
  },
  {
    id: 'tpot',
    title: 'Время генерации следующего токена (TPOT)',
    unit: 'мс',
    hint: 'N_act — активные параметры на токен (для MoE-моделей меньше полного N); B — пропускная способность памяти карты (ТБ/с); k_tpot — поправочный коэффициент.',
    render: () => (
      <span className="latex-formula">
        <span>TPOT =</span>
        <i>k</i>
        <sub>tpot</sub>
        <span>·</span>
        <span className="latex-frac">
          <span>
            <i>N</i>
            <sub>act</sub> · <i>b</i>
            <sub>w</sub> + <i>M</i>
            <sub>kv</sub>
          </span>
          <span>
            TP · <i>B</i>
          </span>
        </span>
      </span>
    ),
  },
  {
    id: 'ttft',
    title: 'Время до первого токена (TTFT)',
    unit: 'мс',
    hint: 'Определяется вычислительной мощностью F (TFLOPS ускорителя в выбранной точности весов без разреженности) на фазе prefill.',
    render: () => (
      <span className="latex-formula">
        <span>TTFT =</span>
        <i>k</i>
        <sub>ttft</sub>
        <span>·</span>
        <span className="latex-frac">
          <span>
            2 · <i>N</i>
            <sub>act</sub> · <i>T</i>
            <sub>in</sub>
          </span>
          <span>
            TP · <i>F</i>
          </span>
        </span>
      </span>
    ),
  },
  {
    id: 'power',
    title: 'Энергопотребление серверного узла',
    unit: 'кВт',
    hint: 'n — число карт в сервере; P_gpu — паспортный TDP ускорителя; P_cpu — мощность процессора (270 Вт); P_0 — прочие компоненты платформы.',
    render: () => (
      <span className="latex-formula">
        <i>P</i>
        <sub>srv</sub>
        <span>=</span>
        <i>n</i>
        <span>·</span>
        <i>P</i>
        <sub>gpu</sub>
        <span>+ 2 ·</span>
        <i>P</i>
        <sub>cpu</sub>
        <span>+</span>
        <i>P</i>
        <sub>0</sub>
        <span>≤</span>
        <i>P</i>
        <sub>rack</sub>
      </span>
    ),
  },
  {
    id: 'tco',
    title: 'Совокупная стоимость владения (TCO)',
    unit: 'млн ₽',
    hint: 'CAPEX — стоимость закупки серверов и GPU; Y — горизонт владения (5 лет); PUE — коэффициент энергоэффективности ЦОД; c_e — тариф кВт·ч; g — сервисная поддержка со 2-го года.',
    render: () => (
      <span className="latex-formula">
        <span>TCO = CAPEX +</span>
        <i>Y</i>
        <span>· (</span>
        <i>P</i>
        <sub>cl</sub>
        <span>· PUE · 8760 ·</span>
        <i>c</i>
        <sub>e</sub>
        <span>) + (</span>
        <i>Y</i>
        <span>− 1) ·</span>
        <i>g</i>
        <span>· CAPEX</span>
      </span>
    ),
  },
];

// Полная расшифровка всех обозначений (букв и индексов) под формулами
const FORMULA_LEGEND_GROUPS = [
  {
    title: 'Модель и видеопамять',
    items: [
      {
        sym: (
          <>
            <i>N</i>
          </>
        ),
        desc: 'общее число параметров модели (млрд)',
      },
      {
        sym: (
          <>
            <i>N</i>
            <sub>act</sub>
          </>
        ),
        desc: 'активные параметры на 1 токен (для MoE меньше полного N)',
      },
      {
        sym: (
          <>
            <i>L</i>
          </>
        ),
        desc: 'число трансформерных слоёв модели',
      },
      {
        sym: (
          <>
            <i>H</i>
            <sub>kv</sub>
          </>
        ),
        desc: 'число KV-голов внимания (GQA / MHA)',
      },
      {
        sym: (
          <>
            <i>d</i>
          </>
        ),
        desc: 'размерность одной головы внимания',
      },
      {
        sym: (
          <>
            <i>b</i>
            <sub>w</sub>, <i>b</i>
            <sub>kv</sub>
          </>
        ),
        desc: 'байт на элемент весов и KV-кэша (BF16 = 2, FP8/INT8 = 1, INT4 = 0,5)',
      },
      {
        sym: (
          <>
            <i>r</i>
            <sub>w</sub>
          </>
        ),
        desc: 'запас памяти на активации и рантайм (1,2)',
      },
      {
        sym: (
          <>
            <i>M</i>
            <sub>w</sub>, <i>M</i>
            <sub>kv</sub>
          </>
        ),
        desc: 'объём памяти под веса и полный KV-кэш копии (ГБ)',
      },
      {
        sym: (
          <>
            <i>m</i>
            <sub>kv</sub>
          </>
        ),
        desc: 'объём KV-кэша на 1 токен контекста (байт)',
      },
    ],
  },
  {
    title: 'Ускорители, скорость и TCO',
    items: [
      { sym: <>TP</>, desc: 'число карт на 1 экземпляр модели (Tensor Parallelism)' },
      {
        sym: (
          <>
            <i>V</i>, <i>u</i>
            <sub>gpu</sub>
          </>
        ),
        desc: 'память одной карты (ГБ) и доля vLLM (gpu_memory_utilization = 0,92)',
      },
      {
        sym: (
          <>
            <i>S</i>
          </>
        ),
        desc: 'число одновременных сессий на экземпляр модели',
      },
      {
        sym: (
          <>
            <i>T</i>
            <sub>in</sub>, <i>T</i>
            <sub>out</sub>
          </>
        ),
        desc: 'длина входного запроса и генерируемого ответа (токенов)',
      },
      {
        sym: (
          <>
            <i>B</i>, <i>F</i>
          </>
        ),
        desc: 'пропускная способность памяти (ТБ/с) и пиковые TFLOPS карты',
      },
      {
        sym: (
          <>
            <i>k</i>
            <sub>ttft</sub>, <i>k</i>
            <sub>tpot</sub>
          </>
        ),
        desc: 'поправочные коэффициенты рантайма (калибруются по тестам)',
      },
      {
        sym: (
          <>
            <i>n</i>, <i>P</i>
            <sub>gpu</sub>, <i>P</i>
            <sub>cpu</sub>, <i>P</i>
            <sub>0</sub>
          </>
        ),
        desc: 'число карт в узле, TDP карты, CPU (270 Вт) и базовой платформы',
      },
      {
        sym: (
          <>
            <i>P</i>
            <sub>srv</sub>, <i>P</i>
            <sub>rack</sub>, <i>P</i>
            <sub>cl</sub>
          </>
        ),
        desc: 'мощность сервера, лимит стойки и суммарная мощность кластера (кВт)',
      },
      {
        sym: (
          <>
            <i>Y</i>, PUE, <i>c</i>
            <sub>e</sub>, <i>g</i>
          </>
        ),
        desc: 'горизонт расчёта (лет), PUE ЦОД, тариф кВт·ч и доля сервисной гарантии',
      },
    ],
  },
];

function ValueInput({ id, label, value, onChange, unit, placeholder, changed, readOnly }) {
  return (
    <div className="relative">
      <Input
        id={id}
        aria-label={label}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        readOnly={readOnly}
        onChange={(e) => !readOnly && onChange(e.target.value)}
        className={`h-9 rounded-lg tabular font-semibold focus-visible:ring-0 focus-visible:border-foreground ${
          unit ? 'pr-24' : ''
        } ${changed ? 'border-sky-400 bg-sky-50/50' : ''} ${
          readOnly ? 'bg-muted/35 cursor-default text-muted-foreground' : ''
        }`}
      />
      {unit && (
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
          {unit}
        </span>
      )}
    </div>
  );
}

export default function SettingsScreen() {
  const {
    currentUser,
    can,
    tcoCosts: costs,
    setTcoCosts: setCosts,
    pushNotification,
    logAction,
  } = useMockup();

  const canEditCoef = can('settings.editCoefficients');
  const canAddTco = can('settings.addTcoItem');

  const [versions, setVersions] = useState(initialVersions);
  const [snapshots, setSnapshots] = useState(initialSnapshots);
  const [values, setValues] = useState(currentDefaults);
  const [viewing, setViewing] = useState(null);
  const [comment, setComment] = useState('');
  const [sources, setSources] = useState({});
  const [savedSources, setSavedSources] = useState({});

  const latest = versions[0].id;
  const saved = snapshots[latest];
  const shown = viewing ? snapshots[viewing] : values;
  const changed = (id) => shown[id] !== saved[id];
  const edited = items.filter((c) => values[c.id] !== saved[c.id]);
  const changedCount = edited.length;
  const missingSource = edited.some((c) => !sources[c.id]?.trim());

  const coefReadOnly = Boolean(viewing || !canEditCoef);

  const setCoef = (id, v) => {
    if (coefReadOnly) return;
    setValues((s) => ({ ...s, [id]: v }));
  };

  const setCost = (id, patch) =>
    setCosts((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const saveVersion = () => {
    if (!canEditCoef) return;
    const id = latest + 1;
    const today = new Date().toLocaleDateString('ru-RU');
    const v = {
      id,
      date: today,
      author: currentUser?.name || 'Администратор',
      comment: comment || 'Актуализация коэффициентов',
    };
    setVersions([v, ...versions]);
    setSnapshots((s) => ({ ...s, [id]: values }));
    setComment('');
    setSavedSources((s) => ({
      ...s,
      ...Object.fromEntries(edited.map((c) => [c.id, `${sources[c.id]} · ${today}`])),
    }));
    setSources({});
    logAction(
      'Настройки',
      'Сохранил версию коэффициентов',
      `Коэффициенты и TCO · № ${id}`,
      v.comment
    );
    pushNotification({
      title: `Сохранена версия № ${id}`,
      body: v.comment,
      kind: 'success',
    });
  };

  return (
    <div className="mockup-fade-up flex flex-col gap-5">
      <Tabs defaultValue="coefficients" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="coefficients">Коэффициенты и TCO</TabsTrigger>
            <TabsTrigger value="formulas">Формулы</TabsTrigger>
          </TabsList>

          {!canEditCoef && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              Права User
              <Hint>
                Коэффициенты доступны на чтение. Добавление и настройка статей затрат TCO открыты.
              </Hint>
            </span>
          )}
        </div>

        <TabsContent value="coefficients" className="mt-0">
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
            <div className="flex flex-col gap-5 min-w-0">
              {viewing && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-sky-200 bg-sky-50/70 text-sky-900 text-sm">
                  <span>
                    Версия № {viewing} (чтение, отличия от № {latest} подсвечены)
                  </span>
                  <Button size="sm" variant="outline" onClick={() => setViewing(null)}>
                    К текущей № {latest}
                  </Button>
                </div>
              )}

              <Panel
                title={
                  <span className="inline-flex items-center gap-1.5">
                    Коэффициенты расчёта
                    {!canEditCoef && (
                      <Hint>Редактирование базовых коэффициентов доступно только роли Admin</Hint>
                    )}
                  </span>
                }
              >
                <div className="border border-border rounded-xl overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                        <TableHead className={head}>Параметр</TableHead>
                        <TableHead className={`${head} w-[220px]`}>Значение</TableHead>
                        <TableHead className={head}>Источник</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groups.map((g) => [
                        <TableRow key={g.title} className="hover:bg-transparent bg-slate-50/60">
                          <TableCell
                            colSpan={3}
                            className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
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
                                  checked={shown[c.id]}
                                  onChange={(v) => !coefReadOnly && setCoef(c.id, v)}
                                />
                              ) : (
                                <ValueInput
                                  id={`coef-${c.id}`}
                                  label={c.name}
                                  value={shown[c.id]}
                                  onChange={(v) => setCoef(c.id, v)}
                                  unit={c.unit}
                                  changed={changed(c.id)}
                                  readOnly={coefReadOnly}
                                />
                              )}
                            </TableCell>
                            <TableCell className="px-4 text-muted-foreground text-sm">
                              {changed(c.id) && !viewing && canEditCoef ? (
                                <div className="flex items-center gap-2">
                                  <Input
                                    aria-label={`Источник: ${c.name}`}
                                    placeholder="Документ или ссылка"
                                    value={sources[c.id] ?? ''}
                                    onChange={(e) =>
                                      setSources((x) => ({ ...x, [c.id]: e.target.value }))
                                    }
                                    className={`h-9 rounded-lg ${
                                      sources[c.id]?.trim() ? '' : 'border-rose-300'
                                    }`}
                                  />
                                  <span className="text-xs text-slate-500 whitespace-nowrap">
                                    было {show(saved[c.id])}
                                  </span>
                                </div>
                              ) : changed(c.id) ? (
                                <span className="text-sky-700">сейчас {show(saved[c.id])}</span>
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
                  !viewing &&
                  canAddTco && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-lg"
                      onClick={() => {
                        setCosts((list) => [
                          ...list,
                          {
                            id: `custom-cost-${Date.now()}`,
                            name: '',
                            how: 'руб. в год',
                            value: '150 000',
                            on: true,
                            isNew: true,
                          },
                        ]);
                        pushNotification({
                          title: 'Добавлена статья TCO',
                          body: 'Укажите название и годовую ставку',
                          kind: 'info',
                        });
                      }}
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
                      <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                        <TableHead className={head}>Статья</TableHead>
                        <TableHead className={head}>Расчёт</TableHead>
                        <TableHead className={`${head} w-[200px]`}>Ставка</TableHead>
                        <TableHead className={`${head} w-16`}>Учёт</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {costs.map((c) => (
                        <TableRow key={c.id} className={c.on ? '' : 'text-muted-foreground'}>
                          <TableCell className="px-4 font-medium">
                            {c.isNew ? (
                              <Input
                                aria-label="Название статьи"
                                placeholder="Например, Коммутаторы InfiniBand"
                                value={c.name}
                                onChange={(e) => setCost(c.id, { name: e.target.value })}
                                className="h-9 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                              />
                            ) : (
                              c.name
                            )}
                          </TableCell>
                          <TableCell className="px-4 text-sm text-muted-foreground">
                            {c.how}
                          </TableCell>
                          <TableCell className="px-4 py-1.5">
                            {!c.on ? (
                              '—'
                            ) : c.value === null ? (
                              <span className="text-xs text-muted-foreground">
                                из коэффициентов
                              </span>
                            ) : (
                              <ValueInput
                                id={`cost-${c.id}`}
                                label={c.name || 'Ставка'}
                                value={c.value}
                                onChange={(v) => setCost(c.id, { value: v })}
                                unit="руб."
                                placeholder="0"
                                readOnly={!!viewing || !canAddTco}
                              />
                            )}
                          </TableCell>
                          <TableCell className="px-4">
                            <Switch
                              label={c.name || 'Новая статья'}
                              checked={c.on}
                              onChange={(v) => !viewing && canAddTco && setCost(c.id, { on: v })}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Panel>
            </div>

            <Panel title="Версии" className="xl:sticky xl:top-20">
              <ul className="flex flex-col gap-1.5 mb-4">
                {versions.map((v) => {
                  const active = (viewing ?? latest) === v.id;
                  return (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => setViewing(v.id === latest ? null : v.id)}
                        className={`w-full flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-foreground bg-background'
                            : 'border-transparent hover:bg-muted/50'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="font-semibold text-sm">№ {v.id}</span>
                          <span className="text-muted-foreground text-xs tabular">
                            {' '}
                            · {v.date} · {v.author}
                          </span>
                          <span className="block text-xs text-muted-foreground truncate mt-0.5">
                            {v.comment}
                          </span>
                        </span>
                        {v.id === latest && (
                          <Badge className="rounded-md px-2 py-0.5 text-[11px] font-medium border bg-emerald-50 text-emerald-700 border-emerald-200/80 shadow-none shrink-0">
                            текущая
                          </Badge>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>

              {!viewing && canEditCoef && (
                <>
                  {missingSource && (
                    <p className="text-xs text-rose-700 mb-3">
                      Укажите источник у изменённых параметров
                    </p>
                  )}
                  <Field className="mb-3">
                    <FieldLabel htmlFor="version-comment">Комментарий</FieldLabel>
                    <Input
                      id="version-comment"
                      placeholder="Что изменилось"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      className="rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                    />
                  </Field>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1 rounded-lg"
                      disabled={changedCount === 0 || missingSource}
                      onClick={saveVersion}
                    >
                      <Icon icon="solar:diskette-linear" />
                      Сохранить № {latest + 1}
                    </Button>
                    <Button
                      variant="outline"
                      className="rounded-lg"
                      disabled={changedCount === 0}
                      onClick={() => {
                        setValues(saved);
                        setSources({});
                      }}
                    >
                      Сброс
                    </Button>
                  </div>
                </>
              )}
            </Panel>
          </div>
        </TabsContent>

        {/* Чистый справочный показ формул методики в LaTeX-виде без инпутов и кнопок */}
        <TabsContent value="formulas" className="mt-0">
          <Panel
            title={
              <span className="inline-flex items-center gap-1.5">
                Методика расчёта
                <Hint>
                  Утверждённые аналитические формулы расчёта памяти, задержек и TCO (наведите на
                  знак вопроса рядом с этапом для расшифровки переменных).
                </Hint>
              </span>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {LATEX_FORMULAS.map((f) => (
                <div
                  key={f.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/45 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                      {f.title}
                      <Hint>{f.hint}</Hint>
                    </span>
                    <span className="text-xs text-slate-400 font-medium">{f.unit}</span>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200/80 px-4 py-4 flex items-center justify-center min-h-[68px]">
                    {f.render()}
                  </div>
                </div>
              ))}
            </div>

            {/* Расшифровка всех букв и обозначений под формулами */}
            <div className="mt-6 pt-5 border-t border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 mb-3.5">Обозначения переменных</h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {FORMULA_LEGEND_GROUPS.map((grp) => (
                  <div key={grp.title} className="flex flex-col gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                      {grp.title}
                    </div>
                    <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white px-4">
                      {grp.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="py-2.5 grid grid-cols-[120px_minmax(0,1fr)] items-baseline gap-3 text-sm"
                        >
                          <dt className="latex-formula text-[15px]! font-medium text-slate-900">
                            {item.sym}
                          </dt>
                          <dd className="text-xs text-slate-600 leading-relaxed">{item.desc}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
