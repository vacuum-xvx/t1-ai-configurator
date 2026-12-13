import ServerDiagram from '@/components/ServerDiagram';
import StandExample from '@/components/StandExample';
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, ChevronRight, Maximize2 } from 'lucide-react';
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
    'ТЗ заказчика',
    'Переводить «20 токенов в секунду на пользователя» в задержки и нагрузку вручную.',
    'Поля ТЗ переносятся одной формой, пересчёт в TPOT, TTFT и RPS – автоматически.',
  ],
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
    'Планировщик находит стенд, а замеры сами поправляют прогноз скорости.',
  ],
  [
    'Предложение',
    'Сводить цены, энергозатраты и гарантию в отдельном файле.',
    'Выберите два варианта и сформируйте коммерческое предложение из сравнения.',
  ],
];

/** Путь инженера от ТЗ до КП – то, что сервис делает по шагам. */
const flow = [
  ['ТЗ', 'Перенести требования', 'Модель, точность, пользователи, скорость и задержки – как в ТЗ.'],
  [
    'Сборка',
    'Завести сборку',
    'Сервер заказчика с CPU, памятью, сетью и картами, если они уже есть.',
  ],
  [
    'Расчёт',
    'Выбрать задачу',
    'Новая сборка под нагрузку, проверка своего оборудования или что потянет сборка.',
  ],
  ['Стенд', 'Проверить на железе', 'Тест на свободном стенде, замеры уточняют прогноз.'],
  ['КП', 'Отдать заказчику', 'Сравнение двух вариантов и предложение по ссылке.'],
];

const scenarios = [
  {
    label: 'Новая сборка',
    to: '/',
    action: 'Подобрать сборку',
    title: 'Сколько GPU и серверов нужно под модель и нагрузку',
    description:
      'Сервис переберёт сборки и карты из каталога, посчитает скорость, число серверов и стоимость владения за пять лет.',
  },
  {
    label: 'Своё оборудование',
    to: '/?task=check',
    action: 'Проверить сборку',
    title: 'Хватит ли сборки заказчика под новую модель',
    description:
      'Укажите сборку и установленные карты. Сервис покажет, хватит ли памяти и скорости и что придётся докупить для масштабирования.',
  },
  {
    label: 'Что потянет сборка',
    to: '/?task=models',
    action: 'Посмотреть модели',
    title: 'Какие модели запустятся на сборке и с какой скоростью',
    description:
      'Список моделей каталога с прогнозом задержек и памяти – для разговора с заказчиком до расчёта.',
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
      <header className="border-b">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-4 sm:px-10 lg:px-14">
          <ConfiguratorBrand />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 lg:flex">
            <a className="hover:text-link" href="#flow">
              Как работаем
            </a>
            <a className="hover:text-link" href="#example">
              Пример расчёта
            </a>
            <a className="hover:text-link" href="#stands">
              Тест на стенде
            </a>
            <a className="hover:text-link" href="#process">
              Что ускорили
            </a>
          </nav>
          <Link
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            to={start}
          >
            {signedIn ? 'К расчёту' : 'Войти'} <ArrowRight className="size-4" />
          </Link>
        </div>
      </header>
      <main>
        <section className="bg-[#f3f7fc]">
          <div className="mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-12 sm:px-10 lg:grid-cols-[1fr_1fr] lg:px-14 lg:py-16">
            <div>
              <p className="mb-3 text-sm font-semibold text-link">
                Конфигуратор серверов для инференса LLM
              </p>
              <h1 className="text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-[44px]">
                От ТЗ заказчика до коммерческого предложения
              </h1>
              <p className="mt-5 max-w-[34rem] text-base leading-relaxed text-slate-600 sm:text-lg">
                Подбираем сервер и GPU под модель и нагрузку, проверяем прогноз на стендах и
                собираем сравнение для заказчика. Расчёт, на который уходил день, – за несколько
                минут.
              </p>
              <div
                role="group"
                aria-label="Задача инженера"
                className="mt-8 grid gap-2 sm:grid-cols-3"
              >
                {scenarios.map(({ label }, i) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={scenario === i}
                    className="rounded-lg border bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-primary/60 aria-pressed:border-primary aria-pressed:text-link aria-pressed:ring-1 aria-pressed:ring-primary"
                    onClick={() => setScenario(i)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-5 rounded-xl border bg-white p-5">
                <h2 className="text-lg font-semibold">{goal.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{goal.description}</p>
                <Link
                  to={signedIn ? destination : '/login'}
                  state={{ from: destination }}
                  className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-link hover:underline"
                >
                  {goal.action} <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
            <ServerDiagram />
          </div>
        </section>

        <section id="flow" className="mx-auto max-w-[1320px] px-5 py-12 sm:px-10 lg:px-14 lg:py-16">
          <h2 className="mb-8 text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-[36px]">
            Как работает инженер
          </h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {flow.map(([tag, title, note], i) => (
              <li key={tag} className="relative rounded-xl border p-5">
                <span className="text-sm font-semibold text-link tabular-nums">
                  {i + 1}. {tag}
                </span>
                <h3 className="mt-2 font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">{note}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="example" className="bg-[#f3f7fc]">
          <div className="mx-auto max-w-[1320px] px-5 py-12 sm:px-10 lg:px-14 lg:py-20">
            <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="mb-2 text-sm font-semibold text-link">
                  Пример на демоданных · Qwen3-8B
                </p>
                <h2 className="text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-[36px]">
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
          <h2 className="mb-9 text-3xl leading-tight font-bold tracking-[-0.03em] sm:text-[36px]">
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
          <div className="mt-12 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-primary px-7 py-9 text-white sm:px-10">
            <div>
              <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Начните с задачи заказчика
              </h3>
              <p className="mt-2 text-sm leading-6 text-blue-50">
                Перенесите ТЗ, выберите задачу – остальное посчитает сервис.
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
