import { useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FlaskConical,
  Gauge,
  Layers,
  Link2,
  ListChecks,
  Server,
  Sparkles,
  Tag,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import ModelLogo from '@/components/ModelLogo';
import ConfiguratorBrand from '@/components/ui/ConfiguratorBrand';
import JuryLoginButton from '@/components/ui/JuryLoginButton';
import { cn } from '@/lib/utils';

// Публичная страница для жюри и заказчика: без входа, без цен и без имён заказчиков.
// Скриншоты – настоящий интерфейс на демоданных.

const models = ['Qwen', 'Llama', 'DeepSeek', 'GLM', 'Gemma', 'Mistral', 'Kimi', 'gpt-oss'];

const tasks: { icon: LucideIcon; title: string; text: string; to: string }[] = [
  {
    icon: Layers,
    title: 'Новая сборка',
    text: 'Какой сервер и сколько карт купить под модель и нагрузку.',
    to: '/',
  },
  {
    icon: TrendingUp,
    title: 'Своё оборудование',
    text: 'Хватит ли сервера заказчика и что докупить под новую LLM.',
    to: '/?task=check',
  },
  {
    icon: Sparkles,
    title: 'Что потянет сборка',
    text: 'Какие модели запустятся на этом железе и как быстро ответят.',
    to: '/?task=models',
  },
];

const journey = [
  ['Требования', 'Модель, пользователи, скорость – цифрами из ТЗ'],
  ['Сборка', 'Сервер заказчика по шагам, детали и цены – из прайсов'],
  ['Расчёт', 'Варианты с памятью, скоростью и стоимостью владения'],
  ['Стенд', 'Тест на свободном сервере, замеры уточняют прогноз'],
  ['КП', 'Сравнение двух вариантов – ссылкой или документом'],
];

const speedups = [
  ['Перевод ТЗ в параметры', 'вручную, в уме', 'сразу в форме'],
  ['Подбор карт и серверов', 'таблица на каждый вариант', 'один расчёт перебирает все'],
  ['Проверка прогноза', 'искать стенд, переносить цифры', 'стенд находится сам'],
  ['Предложение заказчику', 'отдельный файл', 'из сравнения в один клик'],
];

const shots = [
  {
    key: 'models',
    label: 'Что потянет сборка',
    image: '/product-models.webp',
    alt: 'Какие модели потянет 8 × NVIDIA H100 SXM: 32 из 37 моделей каталога, память и скорость по каждой',
  },
  {
    key: 'wizard',
    label: 'Новый расчёт',
    image: '/product-wizard.webp',
    alt: 'Первый шаг расчёта: выбор модели и точности весов',
  },
];

// Где на снимке «Что потянет сборка» стоят детали (доли кадра 2400 × 1520)
const heroMarkers: Marker[] = [
  { n: 1, x1: 0.249, y1: 0.543, x2: 0.486, y2: 0.614, tag: 'tl' },
  { n: 2, x1: 0.068, y1: 0.787, x2: 0.184, y2: 0.823, tag: 'tr' },
  { n: 3, x1: 0.424, y1: 0.753, x2: 0.67, y2: 0.82, tag: 'tr' },
  { n: 4, x1: 0.76, y1: 0.753, x2: 0.862, y2: 0.82, tag: 'tl' },
];

const heroNotes = [
  'Профиль нагрузки – как в расчёте: чат, поиск по документам, пакетная обработка',
  'Поместится ли модель и на скольких картах',
  'Память по полочкам: веса, KV-кэш и запас',
  'Скорость: первый токен и генерация',
];

const highlights: [LucideIcon, string, string][] = [
  [Gauge, 'Скорость каждой модели', 'время до первого токена и генерация'],
  [Server, 'Память по полочкам', 'веса, KV-кэш и запас на карте'],
  [ListChecks, 'Причина каждого отсева', 'почему вариант не подошёл'],
];

/** Снимок интерфейса в рамке браузера. Без увеличения: при зуме снимок теряет чёткость. */
/**
 * Выделенная деталь на снимке: рамка (доли ширины и высоты кадра) и номер на её углу –
 * угол выбран там, где номер ничего не закрывает.
 */
type Marker = { n: number; x1: number; y1: number; x2: number; y2: number; tag: 'tl' | 'tr' };

function Shot({
  image,
  alt,
  priority = false,
  markers = [],
}: {
  image: string;
  alt: string;
  priority?: boolean;
  markers?: Marker[];
}) {
  return (
    <figure className="overflow-hidden rounded-[22px] bg-white shadow-[0_40px_100px_-40px_rgba(21,80,200,0.45)] ring-1 ring-slate-900/10">
      <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="ml-3 h-5 flex-1 rounded-md bg-white ring-1 ring-slate-200" />
      </div>
      <div className="relative">
        <img
          src={image}
          alt={alt}
          width={2400}
          height={1520}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="aspect-[1.58] w-full object-cover object-top"
        />
        {markers.map(({ n, x1, y1, x2, y2, tag }) => (
          <span
            key={n}
            aria-hidden
            style={{
              left: `${x1 * 100}%`,
              top: `${y1 * 100}%`,
              width: `${(x2 - x1) * 100}%`,
              height: `${(y2 - y1) * 100}%`,
            }}
            className="absolute rounded-lg bg-[#1570ef]/[0.06] ring-2 ring-[#1570ef]"
          >
            <span
              className={cn(
                'absolute -top-2.5 grid size-5 place-items-center rounded-full bg-[#1570ef] text-[11px] font-bold text-white ring-2 ring-white',
                tag === 'tl' ? '-left-2.5' : '-right-2.5'
              )}
            >
              {n}
            </span>
          </span>
        ))}
      </div>
    </figure>
  );
}

export default function WelcomePage({ signedIn = false }: { signedIn?: boolean }) {
  const [shot, setShot] = useState(1);
  const entry = (to: string) => (signedIn ? { to } : { to: '/login', state: { from: to } });
  const shown = shots[shot];

  return (
    <div className="min-h-dvh bg-white text-slate-950 antialiased">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto grid max-w-[1240px] grid-cols-[1fr_auto_1fr] items-center gap-6 px-5 py-3.5 sm:px-8">
          <ConfiguratorBrand />
          <nav className="hidden items-center justify-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a className="hover:text-slate-950" href="#tasks">
              Возможности
            </a>
            <a className="hover:text-slate-950" href="#how">
              Как работает
            </a>
            <a className="hover:text-slate-950" href="#product">
              Интерфейс
            </a>
          </nav>
          <Link
            {...entry('/')}
            className="inline-flex items-center gap-2 justify-self-end rounded-full bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
          >
            {signedIn ? 'Открыть сервис' : 'Войти'}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden
            className="absolute inset-x-0 top-0 -z-10 h-[900px] bg-[radial-gradient(45%_40%_at_15%_10%,#dce9ff_0%,transparent_75%),radial-gradient(40%_35%_at_88%_18%,#dff6ff_0%,transparent_75%),linear-gradient(180deg,#f7faff_0%,#ffffff_70%)]"
          />
          <div className="mx-auto max-w-[1240px] px-5 pt-16 pb-12 text-center sm:px-8 sm:pt-24">
            <h1 className="mx-auto max-w-[1100px] text-[clamp(2.4rem,6vw,5rem)] leading-[1.02] font-extrabold tracking-[-0.045em]">
              Сервер под нейросеть
              <br />
              <span className="bg-linear-to-r from-[#1570ef] via-[#3b82f6] to-[#06b6d4] bg-clip-text text-transparent">
                за минуты
              </span>
              , а не за день
            </h1>
            <p className="mx-auto mt-7 max-w-[640px] text-lg leading-relaxed text-slate-600 sm:text-xl">
              Перенесите требования заказчика – сервис подберёт карты и серверы, посчитает скорость
              и стоимость, проверит прогноз на стенде и соберёт КП.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link
                {...entry('/')}
                className="inline-flex items-center gap-2 rounded-full bg-[#1570ef] px-7 py-4 text-base font-semibold text-white shadow-[0_10px_30px_-10px_#1570ef] transition hover:-translate-y-0.5 hover:bg-[#0f5fd6]"
              >
                Начать расчёт <ArrowRight className="size-5" aria-hidden />
              </Link>
              {signedIn ? (
                <a
                  href="#how"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-4 text-base font-semibold text-slate-800 ring-1 ring-slate-200 transition hover:ring-slate-300"
                >
                  Как это работает
                </a>
              ) : (
                <JuryLoginButton className="bg-white px-7 py-4 text-slate-800 ring-slate-200 hover:ring-slate-300" />
              )}
            </div>
          </div>

          <div className="relative mx-auto max-w-[1120px] px-5 pb-20 sm:px-8">
            <Shot image={shots[0].image} alt={shots[0].alt} priority markers={heroMarkers} />
            <ol className="mt-8 grid gap-x-8 gap-y-3 text-left text-sm text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
              {heroNotes.map((note, index) => (
                <li key={note} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#1570ef] text-xs font-bold text-white">
                    {index + 1}
                  </span>
                  {note}
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-y border-slate-100 bg-slate-50/60">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-x-10 gap-y-4 px-5 py-8 sm:px-8">
            <span className="text-sm font-medium text-slate-500">Модели в каталоге</span>
            {models.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-2 text-base font-semibold text-slate-700"
              >
                <ModelLogo name={name} size={26} />
                {name}
              </span>
            ))}
          </div>
        </section>

        <section id="tasks" className="mx-auto max-w-[1240px] scroll-mt-20 px-5 py-24 sm:px-8">
          <p className="text-sm font-semibold tracking-wide text-[#1570ef] uppercase">
            Возможности
          </p>
          <h2 className="mt-3 max-w-[760px] text-4xl leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
            Три вопроса заказчика – три задачи расчёта
          </h2>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {tasks.map(({ icon: TaskIcon, title, text, to }) => (
              <Link
                key={title}
                {...entry(to)}
                className="group relative flex min-h-56 flex-col overflow-hidden rounded-3xl bg-slate-50 p-7 ring-1 ring-slate-200/70 transition hover:-translate-y-1 hover:bg-white hover:shadow-[0_24px_60px_-30px_rgba(21,80,200,0.4)]"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-white text-[#1570ef] shadow-sm ring-1 ring-slate-200">
                  <TaskIcon className="size-6" aria-hidden />
                </span>
                <h3 className="mt-auto pt-10 text-2xl font-bold tracking-tight">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{text}</p>
                <ArrowUpRight
                  className="absolute top-7 right-7 size-5 text-slate-400 transition group-hover:text-[#1570ef]"
                  aria-hidden
                />
              </Link>
            ))}
            <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-[#1570ef] to-[#0ea5e9] p-7 text-white md:col-span-2">
              <FlaskConical className="size-7 opacity-90" aria-hidden />
              <h3 className="mt-10 text-2xl font-bold tracking-tight">
                Прогноз проверяется на железе
              </h3>
              <p className="mt-2 max-w-[540px] text-[15px] leading-relaxed text-blue-50">
                Один клик – сервис найдёт свободный стенд с нужными картами, запустит тест и вернёт
                замеры. Новые замеры уточняют следующие расчёты, а сравнение можно обновить.
              </p>
              <div
                aria-hidden
                className="absolute -right-10 -bottom-16 size-64 rounded-full bg-white/15 blur-2xl"
              />
            </div>
            <div className="grid gap-4">
              <div className="rounded-3xl bg-slate-50 p-6 ring-1 ring-slate-200/70">
                <Link2 className="size-6 text-[#1570ef]" aria-hidden />
                <h3 className="mt-4 text-lg font-bold">КП по ссылке</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Сравнение двух вариантов – с QR на живой расчёт.
                </p>
              </div>
              <div className="rounded-3xl bg-slate-50 p-6 ring-1 ring-slate-200/70">
                <Tag className="size-6 text-[#1570ef]" aria-hidden />
                <h3 className="mt-4 text-lg font-bold">Цены из прайсов</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Карты, процессоры, память и диски – у поставщиков.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-20 bg-slate-50/70">
          <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8">
            <p className="text-sm font-semibold tracking-wide text-[#1570ef] uppercase">
              Как работает
            </p>
            <h2 className="mt-3 text-4xl leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
              От ТЗ до предложения – пять шагов
            </h2>
            <ol className="relative mt-14 grid gap-8 md:grid-cols-5 md:gap-4">
              <span
                aria-hidden
                className="absolute top-6 right-[10%] left-[10%] hidden h-px bg-linear-to-r from-[#1570ef]/10 via-[#1570ef]/50 to-[#1570ef]/10 md:block"
              />
              {journey.map(([title, text], index) => (
                <li key={title} className="relative md:text-center">
                  <span className="relative z-10 grid size-12 place-items-center rounded-full bg-white text-lg font-bold text-[#1570ef] shadow-sm ring-1 ring-slate-200 md:mx-auto">
                    {index + 1}
                  </span>
                  <h3 className="mt-5 text-lg font-bold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="product" className="mx-auto max-w-[1240px] scroll-mt-20 px-5 py-24 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-sm font-semibold tracking-wide text-[#1570ef] uppercase">
                Интерфейс
              </p>
              <h2 className="mt-3 text-4xl leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
                Всё видно сразу
              </h2>
            </div>
            <div role="tablist" className="inline-flex rounded-full bg-slate-100 p-1">
              {shots.map(({ key, label }, index) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={shot === index}
                  onClick={() => setShot(index)}
                  className={cn(
                    'rounded-full px-5 py-2 text-sm font-semibold transition',
                    shot === index
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-10">
            <Shot key={shown.key} image={shown.image} alt={shown.alt} />
          </div>
          <div className="mt-8 grid gap-4 text-sm text-slate-600 sm:grid-cols-3">
            {highlights.map(([ItemIcon, title, text]) => (
              <div key={title} className="flex gap-3">
                <ItemIcon className="mt-0.5 size-5 shrink-0 text-[#1570ef]" aria-hidden />
                <p>
                  <span className="font-semibold text-slate-900">{title}</span> – {text}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
          <div className="overflow-hidden rounded-3xl ring-1 ring-slate-200">
            <div className="grid grid-cols-[1.3fr_1fr_1fr] bg-slate-50 px-6 py-4 text-sm font-semibold text-slate-500 sm:px-8">
              <span>Работа инженера</span>
              <span>Раньше</span>
              <span className="text-[#1570ef]">Теперь</span>
            </div>
            {speedups.map(([title, before, after]) => (
              <div
                key={title}
                className="grid grid-cols-[1.3fr_1fr_1fr] items-center gap-3 border-t border-slate-100 px-6 py-5 sm:px-8"
              >
                <span className="font-semibold">{title}</span>
                <span className="text-slate-500 line-through decoration-slate-300">{before}</span>
                <span className="flex items-center gap-2 font-medium">
                  <Check className="size-4 shrink-0 text-emerald-500" aria-hidden />
                  {after}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="px-5 pb-24 sm:px-8">
          <div className="relative mx-auto max-w-[1240px] overflow-hidden rounded-[36px] bg-linear-to-br from-[#eaf2ff] via-[#f3f8ff] to-[#e6f8ff] px-8 py-16 text-center ring-1 ring-[#1570ef]/10 sm:py-20">
            <div
              aria-hidden
              className="absolute -top-24 left-1/2 size-80 -translate-x-1/2 rounded-full bg-[#1570ef]/15 blur-3xl"
            />
            <h2 className="relative mx-auto max-w-[720px] text-4xl leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
              Есть ТЗ? Посчитайте прямо сейчас
            </h2>
            <p className="relative mx-auto mt-4 max-w-[520px] text-lg text-slate-600">
              При первом входе сервис покажет, что где, – за минуту.
            </p>
            <Link
              {...entry('/')}
              className="relative mt-9 inline-flex items-center gap-2 rounded-full bg-slate-950 px-8 py-4 text-base font-semibold text-white transition hover:-translate-y-0.5 hover:bg-slate-800"
            >
              Перейти к расчёту <ArrowRight className="size-5" aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-slate-500 sm:px-8">
          <ConfiguratorBrand />
          <span>Команда «5 Указателей» · кейс Т1</span>
        </div>
      </footer>
    </div>
  );
}
