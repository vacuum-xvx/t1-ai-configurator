import ServerDiagram from '@/components/ServerDiagram';
import StandExample from '@/components/StandExample';
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowRight, Check, ChevronRight, Maximize2 } from 'lucide-react';
import ConfiguratorBrand from '@/components/ui/ConfiguratorBrand';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const examples = [
  {
    title: 'Задайте нагрузку',
    note: 'Выберите модель и укажите запросы в секунду, длину контекста и допустимые задержки. Для чата, RAG и пакетной обработки есть готовые профили.',
    image: '/example-load.webp',
    alt: 'Выбор профиля нагрузки для расчёта',
  },
  {
    title: 'Сравните варианты',
    note: 'Конфигуратор перебирает совместимые GPU, число карт на копию и размер батча. В результате видны скорость, количество серверов и стоимость владения.',
    image: '/example-result.webp',
    alt: 'Подбор сервера с MetaX C550 для Qwen3-8B на демоданных',
  },
  {
    title: 'Проверьте расчёт',
    note: 'Раскройте вариант, чтобы увидеть расход памяти и затраты по годам. Нажмите на статус скорости, чтобы узнать, какие тесты повлияли на прогноз. Для проверки отправьте вариант на стенд.',
    image: '/example-details.webp',
    alt: 'Расшифровка расчёта видеопамяти, скорости и затрат',
  },
];

const workflow = [
  [
    'Совместимость',
    'Сверять слоты, объём памяти и форматы весов для каждой карты.',
    'Сервис проверяет каталог и показывает причину отсева каждого варианта.',
  ],
  [
    'Нагрузка',
    'Пересчитывать число копий модели и серверов для каждого профиля.',
    'Один расчёт проверяет несколько вариантов распределения модели по GPU и подбирает батч.',
  ],
  [
    'Тестирование',
    'Искать свободный стенд, запускать тест и переносить метрики в таблицу.',
    'Планировщик находит стенд, а исполнитель передаёт результаты теста в каталог.',
  ],
  [
    'Предложение',
    'Сводить цены, энергозатраты и гарантию в отдельном файле.',
    'Выберите два варианта и сформируйте коммерческое предложение из сравнения.',
  ],
];

const scenarios = [
  {
    label: 'Новый сервер',
    compact: 'Поставка',
    to: '/',
    action: 'Начать расчёт',
    title: 'Сколько GPU',
    prefix: 'нужно для ',
    accent: 'LLM?',
    description:
      'Выберите модель и задайте нагрузку. Сравните серверы по скорости и стоимости владения, затем проверьте прогноз на стенде.',
  },
  {
    label: 'Проверить сервер',
    compact: 'Проверка',
    to: '/?task=check',
    action: 'Проверить сервер',
    title: 'Хватит ли GPU',
    prefix: 'для ',
    accent: 'вашей LLM?',
    description:
      'Укажите сервер заказчика и установленные карты. Узнайте, хватит ли памяти и скорости для выбранной модели и что потребуется докупить.',
  },
  {
    label: 'Подобрать GPU',
    compact: 'Выбор GPU',
    to: '/?task=upgrade',
    action: 'Найти видеокарты',
    title: 'Какие GPU',
    prefix: 'подойдут ',
    accent: 'вам?',
    description:
      'Выберите сервер из каталога. Сравните совместимые карты, проверьте задержки и узнайте, сколько GPU потребуется под вашу нагрузку.',
  },
];

export default function WelcomePage({ signedIn = false }: { signedIn?: boolean }) {
  const [scenario, setScenario] = useState(0);
  const goal = scenarios[scenario];
  const [active, setActive] = useState(0);
  const example = examples[active];
  const destination = goal.to;
  const start = signedIn ? '/' : '/login';
  return (
    <div className="min-h-dvh bg-white text-[#101828]">
      <header className="border-b border-sky-200/15 bg-[#030815] text-white">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-5 py-5 sm:px-10 lg:px-14">
          <ConfiguratorBrand className="[&_small]:text-slate-400" />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 lg:flex">
            <a className="hover:text-sky-300" href="#example">
              Пример расчёта
            </a>
            <a className="hover:text-sky-300" href="#stands">
              Тест на стенде
            </a>
            <a className="hover:text-sky-300" href="#process">
              Что ускорили
            </a>
          </nav>
          <Link
            className="inline-flex items-center gap-2 rounded-full border border-sky-200/30 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-sky-200 hover:bg-sky-300/10"
            to={start}
          >
            {signedIn ? 'К расчёту' : 'Войти'} <ArrowRight className="size-4" />
          </Link>
        </div>
      </header>
      <main>
        <section className="relative isolate overflow-hidden bg-[#030815] text-white">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_72%_78%,#08358485,transparent_50%),radial-gradient(ellipse_at_15%_110%,#032250,transparent_45%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(#5ea6ef10_1px,transparent_1px),linear-gradient(90deg,#5ea6ef10_1px,transparent_1px)] bg-size-[52px_52px] [mask-image:linear-gradient(105deg,transparent_14%,black_85%)]"
          />
          <div className="mx-auto grid max-w-[1400px] items-center gap-5 px-5 py-10 sm:px-10 lg:grid-cols-[1fr_1.05fr] lg:gap-0 lg:px-14 xl:py-12">
            <div>
              <div
                role="group"
                aria-label="Задача инженера"
                className="mb-8 inline-flex rounded-full border border-white/15 bg-white/5 p-1 text-xs font-semibold sm:text-sm"
              >
                {scenarios.map(({ label, compact }, i) => (
                  <button
                    key={label}
                    aria-label={label}
                    type="button"
                    aria-pressed={scenario === i}
                    className="rounded-full px-2 py-2 text-slate-300 transition-colors hover:text-white aria-pressed:bg-[#164886] aria-pressed:text-white aria-pressed:ring-1 aria-pressed:ring-sky-300/40 sm:px-3"
                    onClick={() => setScenario(i)}
                  >
                    <span className="sm:hidden">{compact}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
              <h1 className="text-[clamp(2.27rem,5.56vw,5rem)] leading-[1.04] font-bold tracking-[-0.055em]">
                {goal.title}
                <br />
                {goal.prefix}
                <span className="bg-linear-to-r from-[#49dfff] to-[#4081ff] bg-clip-text text-transparent">
                  {goal.accent}
                </span>
              </h1>
              <p className="mt-6 max-w-[31rem] text-base leading-relaxed text-slate-300 sm:text-lg">
                {goal.description}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-4 sm:gap-x-7">
                <Link
                  to={signedIn ? destination : '/login'}
                  state={{ from: destination }}
                  className="inline-flex items-center gap-3 rounded-full bg-[#086dff] px-5 py-4 text-sm font-semibold text-white shadow-[0_8px_36px_-6px_#006dff70] transition-colors hover:bg-[#2681ff] sm:px-7"
                >
                  {goal.action} <ArrowRight className="size-4" />
                </Link>
                <a
                  href="#example"
                  className="inline-flex items-center gap-2 text-sm font-semibold hover:text-sky-300"
                >
                  Смотреть пример <ArrowDown className="size-4" />
                </a>
              </div>
            </div>
            <ServerDiagram />
          </div>
        </section>

        <section id="example" className="bg-[#f3f7fc]">
          <div className="mx-auto max-w-[1320px] px-5 py-12 sm:px-10 lg:px-14 lg:py-20">
            <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="mb-2 text-sm font-semibold text-link">
                  Пример на демоданных · Qwen3-8B
                </p>
                <h2 className="text-3xl leading-tight font-bold tracking-[-0.04em] sm:text-[42px]">
                  Как проходит расчёт
                </h2>
              </div>
              <dl className="flex flex-wrap gap-x-6 gap-y-3 sm:gap-x-10">
                {[
                  ['Нагрузка', '0,2 RPS'],
                  ['Видеокарты', '1 × C550'],
                  ['TCO за 5 лет', '3,64 млн ₽'],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-slate-500">{label}</dt>
                    <dd className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="grid items-start gap-8 lg:grid-cols-[0.8fr_1.65fr] lg:gap-12">
              <div className="divide-y divide-slate-200 border-y border-slate-200">
                {examples.map((item, i) => (
                  <div key={item.title}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-4 py-5 text-left text-lg font-semibold hover:text-link aria-pressed:text-link"
                      aria-pressed={i === active}
                      aria-controls="example-view"
                      onClick={() => setActive(i)}
                    >
                      <span className="text-sm font-medium tabular-nums text-slate-500">
                        0{i + 1}
                      </span>{' '}
                      {item.title}
                      <ChevronRight aria-hidden className="ml-auto size-5" />
                    </button>
                    {i === active && (
                      <p className="pb-6 text-[15px] leading-6 text-slate-600">{item.note}</p>
                    )}
                  </div>
                ))}
              </div>
              <div id="example-view">
                <Dialog>
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      aria-label="Увеличить пример"
                      className="group relative grid aspect-[1.8] w-full place-items-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_12px_42px_-20px_#21447444] sm:p-4"
                    >
                      <img
                        alt={example.alt}
                        src={example.image}
                        loading="lazy"
                        className="absolute inset-0 size-full object-contain p-2 sm:p-4"
                      />
                      <span className="absolute right-3 bottom-3 rounded-lg border bg-white p-2 shadow-sm group-hover:text-link">
                        <Maximize2 className="size-4" />
                      </span>
                    </button>
                  </DialogTrigger>
                  <DialogContent
                    className="max-h-[94dvh] sm:max-w-[min(94vw,1400px)]"
                    aria-describedby={undefined}
                  >
                    <DialogTitle>{example.title}</DialogTitle>
                    <img
                      className="max-h-[80dvh] w-full object-contain"
                      src={example.image}
                      alt={example.alt}
                    />
                  </DialogContent>
                </Dialog>
                <p className="mt-3 text-sm text-slate-600">
                  Скорость оценена с поправкой по трём тестам. Цены оборудования демонстрационные.
                </p>
              </div>
            </div>
          </div>
        </section>

        <StandExample />
        <section
          id="process"
          className="mx-auto max-w-[1320px] px-5 py-14 sm:px-10 lg:px-14 lg:py-20"
        >
          <h2 className="mb-9 text-3xl leading-tight font-bold tracking-[-0.04em] sm:text-[42px]">
            Что ускорили в работе инженера
          </h2>
          <div className="hidden gap-10 border-b pb-4 text-sm font-semibold text-slate-500 md:grid md:grid-cols-[1fr_2fr_2fr]">
            <span>Этап</span>
            <span>Вручную</span>
            <span className="text-link">С конфигуратором</span>
          </div>
          {workflow.map(([name, before, after]) => (
            <div
              key={name}
              className="grid gap-3 border-b py-6 leading-relaxed md:grid-cols-[1fr_2fr_2fr] md:gap-10"
            >
              <h3 className="text-lg leading-snug">{name}</h3>
              <p className="text-slate-500">
                <span className="font-semibold md:hidden">Вручную. </span>
                {before}
              </p>
              <p className="flex items-start gap-3">
                <Check aria-hidden className="mt-1 size-5 shrink-0 text-link" />
                {after}
              </p>
            </div>
          ))}
          <div className="mt-12 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-[#005fd6] px-7 py-9 text-white sm:px-10">
            <div>
              <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Начните с задачи заказчика
              </h3>
              <p className="mt-2 text-sm leading-6 text-blue-50">
                Выберите модель из каталога или откройте тир-лист по задачам.
              </p>
            </div>
            <Link
              to={start}
              className="inline-flex items-center gap-3 rounded-xl bg-white px-5 py-3.5 text-sm font-semibold text-[#0055c0] hover:bg-sky-50"
            >
              Перейти к расчёту <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 py-8 sm:px-10 lg:px-14">
          <ConfiguratorBrand />
          <Link
            className="inline-flex items-center gap-2 text-sm font-semibold text-link"
            to={signedIn ? '/?task=check' : '/login'}
            state={{ from: '/?task=check' }}
          >
            Проверить своё оборудование <ArrowRight className="size-4" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
