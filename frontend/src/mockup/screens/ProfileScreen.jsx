// Профиль пользователя:
// - шапка: кто я, роль, подразделение; быстрые действия;
// - сводка: расчёты, заявки на тест, избранное;
// - вкладки: «Мои тесты» (история заявок с повтором), «Избранное» (сборки и тесты), «Расчёты» (история с повторным открытием),
//   «Уведомления» (что присылать).
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { RequestBadge } from '../components/Badges';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { FavoriteStar } from '../components/FavoriteStar';
import { ShareCalc } from '../components/ShareCalc';
import { FavCompareDialog } from '../components/FavCompareDialog';
import { Switch } from '../components/Switch';
import { Hint } from '../components/Hint';
import { useMockup } from '../store/MockupContext';
import { ROLES } from '../data/permissions';
import { go } from '../useHashRoute';
import { num } from '../format';
import { plural } from './stands/utils';

function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

function Empty({ icon, title, text, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center flex flex-col items-center gap-2">
      <Icon icon={icon} className="text-3xl text-slate-400" />
      <div className="font-semibold text-slate-900">{title}</div>
      <p className="text-sm text-slate-500 max-w-sm">{text}</p>
      {action}
    </div>
  );
}

// Группы избранного из каталога: заголовок и короткая строка под названием
const FAV_GROUPS = [
  { kind: 'models', title: 'Модели', sub: (r) => `${r.n} млрд параметров · контекст ${r.context}` },
  { kind: 'gpus', title: 'GPU', sub: (r) => `${r.vendor} · ${r.memory} ГБ · ${r.form}` },
  {
    kind: 'platforms',
    title: 'Платформы',
    sub: (r) => `${r.slots} карт ${r.form}${r.cpuInfo ? ` · ${r.cpuInfo}` : ''}`,
  },
  {
    kind: 'builds',
    title: 'Сборки',
    sub: (r) => `${r.servers} × ${r.platform}${r.tests ? ` · тесты ${r.tests}` : ''}`,
  },
];

const MAX_COMPARE = 4;

const TABS = [
  { id: 'tests', label: 'Мои тесты', icon: 'solar:stopwatch-linear' },
  { id: 'favorites', label: 'Избранное', icon: 'solar:star-linear' },
  { id: 'calcs', label: 'Расчёты', icon: 'solar:calculator-linear' },
  { id: 'notify', label: 'Уведомления', icon: 'solar:bell-linear' },
];

const NOTIFY_ITEMS = [
  {
    key: 'testDone',
    title: 'Тест завершён',
    text: 'Когда стенд закончил прогон по вашей заявке и отчёт готов.',
  },
  {
    key: 'testFailed',
    title: 'Тест упал',
    text: 'Ошибка или таймаут прогона – с причиной и кнопкой «Повторить».',
  },
  {
    key: 'standOffline',
    title: 'Стенд ушёл в офлайн',
    text: 'Если ваша заявка в очереди, а подходящий стенд отключился.',
  },
  {
    key: 'staleData',
    title: 'Данные устарели',
    text: 'Цены или характеристики в ваших расчётах старше 90 дней.',
  },
  {
    key: 'weeklyDigest',
    title: 'Сводка раз в неделю',
    text: 'Новые GPU, модели и тесты в каталоге за неделю.',
  },
];

export default function ProfileScreen({ param }) {
  const {
    currentUser,
    standRequests,
    testsList,
    catalogData,
    favorites,
    myCalcHistory,
    notifyPrefs,
    setNotifyPref,
    enqueueStandJob,
    runCalculation,
    pushNotification,
    setCalcParams,
  } = useMockup();
  // #/profile/calcs, #/profile/favorites … — открыть сразу нужную вкладку
  const [tab, setTab] = useState(TABS.some((t) => t.id === param) ? param : 'tests');
  // Отмеченные для сравнения: { kind, names } — только записи одного типа
  const [picked, setPicked] = useState({ kind: null, names: [] });
  const [comparing, setComparing] = useState(null);

  function togglePick(kind, name) {
    setPicked((p) => {
      const names = p.kind === kind ? p.names : [];
      return {
        kind,
        names: names.includes(name)
          ? names.filter((x) => x !== name)
          : [...names, name].slice(-MAX_COMPARE),
      };
    });
  }

  const myRequests = standRequests.filter((r) => r.author === currentUser?.name);
  const activeRequests = myRequests.filter((r) => r.status === 'queued' || r.status === 'running');
  const favGroups = FAV_GROUPS.map((g) => ({
    ...g,
    rows: (catalogData[g.kind] || []).filter((r) => favorites[g.kind].includes(r.name)),
  })).filter((g) => g.rows.length);
  const favCatalogCount = favGroups.reduce((n, g) => n + g.rows.length, 0);
  const favTests = testsList.filter((t) => favorites.tests.includes(t.id));
  const favCount = favCatalogCount + favTests.length;

  // «Рассчитать» из избранного: подставить запись в форму нового расчёта
  function calcWith(kind, r) {
    const patch =
      kind === 'models'
        ? { model: r.name }
        : kind === 'gpus'
          ? { gpu: r.name }
          : kind === 'platforms'
            ? { platform: r.name }
            : { gpu: r.gpu, platform: r.platform };
    // prefill — подсказка экрану расчёта: что уже выбрано и с какого шага начать
    setCalcParams((p) => ({ ...p, ...patch, prefill: kind }));
    go('select');
  }
  const isAdmin = currentUser?.role === ROLES.ADMIN;

  async function repeatRequest(r) {
    await enqueueStandJob({ target: r.target, load: r.load });
    pushNotification({
      title: 'Заявка поставлена в очередь',
      body: r.target,
      kind: 'info',
      href: 'tests/requests',
    });
  }

  function openCalc(c) {
    runCalculation({ ...c.params, silent: true });
    go('result');
  }

  const counts = { tests: myRequests.length, favorites: favCount, calcs: myCalcHistory.length };

  return (
    <div className="mockup-fade-up flex flex-col gap-5">
      {/* Шапка профиля */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-wrap items-center gap-5">
        <div className="size-16 rounded-2xl bg-sky-50 text-sky-700 grid place-items-center text-xl font-bold shrink-0">
          {initials(currentUser?.name)}
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
              {currentUser?.name}
            </h1>
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                isAdmin ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {isAdmin ? 'Администратор' : 'Пользователь'}
            </span>
          </div>
          <div className="text-sm text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
            <span>{currentUser?.department}</span>
            <span className="text-slate-300">·</span>
            <span>{currentUser?.email}</span>
            <span className="text-slate-300">·</span>
            <span>вход {currentUser?.lastLogin}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-10 rounded-lg gap-1.5 bg-white"
            onClick={() => go('tests')}
          >
            <Icon icon="solar:stopwatch-linear" className="text-base" />
            Тесты скорости
          </Button>
          <Button className="h-10 rounded-lg gap-1.5" onClick={() => go('select')}>
            <Icon icon="solar:calculator-linear" className="text-base" />
            Новый расчёт
          </Button>
        </div>
      </section>

      {/* Сводка */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Расчётов',
            value: myCalcHistory.length,
            sub: myCalcHistory[0] ? `последний ${myCalcHistory[0].at}` : 'пока нет',
            tab: 'calcs',
          },
          {
            label: 'Заявок на тест',
            value: myRequests.length,
            sub: activeRequests.length ? `${activeRequests.length} в работе` : 'все завершены',
            tab: 'tests',
          },
          {
            label: 'Готовых отчётов',
            value: myRequests.filter((r) => r.status === 'done').length,
            sub: 'по вашим заявкам',
            tab: 'tests',
          },
          {
            label: 'В избранном',
            value: favCount,
            sub: `${favCatalogCount} из каталога · ${favTests.length} ${plural(favTests.length, 'тест', 'теста', 'тестов')}`,
            tab: 'favorites',
          },
        ].map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => setTab(k.tab)}
            className="rounded-2xl border border-slate-200 bg-white p-5 text-left flex flex-col gap-2 hover:border-slate-300 transition-colors"
          >
            <span className="text-[13px] text-slate-500">{k.label}</span>
            <span className="text-[28px] leading-none font-bold text-slate-900 tabular-nums">
              {k.value}
            </span>
            <span className="text-[13px] text-slate-500">{k.sub}</span>
          </button>
        ))}
      </div>

      {/* Вкладки */}
      <div
        className="inline-flex flex-wrap w-fit gap-1 p-1 rounded-xl border border-slate-200 bg-white"
        role="tablist"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-9 px-3.5 rounded-lg text-sm inline-flex items-center gap-1.5 transition-colors ${
              tab === t.id
                ? 'bg-slate-900 text-white font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon icon={t.icon} className="text-base" />
            {t.label}
            {counts[t.id] != null && (
              <span
                className={`text-xs tabular-nums ${tab === t.id ? 'text-white/70' : 'text-slate-400'}`}
              >
                {counts[t.id]}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Мои тесты */}
      {tab === 'tests' &&
        (myRequests.length === 0 ? (
          <Empty
            icon="solar:stopwatch-linear"
            title="Заявок на тест пока нет"
            text="Запросите тест из результата расчёта – стенд прогонит нагрузку и пришлёт отчёт сюда."
            action={
              <Button className="mt-2 rounded-lg" onClick={() => go('select')}>
                Новый расчёт
              </Button>
            }
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {myRequests.map((r) => (
              <div key={r.id} className="px-5 py-4 flex flex-wrap items-center gap-4">
                <span className="w-14 font-semibold text-slate-500 tabular-nums">№ {r.id}</span>
                <span className="flex items-center gap-2.5 min-w-[240px] flex-1">
                  <ModelLogo name={r.target} size={28} />
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900 truncate">{r.target}</span>
                    <span className="block text-[13px] text-slate-500 truncate">
                      {String(r.load).replace('→', '/')} · создана {r.created}
                      {r.standName ? ` · ${r.standName}` : ''}
                    </span>
                  </span>
                </span>
                <RequestBadge status={r.status} note={r.note} />
                <div className="flex gap-2 ml-auto">
                  {r.link && (
                    <Button
                      variant="outline"
                      className="h-9 rounded-lg bg-white"
                      onClick={() => go(r.link)}
                    >
                      Отчёт
                    </Button>
                  )}
                  {(r.status === 'queued' || r.status === 'running') && (
                    <Button
                      variant="outline"
                      className="h-9 rounded-lg bg-white"
                      onClick={() => go('tests/requests')}
                    >
                      Ход теста
                    </Button>
                  )}
                  {['done', 'error', 'cancelled'].includes(r.status) && (
                    <Button
                      variant="ghost"
                      className="h-9 rounded-lg gap-1.5"
                      onClick={() => repeatRequest(r)}
                    >
                      <Icon icon="solar:refresh-linear" className="text-base" />
                      Повторить
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* Избранное */}
      {tab === 'favorites' &&
        (favCount === 0 ? (
          <Empty
            icon="solar:star-linear"
            title="В избранном пусто"
            text="Отмечайте звёздочкой модели, GPU, платформы и сборки в каталоге и тесты скорости – они соберутся здесь."
          />
        ) : (
          <div className="flex flex-col gap-5">
            {favGroups.map((g) => (
              <section key={g.kind} className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-3 min-h-8">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {g.title} · {g.rows.length}
                  </h2>
                  {g.rows.length > 1 &&
                    (() => {
                      const sel = picked.kind === g.kind ? picked.names : [];
                      const list =
                        sel.length > 1
                          ? g.rows.filter((r) => sel.includes(r.name))
                          : g.rows.slice(0, MAX_COMPARE);
                      return (
                        <Button
                          variant="outline"
                          className="h-8 px-3 text-sm rounded-lg bg-white gap-1.5"
                          disabled={sel.length === 1}
                          title={sel.length === 1 ? 'Отметьте ещё хотя бы одну' : undefined}
                          onClick={() => setComparing({ kind: g.kind, title: g.title, rows: list })}
                        >
                          <Icon icon="solar:chart-2-linear" />
                          {sel.length > 1
                            ? `Сравнить · ${sel.length}`
                            : sel.length === 1
                              ? 'Отметьте ещё'
                              : 'Сравнить все'}
                        </Button>
                      );
                    })()}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {g.rows.map((r) => (
                    <div key={r.name} className="px-5 py-3 flex flex-wrap items-center gap-3">
                      {g.rows.length > 1 && (
                        <input
                          type="checkbox"
                          checked={picked.kind === g.kind && picked.names.includes(r.name)}
                          onChange={() => togglePick(g.kind, r.name)}
                          className="size-4 accent-sky-600 cursor-pointer"
                          aria-label={`Сравнить: ${r.name}`}
                          title="Отметить для сравнения"
                        />
                      )}
                      <FavoriteStar kind={g.kind} id={r.name} label={r.name} />
                      {g.kind === 'models' ? (
                        <ModelLogo name={r.name} size={28} />
                      ) : (
                        <GpuVendorLogo
                          vendorOrName={
                            g.kind === 'gpus' ? `${r.vendor} ${r.name}` : r.gpu || r.name
                          }
                          size={28}
                        />
                      )}
                      <span className="min-w-[200px] flex-1">
                        <span className="block font-semibold text-slate-900">{r.name}</span>
                        <span className="block text-[13px] text-slate-500">{g.sub(r)}</span>
                      </span>
                      <span className="flex gap-2 ml-auto">
                        <Button
                          variant="outline"
                          className="h-8 px-3 text-sm rounded-lg bg-white"
                          onClick={() => go(`catalog/${g.kind}~${encodeURIComponent(r.name)}`)}
                        >
                          В каталоге
                        </Button>
                        <Button
                          variant="outline"
                          className="h-8 px-3 text-sm rounded-lg bg-white gap-1.5"
                          onClick={() => calcWith(g.kind, r)}
                        >
                          <Icon icon="solar:calculator-linear" />
                          Рассчитать
                        </Button>
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
            {favTests.length > 0 && (
              <section className="flex flex-col gap-2.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Тесты скорости · {favTests.length}
                </h2>
                <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {favTests.map((t) => (
                    <div key={t.id} className="px-5 py-3.5 flex flex-wrap items-center gap-4">
                      <FavoriteStar kind="tests" id={t.id} label={t.model} />
                      <span className="flex items-center gap-2.5 min-w-[220px] flex-1">
                        <ModelLogo name={t.model} size={28} />
                        <span className="min-w-0">
                          <span className="block font-semibold text-slate-900">{t.model}</span>
                          <span className="block text-[13px] text-slate-500">
                            {t.gpu} · {t.precision} · {String(t.tokens).replace('→', '/')}
                          </span>
                        </span>
                      </span>
                      <span className="text-sm tabular-nums text-slate-700">
                        TTFT <b className="text-slate-900">{t.ttft} мс</b> · TPOT{' '}
                        <b className="text-slate-900">{t.tpot} мс</b>
                      </span>
                      <Button
                        variant="outline"
                        className="h-8 px-3 text-sm rounded-lg bg-white ml-auto"
                        onClick={() => go(t.link || 'tests')}
                      >
                        {t.link ? 'Открыть' : 'В каталоге тестов'}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ))}

      {/* Расчёты */}
      {tab === 'calcs' &&
        (myCalcHistory.length === 0 ? (
          <Empty
            icon="solar:calculator-linear"
            title="Расчётов пока нет"
            text="Каждый расчёт сохраняется здесь: можно вернуться к нему и пересчитать по свежему каталогу."
            action={
              <Button className="mt-2 rounded-lg" onClick={() => go('select')}>
                Новый расчёт
              </Button>
            }
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {myCalcHistory.map((c) => (
              <div key={c.id} className="px-5 py-4 flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-2.5 min-w-[240px] flex-1">
                  <ModelLogo name={c.params.model} size={28} />
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900">{c.params.model}</span>
                    <span className="block text-[13px] text-slate-500">
                      {c.params.rps} RPS · {num(c.params.tokensIn)} / {num(c.params.tokensOut)} ток.
                      · TTFT ≤ {num(c.params.ttft)} мс · {c.at}
                    </span>
                  </span>
                </span>
                {c.best && (
                  <span className="text-sm text-slate-700 inline-flex items-center gap-2">
                    <GpuVendorLogo vendorOrName={c.best} size={22} />
                    {c.best}
                    {c.tco != null && (
                      <b className="text-slate-900 tabular-nums">· {num(c.tco, 1)} млн ₽</b>
                    )}
                    <Hint>
                      Лучший вариант на момент расчёта. При открытии пересчитаем по текущему
                      каталогу и ценам.
                    </Hint>
                  </span>
                )}
                <ShareCalc calc={c} className="h-9 bg-white ml-auto" />
                <Button
                  variant="outline"
                  className="h-9 rounded-lg bg-white"
                  onClick={() => openCalc(c)}
                >
                  Открыть
                </Button>
              </div>
            ))}
          </div>
        ))}

      {/* Уведомления */}
      {tab === 'notify' && (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {NOTIFY_ITEMS.map((n) => (
            <label key={n.key} className="px-5 py-4 flex items-center gap-4 cursor-pointer">
              <span className="flex-1 min-w-0 inline-flex items-center gap-1.5 font-medium text-slate-900">
                {n.title}
                <Hint>{n.text}</Hint>
              </span>
              <Switch
                checked={Boolean(notifyPrefs[n.key])}
                onChange={(v) => setNotifyPref(n.key, v)}
                label={n.title}
              />
            </label>
          ))}
          <div className="px-5 py-4 text-[13px] text-slate-500 flex items-center gap-2">
            <Icon icon="solar:info-circle-linear" className="text-base shrink-0" />
            Сейчас уведомления приходят в колокольчик и браузер. Почта – после подключения SMTP на
            стороне сервиса.
          </div>
        </div>
      )}
      <FavCompareDialog
        kind={comparing?.kind}
        title={comparing?.title}
        rows={comparing?.rows}
        onClose={() => setComparing(null)}
      />
    </div>
  );
}
