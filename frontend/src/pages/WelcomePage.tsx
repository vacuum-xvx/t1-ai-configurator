import { useEffect } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FlaskConical,
  Layers,
  Link2,
  Sparkles,
  Tag,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';
import ModelLogo from '@/components/ModelLogo';
import ConfiguratorBrand from '@/components/ui/ConfiguratorBrand';
import JuryLoginButton from '@/components/ui/JuryLoginButton';
import { cn } from '@/lib/utils';

const container = 'mx-auto w-full max-w-[1032px] px-5 sm:px-6';
const sectionSpacing = 'py-14 md:py-20';
const sectionTitle =
  'mt-3 text-[clamp(1.875rem,3.4vw,2.625rem)] leading-[1.06] font-extrabold tracking-[-0.035em]';
const sectionLabel = 'text-[13px] font-semibold tracking-wide text-link uppercase';
const lightPanel = 'rounded-3xl border border-border/60 bg-sidebar';
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';
const cta =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-sm font-bold transition-colors';

const sections = [
  { id: 'tasks', label: 'Возможности' },
  { id: 'how', label: 'Как работает' },
  { id: 'product', label: 'Сервер и нейросеть' },
];

const models = ['Qwen', 'Llama', 'DeepSeek', 'GLM', 'Gemma', 'Mistral', 'Kimi', 'gpt-oss'];

const tasks: { icon: LucideIcon; title: string; text: string; to: string }[] = [
  {
    icon: Layers,
    title: 'Новая сборка',
    text: 'Какой сервер и сколько видеокарт купить под задачу.',
    to: '/',
  },
  {
    icon: TrendingUp,
    title: 'Своё оборудование',
    text: 'Хватит ли сервера заказчика и что докупить под новую нейросеть.',
    to: '/?task=check',
  },
  {
    icon: Sparkles,
    title: 'Что потянет сборка',
    text: 'Какие нейросети пойдут на этом сервере и как быстро ответят.',
    to: '/?task=models',
  },
];

const journey = [
  ['Требования', 'Какая нейросеть, сколько людей, какая нужна скорость'],
  ['Сервер', 'Состав сервера и цены комплектующих из прайсов'],
  ['Расчёт', 'Сколько видеокарт нужно, как быстро они работают и сколько стоят'],
  ['Проверка', 'Тест на настоящем сервере уточняет прогноз'],
  ['Предложение', 'Сравнение двух вариантов — ссылкой или документом'],
];

const speedups = [
  ['Перенести требования', 'Переписать ТЗ в таблицу', 'Заполнить форму за три шага'],
  [
    'Подобрать сервер',
    'Считать каждую видеокарту отдельно',
    'Сравнить карты и серверы в одном расчёте',
  ],
  [
    'Проверить скорость',
    'Найти свободный сервер и запустить тест',
    'Запустить тест на стенде одной кнопкой',
  ],
  [
    'Отдать заказчику',
    'Собрать предложение в отдельном файле',
    'Поделиться предложением прямо из сравнения',
  ],
];

// Скриншоты приложения на демоданных. Координаты рамок указаны в долях кадра 2400 × 1520.
type Marker = {
  bounds: [left: number, top: number, right: number, bottom: number];
  corner?: 'right';
  note: string;
};

type Preview = {
  image: string;
  alt: string;
  markers: Marker[];
};

const resultPreview: Preview = {
  image: '/product-result.webp',
  alt: 'Пример расчёта для Llama 3.3 70B Instruct с рекомендацией и таблицей конфигураций.',
  markers: [
    {
      bounds: [0.02, 0.1579, 0.98, 0.2526],
      note: 'Рекомендованная видеокарта и сервер',
    },
    {
      bounds: [0.02, 0.2789, 0.98, 0.4105],
      note: 'Число серверов, допустимая нагрузка и стоимость владения',
    },
    {
      bounds: [0.0208, 0.6546, 0.9792, 0.7507],
      note: 'Подходящие варианты по возрастанию стоимости',
    },
    {
      bounds: [0.6308, 0.4447, 0.7733, 0.4868],
      corner: 'right',
      note: 'Сравнение двух вариантов и коммерческое предложение',
    },
  ],
};

const modelsPreview: Preview = {
  image: '/product-models.webp',
  alt: 'Пример проверки моделей на сервере с восемью видеокартами NVIDIA H100 SXM.',
  markers: [
    {
      bounds: [0.2592, 0.5451, 0.4858, 0.6109],
      note: 'Тип нагрузки: чат, поиск по документам или пакетная обработка',
    },
    {
      bounds: [0.071, 0.782, 0.179, 0.816],
      corner: 'right',
      note: 'Поместится ли нейросеть и сколько видеокарт нужно',
    },
    {
      bounds: [0.4305, 0.7595, 0.6654, 0.8095],
      corner: 'right',
      note: 'Сколько памяти видеокарт она займёт',
    },
    {
      bounds: [0.7608, 0.7545, 0.8592, 0.8146],
      note: 'Время до начала ответа и скорость генерации текста',
    },
  ],
};

function ProductPreview({ preview, priority = false }: { preview: Preview; priority?: boolean }) {
  const { image, alt, markers } = preview;
  const numberStyle =
    'grid shrink-0 place-items-center rounded-full bg-link font-bold text-primary-foreground';

  return (
    <figure>
      <div className="overflow-hidden rounded-[22px] border border-border/70 bg-background shadow-[0_24px_50px_-32px_rgba(15,23,42,0.4)]">
        <div
          aria-hidden
          className="flex items-center gap-1.5 border-b border-border/50 bg-sidebar px-3.5 py-2.5"
        >
          <span className="size-2 rounded-full bg-slate-300" />
          <span className="size-2 rounded-full bg-slate-300" />
          <span className="size-2 rounded-full bg-slate-300" />
          <span className="ml-2 h-4 flex-1 rounded-md border border-border/70 bg-background" />
        </div>
        <div className="relative">
          <img
            src={image}
            alt={alt}
            width={2400}
            height={1520}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : undefined}
            decoding="async"
            className="h-auto w-full"
          />
          {markers.map(({ bounds: [left, top, right, bottom], corner, note }, index) => (
            <span
              key={note}
              aria-hidden
              style={{
                left: `${left * 100}%`,
                top: `${top * 100}%`,
                width: `${(right - left) * 100}%`,
                height: `${(bottom - top) * 100}%`,
              }}
              className="pointer-events-none absolute rounded-sm ring-1 ring-primary sm:rounded-xl sm:ring-[1.5px]"
            >
              <span
                className={cn(
                  numberStyle,
                  'absolute -top-1.5 size-3 text-[8px] ring-1 ring-background sm:-top-2.5 sm:size-5 sm:text-[11px] sm:ring-2',
                  corner === 'right' ? '-right-1.5 sm:-right-2.5' : '-left-1.5 sm:-left-2.5'
                )}
              >
                {index + 1}
              </span>
            </span>
          ))}
        </div>
      </div>
      <figcaption>
        <ol
          role="list"
          className="mt-6 grid gap-x-6 gap-y-3 text-[13px] leading-snug text-muted-foreground sm:grid-cols-2 lg:grid-cols-4"
        >
          {markers.map(({ note }, index) => (
            <li key={note} className="flex items-start gap-2.5">
              <span aria-hidden className={cn(numberStyle, 'size-5 text-xs')}>
                {index + 1}
              </span>
              <span>{note}</span>
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}

export default function WelcomePage({ signedIn = false }: { signedIn?: boolean }) {
  const entry = (to: string) => (signedIn ? { to } : { to: '/login', state: { from: to } });
  const title = (id: string, label: string, text: string, className?: string) => (
    <>
      <p className={sectionLabel}>{label}</p>
      <h2 id={id} className={cn(sectionTitle, className)}>
        {text}
      </h2>
    </>
  );

  // Публичный экран на главной может появиться после проверки сессии.
  useEffect(() => {
    const section = document.getElementById(window.location.hash.slice(1));
    section?.scrollIntoView({ behavior: 'instant' });
  }, []);

  return (
    <div className="welcome-page min-h-dvh bg-background text-foreground antialiased">
      <header className="sticky top-0 z-40 border-b border-border/50 bg-background">
        <div
          className={cn(
            container,
            'grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-3 md:grid-cols-[1fr_auto_1fr]'
          )}
        >
          <ConfiguratorBrand className="col-start-1 row-start-1" />
          <nav
            aria-label="Разделы страницы"
            className="col-span-2 row-start-2 flex justify-between gap-2 border-t border-border/50 py-2.5 text-xs font-medium text-muted-foreground md:col-span-1 md:col-start-2 md:row-start-1 md:justify-center md:gap-6 md:border-0 md:text-[13px]"
          >
            {sections.map(({ id, label }) => (
              <a key={id} href={`#${id}`} className={cn('rounded-sm hover:text-link', focusRing)}>
                {label}
              </a>
            ))}
          </nav>
          <Link
            {...entry('/')}
            className={cn(
              cta,
              focusRing,
              'col-start-2 row-start-1 my-2.5 min-h-9 justify-self-end bg-foreground px-3 text-xs text-background hover:bg-foreground/85 sm:px-4 md:col-start-3'
            )}
          >
            {signedIn ? 'Открыть сервис' : 'Войти'}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </header>

      <main>
        <section
          aria-labelledby="welcome-title"
          className={cn(container, 'pt-12 pb-14 md:pt-20 md:pb-18')}
        >
          <div className="text-center">
            <h1
              id="welcome-title"
              className="mx-auto max-w-[900px] text-[clamp(2.25rem,5.25vw,4.25rem)] leading-[1.02] font-extrabold tracking-[-0.045em] text-balance"
            >
              Сервер под нейросеть
              <br className="hidden md:block" /> <span className="text-primary">за минуты</span>, а
              не за день
            </h1>
            <p className="mx-auto mt-6 max-w-[550px] text-base leading-normal text-muted-foreground sm:text-lg">
              Укажите нейросеть и число пользователей — сервис подберёт сервер, посчитает стоимость
              и скорость и проверит прогноз на реальном оборудовании.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                {...entry('/')}
                className={cn(
                  cta,
                  focusRing,
                  'bg-link text-primary-foreground hover:bg-brand-deep'
                )}
              >
                Начать расчёт <ArrowRight className="size-4" aria-hidden />
              </Link>
              {!signedIn && (
                <JuryLoginButton
                  className={cn(
                    'min-h-12 bg-background px-6 py-2.5 text-sm text-foreground ring-border hover:bg-muted',
                    focusRing
                  )}
                />
              )}
            </div>
          </div>

          <div className="mx-auto mt-10 max-w-[880px]">
            <ProductPreview preview={resultPreview} priority />
          </div>
        </section>

        <div className="border-y border-border/50 bg-sidebar">
          <div
            className={cn(
              container,
              'flex flex-wrap items-center justify-center gap-x-7 gap-y-3 py-5'
            )}
          >
            <span className="w-full text-center text-[13px] font-medium text-muted-foreground lg:w-auto">
              Модели в каталоге
            </span>
            <ul role="list" className="flex flex-wrap justify-center gap-x-5 gap-y-3 lg:gap-x-7">
              {models.map((name) => (
                <li key={name} className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <ModelLogo name={name} size={22} />
                  {name}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <section
          id="tasks"
          aria-labelledby="tasks-title"
          className={cn(container, sectionSpacing, 'scroll-mt-24 md:scroll-mt-16')}
        >
          {title(
            'tasks-title',
            'Возможности',
            'Три вопроса заказчика — три задачи расчёта',
            'max-w-[650px]'
          )}
          <div className="mt-9 grid gap-3 md:grid-cols-3">
            {tasks.map(({ icon: TaskIcon, title: taskTitle, text, to }) => (
              <Link
                key={taskTitle}
                {...entry(to)}
                className={cn(
                  lightPanel,
                  focusRing,
                  'group relative flex flex-col p-6 transition-colors hover:border-primary/50 hover:bg-muted'
                )}
              >
                <span className="grid size-10 place-items-center rounded-xl border border-border/70 bg-background text-primary">
                  <TaskIcon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-6 text-xl md:mt-9">{taskTitle}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
                <ArrowUpRight
                  className="absolute top-6 right-6 size-4 text-muted-foreground group-hover:text-link"
                  aria-hidden
                />
              </Link>
            ))}
            <div className="rounded-3xl bg-link p-6 text-primary-foreground md:col-span-2">
              <FlaskConical className="size-6" aria-hidden />
              <h3 className="mt-6 text-xl md:mt-9">Прогноз проверяется на стенде</h3>
              <p className="mt-2 max-w-[440px] text-sm leading-relaxed">
                Сервис найдёт свободный сервер с нужными видеокартами, запустит тест и покажет
                реальную скорость. Замеры уточнят следующие расчёты.
              </p>
            </div>
            <div className="grid gap-3">
              <div className={cn(lightPanel, 'p-5')}>
                <Link2 className="size-5 text-primary" aria-hidden />
                <h3 className="mt-4">КП по ссылке</h3>
                <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
                  Сравните два варианта и отправьте предложение с QR-кодом на расчёт.
                </p>
              </div>
              <div className={cn(lightPanel, 'p-5')}>
                <Tag className="size-5 text-primary" aria-hidden />
                <h3 className="mt-4">Цены из прайсов</h3>
                <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
                  Цены на видеокарты, процессоры, память и диски из прайсов поставщиков.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="how"
          aria-labelledby="how-title"
          className="scroll-mt-24 bg-sidebar md:scroll-mt-16"
        >
          <div className={cn(container, sectionSpacing)}>
            {title('how-title', 'Как работает', 'От требований до предложения — пять шагов')}
            <ol
              role="list"
              className="relative mt-9 grid gap-5 md:mt-12 md:grid-cols-5 md:gap-3 md:before:absolute md:before:inset-x-[10%] md:before:top-5 md:before:h-px md:before:bg-border"
            >
              {journey.map(([step, text], index) => (
                <li key={step} className="relative flex items-start gap-3 md:block md:text-center">
                  <span
                    aria-hidden
                    className="grid size-10 shrink-0 place-items-center rounded-full border border-border/70 bg-background font-bold text-link md:mx-auto"
                  >
                    {index + 1}
                  </span>
                  <div className="md:mt-5">
                    <h3>{step}</h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                      {text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="product"
          aria-labelledby="product-title"
          className={cn(container, sectionSpacing, 'scroll-mt-24 md:scroll-mt-16')}
        >
          {title(
            'product-title',
            'Сервер и нейросеть',
            'Есть сервер — покажем, что на нём пойдёт. Есть желаемая LLM — подберём видеокарты',
            'max-w-[730px]'
          )}
          <div className="mt-5 grid max-w-[760px] gap-4 text-sm leading-relaxed text-muted-foreground sm:grid-cols-2">
            <p>
              <strong className="font-semibold text-foreground">Что потянет сборка.</strong>{' '}
              Выберите видеокарты заказчика — сервис проверит каждую нейросеть из каталога.
            </p>
            <p>
              <strong className="font-semibold text-foreground">Желаемая LLM.</strong> Найдите
              модель на Hugging Face прямо в форме, если её нет в каталоге. Сервис подберёт под неё
              видеокарты.
            </p>
          </div>
          <div className="mt-8">
            <ProductPreview preview={modelsPreview} />
          </div>
        </section>

        <section aria-labelledby="comparison-title" className={cn(container, 'pb-14 md:pb-20')}>
          <h2
            id="comparison-title"
            className="text-2xl leading-tight font-extrabold tracking-[-0.03em] sm:text-[32px]"
          >
            Вручную — до двух дней.
            <br />В сервисе — минуты.
          </h2>
          <div className="mt-7 overflow-hidden rounded-3xl border border-border/70">
            <table
              aria-labelledby="comparison-title"
              className="w-full table-fixed text-left text-xs sm:text-sm"
            >
              <thead className="bg-sidebar text-muted-foreground">
                <tr>
                  <th scope="col" className="w-[28%] px-2 py-3 font-semibold sm:px-6">
                    Шаг
                  </th>
                  <th scope="col" className="w-[35%] px-2 py-3 font-semibold sm:px-6">
                    Вручную
                  </th>
                  <th scope="col" className="px-2 py-3 font-semibold text-link sm:px-6">
                    В сервисе
                  </th>
                </tr>
              </thead>
              <tbody>
                {speedups.map(([step, before, after]) => (
                  <tr key={step} className="border-t border-border/45 [&>*]:align-top">
                    <th scope="row" className="px-2 py-3 font-semibold sm:px-6 sm:py-4">
                      {step}
                    </th>
                    <td className="px-2 py-3 text-muted-foreground sm:px-6 sm:py-4">
                      <span className="flex items-start gap-2">
                        <X
                          className="mt-0.5 hidden size-3.5 shrink-0 text-slate-400 sm:block"
                          aria-hidden
                        />
                        {before}
                      </span>
                    </td>
                    <td className="px-2 py-3 font-medium sm:px-6 sm:py-4">
                      <span className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 hidden size-3.5 shrink-0 text-emerald-700 sm:block"
                          aria-hidden
                        />
                        {after}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="start-title" className="px-5 pb-14 sm:px-6 md:pb-20">
          <div
            className={cn(
              lightPanel,
              'mx-auto max-w-[1032px] px-6 py-12 text-center sm:rounded-[32px] md:py-16'
            )}
          >
            <h2 id="start-title" className={cn(sectionTitle, 'mt-0')}>
              Попробуйте прямо сейчас
            </h2>
            <p className="mx-auto mt-4 max-w-[520px] text-muted-foreground">
              При первом входе сервис покажет, как начать расчёт.
            </p>
            <Link
              {...entry('/')}
              className={cn(
                cta,
                focusRing,
                'mt-8 bg-foreground text-background hover:bg-foreground/85'
              )}
            >
              Перейти к расчёту <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/50">
        <div
          className={cn(
            container,
            'flex flex-wrap items-center justify-between gap-4 py-7 text-[13px] text-muted-foreground'
          )}
        >
          <ConfiguratorBrand />
          <span>Команда «5 Указателей» · кейс Т1</span>
        </div>
      </footer>
    </div>
  );
}
