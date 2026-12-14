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

// Публичная страница для жюри и заказчика: без входа, без цен и без имён заказчиков.
// Скриншоты – настоящий интерфейс на демоданных.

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
  ['Сервер', 'Сервер заказчика по шагам – детали и цены из прайсов'],
  ['Расчёт', 'Варианты: сколько видеокарт, как быстро и сколько стоит'],
  ['Проверка', 'Тест на настоящем сервере уточняет прогноз'],
  ['Предложение', 'Сравнение двух вариантов – ссылкой или документом'],
];

const speedups = [
  ['Перенести требования', 'переписать ТЗ в свою таблицу', 'три шага формы – как в ТЗ'],
  ['Подобрать сервер', 'считать каждую видеокарту отдельно', 'все карты и серверы в одном расчёте'],
  ['Проверить скорость', 'искать свободный сервер и гонять тест', 'тест на стенде одной кнопкой'],
  ['Отдать заказчику', 'собирать предложение в отдельном файле', 'КП и ссылка прямо из сравнения'],
];

// Снимки – настоящий интерфейс на демоданных, 2400 × 1520 (кадр 1200 × 760 при 2×).
// Метки – границы настоящих элементов страницы, измеренные при съёмке (доли кадра).
const heroShot = {
  image: '/product-result.webp',
  alt: 'Результат подбора под Llama 3.3 70B: рекомендованный вариант, серверы, скорость и стоимость, все подходящие конфигурации',
};
const heroMarkers: Marker[] = [
  { n: 1, x1: 0.02, y1: 0.1579, x2: 0.98, y2: 0.2526, tag: 'tl' },
  { n: 2, x1: 0.02, y1: 0.2789, x2: 0.98, y2: 0.4105, tag: 'tl' },
  { n: 3, x1: 0.0208, y1: 0.6546, x2: 0.9792, y2: 0.7507, tag: 'tl' },
  { n: 4, x1: 0.6308, y1: 0.4447, x2: 0.7733, y2: 0.4868, tag: 'tr' },
];
const heroNotes = [
  'Готовый ответ: какая видеокарта и какой сервер',
  'Сколько серверов, какую нагрузку выдержит и сколько стоит',
  'Все подходящие варианты – дешёвые наверху',
  'Два варианта – в сравнение и коммерческое предложение',
];

const modelsShot = {
  image: '/product-models.webp',
  alt: 'Какие модели потянет 8 × NVIDIA H100 SXM: 32 из 37 моделей каталога, память и скорость по каждой',
};
const modelsMarkers: Marker[] = [
  { n: 1, x1: 0.2592, y1: 0.5451, x2: 0.4858, y2: 0.6109, tag: 'tl' },
  { n: 2, x1: 0.071, y1: 0.782, x2: 0.179, y2: 0.816, tag: 'tr' },
  { n: 3, x1: 0.4305, y1: 0.7595, x2: 0.6654, y2: 0.8095, tag: 'tr' },
  { n: 4, x1: 0.7608, y1: 0.7545, x2: 0.8592, y2: 0.8146, tag: 'tl' },
];
const modelsNotes = [
  'Тип нагрузки: чат, поиск по документам или пакетная обработка',
  'Поместится ли нейросеть и сколько видеокарт нужно',
  'Сколько памяти видеокарт она займёт',
  'Как быстро ответит: первое слово и скорость текста',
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
    <figure className="overflow-hidden rounded-[22px] bg-white shadow-[0_24px_60px_-30px_rgba(15,23,42,0.35)] ring-1 ring-slate-900/10">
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
            className="absolute rounded-xl ring-[1.5px] ring-[#1570ef]"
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

function Notes({ notes }: { notes: string[] }) {
  return (
    <ol className="mt-8 grid gap-x-8 gap-y-3 text-left text-sm text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
      {notes.map((note, index) => (
        <li key={note} className="flex gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#1570ef] text-xs font-bold text-white">
            {index + 1}
          </span>
          {note}
        </li>
      ))}
    </ol>
  );
}

export default function WelcomePage({ signedIn = false }: { signedIn?: boolean }) {
  const entry = (to: string) => (signedIn ? { to } : { to: '/login', state: { from: to } });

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
              Сервер и нейросеть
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
          <div className="mx-auto max-w-[1240px] px-5 pt-16 pb-12 text-center sm:px-8 sm:pt-24">
            <h1 className="mx-auto max-w-[1100px] text-[clamp(2.4rem,6vw,5rem)] leading-[1.02] font-extrabold tracking-[-0.045em]">
              Сервер под нейросеть
              <br />
              <span className="text-[#1570ef]">за минуты</span>, а не за день
            </h1>
            <p className="mx-auto mt-7 max-w-[640px] text-lg leading-relaxed text-slate-600 sm:text-xl">
              Укажите нейросеть и сколько людей будут с ней работать – сервис подберёт сервер,
              посчитает цену и скорость и проверит прогноз на настоящем железе.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link
                {...entry('/')}
                className="inline-flex items-center gap-2 rounded-full bg-[#1570ef] px-7 py-4 text-base font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#0f5fd6]"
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
            <Shot image={heroShot.image} alt={heroShot.alt} priority markers={heroMarkers} />
            <Notes notes={heroNotes} />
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
                className="group relative flex min-h-56 flex-col overflow-hidden rounded-3xl bg-slate-50 p-7 ring-1 ring-slate-200/70 transition hover:-translate-y-1 hover:bg-white hover:shadow-[0_20px_40px_-24px_rgba(15,23,42,0.3)]"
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
            <div className="relative overflow-hidden rounded-3xl bg-[#1570ef] p-7 text-white md:col-span-2">
              <FlaskConical className="size-7 opacity-90" aria-hidden />
              <h3 className="mt-10 text-2xl font-bold tracking-tight">
                Прогноз проверяется на железе
              </h3>
              <p className="mt-2 max-w-[540px] text-[15px] leading-relaxed text-blue-50">
                Один клик – сервис найдёт свободный сервер с нужными видеокартами, запустит тест и
                покажет реальную скорость. Замеры делают следующие расчёты точнее.
              </p>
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
              От требований до предложения – пять шагов
            </h2>
            <ol className="relative mt-14 grid gap-8 md:grid-cols-5 md:gap-4">
              <span
                aria-hidden
                className="absolute top-6 right-[10%] left-[10%] hidden h-px bg-slate-200 md:block"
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
          <p className="text-sm font-semibold tracking-wide text-[#1570ef] uppercase">
            Сервер и нейросеть
          </p>
          <h2 className="mt-3 max-w-[860px] text-4xl leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
            Есть сервер – покажем, что на нём пойдёт. Есть желаемая LLM – подберём видеокарты
          </h2>
          <div className="mt-6 grid max-w-[900px] gap-4 text-slate-600 sm:grid-cols-2">
            <p>
              <span className="font-semibold text-slate-900">Что потянет сборка.</span> Выберите
              видеокарты заказчика – сервис проверит каждую нейросеть из каталога.
            </p>
            <p>
              <span className="font-semibold text-slate-900">Желаемая LLM.</span> Нет в каталоге –
              найдём на Hugging Face прямо в форме, видеокарты под неё сервис подберёт сам.
            </p>
          </div>
          <div className="mt-10">
            <Shot image={modelsShot.image} alt={modelsShot.alt} markers={modelsMarkers} />
          </div>
          <Notes notes={modelsNotes} />
        </section>

        <section className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
          <h2 className="text-3xl leading-tight font-extrabold tracking-[-0.03em] sm:text-4xl">
            Вручную – до двух дней.
            <br />В сервисе – минуты.
          </h2>
          <div className="mt-8 overflow-hidden rounded-3xl ring-1 ring-slate-200">
            <div className="hidden grid-cols-[1fr_1.2fr_1.2fr] gap-6 bg-slate-50 px-8 py-4 text-sm font-semibold sm:grid">
              <span className="text-slate-500">Шаг</span>
              <span className="text-slate-500">Вручную</span>
              <span className="text-[#1570ef]">В сервисе</span>
            </div>
            {speedups.map(([title, before, after]) => (
              <div
                key={title}
                className="grid gap-2 border-t border-slate-100 px-6 py-5 first:border-t-0 sm:grid-cols-[1fr_1.2fr_1.2fr] sm:items-center sm:gap-6 sm:px-8 sm:first:border-t"
              >
                <span className="font-semibold">{title}</span>
                <span className="flex items-center gap-2 text-slate-500">
                  <X className="size-4 shrink-0 text-slate-400" aria-hidden />
                  {before}
                </span>
                <span className="flex items-center gap-2 font-medium">
                  <Check className="size-4 shrink-0 text-emerald-500" aria-hidden />
                  {after}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="px-5 pb-24 sm:px-8">
          <div className="relative mx-auto max-w-[1240px] overflow-hidden rounded-[36px] bg-slate-50 px-8 py-16 text-center ring-1 ring-slate-200 sm:py-20">
            <h2 className="relative mx-auto max-w-[720px] text-4xl leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
              Попробуйте прямо сейчас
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
