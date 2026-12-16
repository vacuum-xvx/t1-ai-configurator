// Карточка стенда.
// Свёрнуто: логотип, название, статус, хост и полоса из 5 показателей (ускоритель, движок, модели, отклик, прогоны).
//   Второстепенное (что значит отклик, откуда прогоны, режим подключения) — в подсказках «?» по наведению.
// Раскрыто (как строка заявки в «Тестах скорости»): вкладки «Образы и модели», «Последние прогоны», «Журнал агента».
// Паспорт стенда (ID, токен, API, Registry, порты) — в боковой панели по кнопке «Подробнее».
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { EngineLogo } from '../../components/VendorLogo';
import { ModelLogo } from '../../components/ModelLogo';
import { Hint } from '../../components/Hint';
import { PaginationBar } from '../../components/PaginationBar';
import { useMockup } from '../../store/MockupContext';
import { FormattedLogBody, StandStatusPill } from './shared';
import { parseLogEntry, shortTag, standEnginesOf } from './utils';

function StatCell({ label, hint, children, sub, subTitle }) {
  return (
    <div className="px-4 py-3.5 min-w-0 flex flex-col gap-1">
      <div className="flex items-center gap-1 text-xs text-slate-500">
        <span>{label}</span>
        {hint && <Hint>{hint}</Hint>}
      </div>
      <div className="text-[15px] font-semibold text-slate-900 min-w-0 truncate">{children}</div>
      {sub && (
        <div className="text-xs text-slate-500 truncate" title={subTitle || undefined}>
          {sub}
        </div>
      )}
    </div>
  );
}

const ASSETS_PAGE = 6;
const RUNS_PAGE = 5;

const TABS = [
  { id: 'assets', label: 'Образы и модели', icon: 'solar:box-minimalistic-linear' },
  { id: 'runs', label: 'Последние прогоны', icon: 'solar:stopwatch-linear' },
  { id: 'logs', label: 'Журнал агента', icon: 'solar:code-square-linear' },
];

export function StandCard({
  stand,
  expanded,
  onToggleExpand,
  onToggleJobs,
  onOpenImages,
  onOpenBench,
  onOpenLogs,
  onOpenDetails,
  onRequestDelete,
  canDelete,
}) {
  const [tab, setTab] = useState('assets');
  const { users, currentUser } = useMockup();
  const owner = users.find((u) => u.id === stand.ownerId);
  const personal = stand.scope === 'personal';
  const [assetQuery, setAssetQuery] = useState('');
  const [assetKind, setAssetKind] = useState('all');
  const [assetPage, setAssetPage] = useState(1);
  const [runsPage, setRunsPage] = useState(1);
  const engines = standEnginesOf(stand);
  const models = stand.models || [];
  const runs = stand.recentRuns || [];
  const logs = stand.logs || [];
  const isRunning = stand.status === 'active' && stand.acceptingJobs;

  // Образы и модели одним списком: поиск, фильтр по типу и страницы по 6 (2 ряда по 3)
  const assetItems = [
    ...engines.map((eng, idx) => {
      const [name, tag = 'latest'] = String(eng.short || '').split(':');
      return {
        kind: 'engine',
        key: eng.fullImage,
        full: eng.fullImage,
        short: eng.short,
        name,
        tag,
        primary: idx === 0,
      };
    }),
    ...models.map((m) => ({ kind: 'model', key: `m-${m}`, name: m })),
  ];
  const aq = assetQuery.trim().toLowerCase();
  const filteredAssets = assetItems.filter(
    (it) =>
      (assetKind === 'all' || it.kind === assetKind) &&
      (!aq || `${it.name} ${it.tag || ''}`.toLowerCase().includes(aq))
  );
  const safeAssetPage = Math.min(
    assetPage,
    Math.max(1, Math.ceil(filteredAssets.length / ASSETS_PAGE))
  );
  const pagedAssets = filteredAssets.slice(
    (safeAssetPage - 1) * ASSETS_PAGE,
    safeAssetPage * ASSETS_PAGE
  );
  const safeRunsPage = Math.min(runsPage, Math.max(1, Math.ceil(runs.length / RUNS_PAGE)));
  const pagedRuns = runs.slice((safeRunsPage - 1) * RUNS_PAGE, safeRunsPage * RUNS_PAGE);
  const isOffline = stand.status === 'offline';
  const isWaiting = stand.status === 'connecting';
  const [engName, engTag = 'latest'] = String(engines[0]?.short || stand.engineShort || '').split(
    ':'
  );

  return (
    <article
      className={`rounded-2xl border bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)] transition-colors ${
        expanded ? 'border-slate-300' : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* Шапка */}
      <div className="p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            className="flex items-center gap-3.5 min-w-0 flex-1 text-left group"
          >
            <span className="size-12 rounded-xl border border-slate-200 bg-white grid place-items-center shrink-0">
              <EngineLogo name={stand.engineShort} arch={stand.hardware} size={30} />
            </span>
            <span className="min-w-0 flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-[17px] font-semibold text-slate-900 group-hover:text-sky-700 transition-colors">
                  {stand.name}
                </span>
                <StandStatusPill status={stand.status} acceptingJobs={stand.acceptingJobs} />
                <span
                  title={
                    personal
                      ? `Личный стенд: берёт только заявки ${owner?.name || 'владельца'}`
                      : 'Общий стенд: берёт заявки всех пользователей'
                  }
                  className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-xs font-medium ${
                    personal ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Icon
                    icon={personal ? 'solar:user-linear' : 'solar:users-group-rounded-linear'}
                    className="text-sm"
                  />
                  {personal
                    ? owner?.id === currentUser?.id
                      ? 'Мой'
                      : `Личный · ${owner?.name?.split(' ')[0] || '–'}`
                    : 'Общий'}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-slate-500">
                <span className="font-mono text-slate-600">{stand.host}</span>
                <span className="text-slate-300">·</span>
                <span>
                  {stand.modeLabel || (stand.mode === 'ssh' ? 'SSH · Docker' : 'Вручную')}
                </span>
              </span>
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              className="h-9 px-3 text-sm rounded-lg gap-1.5 bg-white"
              disabled={isOffline || isWaiting}
              title={isWaiting ? 'Доступно, когда агент выйдет на связь' : undefined}
              onClick={onOpenBench}
            >
              <Icon icon="solar:bolt-linear" className="text-base text-sky-600" />
              Тест скорости
            </Button>
            <Button
              variant="outline"
              className="h-9 px-3 text-sm rounded-lg gap-1.5 bg-white"
              onClick={onOpenDetails}
            >
              <Icon icon="solar:document-text-linear" className="text-base" />
              <span className="hidden sm:inline">Подробнее</span>
            </Button>
            <button
              type="button"
              aria-label={expanded ? 'Свернуть стенд' : 'Развернуть стенд'}
              onClick={onToggleExpand}
              className="size-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 grid place-items-center text-slate-600 transition-colors"
            >
              <Icon
                icon="solar:alt-arrow-down-linear"
                className={`text-base transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {stand.status === 'connecting' && (
          <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 flex flex-wrap items-center gap-3 text-sm text-sky-900">
            <Icon
              icon="solar:refresh-linear"
              className="text-lg text-sky-600 animate-spin shrink-0"
            />
            <span className="flex-1 min-w-[180px] inline-flex items-center gap-1.5">
              Ждём агента
              <Hint>
                Первый опрос агента {stand.agentId} обычно приходит в течение 30 секунд после
                запуска команды на сервере.
              </Hint>
            </span>
            <button
              type="button"
              onClick={onOpenLogs}
              className="font-medium text-sky-800 hover:underline"
            >
              Журнал
            </button>
          </div>
        )}

        {/* Полоса показателей */}
        <div
          className={`grid grid-cols-2 md:grid-cols-5 rounded-xl bg-slate-50 md:divide-x divide-slate-200/80 ${isOffline ? 'opacity-60' : ''}`}
        >
          <StatCell label="Ускоритель" sub={stand.hardware} subTitle={stand.hardware}>
            {stand.gpuShort || stand.hardware}
          </StatCell>
          <StatCell
            label="Движок"
            hint="Основной образ инференса. Остальные образы стенда – во вкладке «Образы и модели»."
            sub={`${shortTag(engTag)}${engines.length > 1 ? ` · ещё ${engines.length - 1}` : ''}`}
          >
            <span className="font-mono text-[14px]">{engName}</span>
          </StatCell>
          <StatCell label="Модели" sub={models.join(', ')} subTitle={models.join(', ')}>
            <span className="inline-flex items-center gap-2">
              <span className="tabular-nums">{models.length}</span>
              <span className="flex -space-x-1.5">
                {models.slice(0, 4).map((m) => (
                  <span
                    key={m}
                    className="size-6 rounded-full bg-white ring-2 ring-white grid place-items-center"
                  >
                    <ModelLogo name={m} size={20} />
                  </span>
                ))}
              </span>
            </span>
          </StatCell>
          <StatCell
            label="Отклик агента"
            hint="Время ответа агента на опрос API. Агент спрашивает новые заявки каждые 10 с; ниже – когда был последний опрос."
            sub={/^ожидан/i.test(stand.lastPoll || '') ? stand.lastPoll : `опрос ${stand.lastPoll}`}
          >
            <span
              className={`tabular-nums ${stand.latencyMs != null ? 'text-emerald-700' : 'text-slate-400'}`}
            >
              {stand.latencyMs != null ? `${stand.latencyMs} мс` : 'нет связи'}
            </span>
          </StatCell>
          <StatCell
            label="Прогоны"
            hint="Сколько нагрузочных тестов стенд выполнил и отправил в каталог «Тесты скорости»."
            sub={stand.jobsFailed ? `${stand.jobsFailed} с ошибкой` : 'без ошибок'}
          >
            <span className="tabular-nums">{stand.jobsDone}</span>
          </StatCell>
        </div>
      </div>

      {/* Раскрытие */}
      {expanded && (
        <div className="border-t border-slate-200 bg-slate-50/60 rounded-b-2xl px-5 pt-4 pb-5 flex flex-col gap-4 mockup-fade-up">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            {TABS.map((t) => {
              const count =
                t.id === 'assets'
                  ? engines.length + models.length
                  : t.id === 'runs'
                    ? runs.length
                    : logs.length;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`h-9 px-3 rounded-lg border text-sm inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-white border-slate-900 text-slate-900 font-semibold'
                      : 'bg-transparent border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Icon icon={t.icon} className="text-base" />
                  {t.label}
                  <span className="text-xs text-slate-400 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          {tab === 'assets' && (
            <div className="flex flex-col gap-3">
              {/* Поиск и фильтр – только когда позиций больше одной страницы */}
              {assetItems.length > ASSETS_PAGE && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Icon
                      icon="solar:magnifer-linear"
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      value={assetQuery}
                      onChange={(e) => {
                        setAssetQuery(e.target.value);
                        setAssetPage(1);
                      }}
                      placeholder="Поиск образа или модели…"
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:border-slate-900"
                    />
                  </div>
                  <div className="inline-flex gap-1 p-1 rounded-lg border border-slate-200 bg-white">
                    {[
                      { id: 'all', label: `Все · ${assetItems.length}` },
                      { id: 'engine', label: `Образы · ${engines.length}` },
                      { id: 'model', label: `Модели · ${models.length}` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setAssetKind(f.id);
                          setAssetPage(1);
                        }}
                        className={`h-7 px-2.5 rounded-md text-xs font-medium tabular-nums ${
                          assetKind === f.id
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pagedAssets.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                  Ничего не найдено по запросу «{assetQuery}».
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {pagedAssets.map((it) =>
                    it.kind === 'engine' ? (
                      <button
                        key={it.key}
                        type="button"
                        onClick={onOpenImages}
                        title={it.full}
                        className={`rounded-xl border p-4 text-left flex items-center gap-3 transition-colors ${
                          it.primary
                            ? 'border-sky-300 bg-sky-50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <EngineLogo name={it.short} arch={stand.hardware} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-900 truncate">
                            {it.name}
                          </span>
                          <span className="block text-xs font-mono text-slate-500 truncate">
                            {it.tag}
                          </span>
                        </span>
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-md shrink-0 ${
                            it.primary ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {it.primary ? 'основной' : 'образ'}
                        </span>
                      </button>
                    ) : (
                      <div
                        key={it.key}
                        className="rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-3"
                      >
                        <ModelLogo name={it.name} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-900 truncate">
                            {it.name}
                          </span>
                          <span className="block text-xs text-slate-500">модель</span>
                        </span>
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-md shrink-0 ${
                            isOffline
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {isOffline ? 'недоступна' : 'готова'}
                        </span>
                      </div>
                    )
                  )}
                </div>
              )}

              {filteredAssets.length > ASSETS_PAGE && (
                <PaginationBar
                  page={safeAssetPage}
                  pageSize={ASSETS_PAGE}
                  total={filteredAssets.length}
                  onPageChange={setAssetPage}
                />
              )}
            </div>
          )}

          {tab === 'runs' &&
            (runs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                Прогонов пока не было. Запустите первый – кнопка «Тест скорости» вверху карточки.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                <div className="hidden md:grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)_96px_96px_120px_56px] gap-3 px-4 py-2.5 text-xs text-slate-500 bg-slate-50">
                  <span>№</span>
                  <span>Модель</span>
                  <span>Нагрузка</span>
                  <span className="text-right inline-flex items-center justify-end gap-1">
                    TTFT p50 <Hint>Время до первого токена</Hint>
                  </span>
                  <span className="text-right inline-flex items-center justify-end gap-1">
                    TPOT p50 <Hint>Задержка следующего токена</Hint>
                  </span>
                  <span>Статус</span>
                  <span className="text-right">Время</span>
                </div>
                {pagedRuns.map((r) => (
                  <div
                    key={r.id}
                    className="grid grid-cols-2 md:grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)_96px_96px_120px_56px] gap-x-3 gap-y-1 px-4 py-3 text-sm items-center"
                  >
                    <span className="font-semibold text-slate-500 tabular-nums">№ {r.id}</span>
                    <span className="flex items-center gap-2 min-w-0 font-medium text-slate-900">
                      <ModelLogo name={r.model} size={18} />
                      <span className="truncate">{r.model}</span>
                    </span>
                    <span className="text-slate-600 truncate">{r.load}</span>
                    <span className="md:text-right tabular-nums text-slate-900">
                      {r.ttft != null ? `${r.ttft} мс` : '–'}
                    </span>
                    <span className="md:text-right tabular-nums text-slate-900">
                      {r.tpot != null ? `${String(r.tpot).replace('.', ',')} мс` : '–'}
                    </span>
                    <span>
                      {r.status === 'done' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                          <Icon icon="solar:check-circle-linear" className="text-sm" /> Готово
                        </span>
                      ) : (
                        <span
                          title={r.note}
                          className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-rose-50 text-rose-700"
                        >
                          <Icon icon="solar:danger-triangle-linear" className="text-sm" /> Ошибка
                        </span>
                      )}
                    </span>
                    <span className="md:text-right text-slate-500 tabular-nums">{r.at}</span>
                  </div>
                ))}
                {runs.length > RUNS_PAGE && (
                  <div className="px-4 py-2.5">
                    <PaginationBar
                      page={safeRunsPage}
                      pageSize={RUNS_PAGE}
                      total={runs.length}
                      onPageChange={setRunsPage}
                    />
                  </div>
                )}
              </div>
            ))}

          {tab === 'logs' && (
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
              {logs.slice(-4).map((line, idx) => {
                const e = parseLogEntry(line);
                return (
                  <div
                    key={idx}
                    className="px-4 py-2.5 flex items-baseline gap-3 text-[13px] leading-relaxed"
                  >
                    <span
                      className={`size-2 rounded-full shrink-0 translate-y-[-1px] ${
                        e.tone === 'ok'
                          ? 'bg-emerald-500'
                          : e.tone === 'warn'
                            ? 'bg-amber-500'
                            : 'bg-sky-500'
                      }`}
                    />
                    <span className="font-mono text-xs text-slate-400 shrink-0 tabular-nums">
                      {e.time}
                    </span>
                    <span className="text-slate-700 min-w-0 break-words">
                      <FormattedLogBody text={e.body} />
                    </span>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={onOpenLogs}
                className="w-full px-4 py-2.5 text-sm font-medium text-sky-700 hover:bg-slate-50 text-left inline-flex items-center gap-1.5"
              >
                Весь журнал
                <Icon icon="solar:alt-arrow-right-linear" className="text-sm" />
              </button>
            </div>
          )}

          {/* Действия */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                className="h-9 px-3 text-sm rounded-lg gap-1.5 bg-white"
                disabled={isOffline || isWaiting}
                onClick={onToggleJobs}
              >
                <Icon
                  icon={isRunning ? 'solar:pause-circle-linear' : 'solar:play-circle-linear'}
                  className="text-base"
                />
                {isRunning ? 'Поставить на паузу' : 'Принимать заявки'}
              </Button>
              <Button
                variant="outline"
                className="h-9 px-3 text-sm rounded-lg gap-1.5 bg-white"
                onClick={onOpenImages}
              >
                <Icon icon="solar:box-minimalistic-linear" className="text-base" />
                Сменить образы
              </Button>
            </div>
            {canDelete && (
              <Button
                variant="ghost"
                className="h-9 px-3 text-sm rounded-lg gap-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                onClick={onRequestDelete}
              >
                <Icon icon="solar:trash-bin-trash-linear" className="text-base" />
                Удалить стенд
              </Button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
