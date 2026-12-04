// Раздел «Сервис» (только администратор):
// 1. Очередь и квоты — лимиты заявок на пользователя, приоритет админов, таймаут прогона; живая очередь и загрузка по людям.
// 2. Автоимпорт — расписание источников (gpu-specs, Hugging Face, MLPerf), запуск вручную, отчёт «что изменилось» с подтверждением.
// 3. Оповещения — пороги (стенд офлайн, агент молчит, заявка ждёт, данные устарели), получатели и каналы; текущие проблемы.
// 4. Журнал действий — кто, когда и что поменял; фильтры, поиск, выгрузка CSV.
import { useMemo, useState } from 'react';
import { Popover } from 'radix-ui';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '../components/Switch';
import { Hint } from '../components/Hint';
import { PaginationBar } from '../components/PaginationBar';
import { useMockup } from '../store/MockupContext';
import { AUDIT_AREAS, WEEKDAYS, scheduleLabel, nextRunLabel } from '../data/service';
import { go } from '../useHashRoute';

const TABS = [
  { id: 'queue', label: 'Очередь и квоты', icon: 'solar:stopwatch-linear' },
  { id: 'imports', label: 'Автоимпорт', icon: 'solar:refresh-linear' },
  { id: 'alerts', label: 'Оповещения', icon: 'solar:bell-linear' },
  { id: 'audit', label: 'Журнал действий', icon: 'solar:history-linear' },
];

const AREA_STYLE = {
  Каталог: 'bg-sky-50 text-sky-800',
  Стенды: 'bg-emerald-50 text-emerald-800',
  Очередь: 'bg-amber-50 text-amber-800',
  Импорт: 'bg-violet-50 text-violet-800',
  Настройки: 'bg-slate-100 text-slate-700',
  Пользователи: 'bg-rose-50 text-rose-800',
  Сервис: 'bg-slate-900 text-white',
};

function nowStr() {
  const d = new Date();
  return `${d.toLocaleDateString('ru-RU')} ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

function Card({ title, sub, actions, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col gap-4 min-w-0">
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-1.5">
            {title}
            {sub && <Hint>{sub}</Hint>}
          </h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

function NumberRow({ id, label, hint, value, unit, onChange, min = 0 }) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm text-slate-800 inline-flex items-center gap-1.5">
        {label}
        {hint && <Hint>{hint}</Hint>}
      </span>
      <span className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          min={min}
          value={value}
          onChange={(e) => onChange(Math.max(min, Number(e.target.value) || 0))}
          className="h-9 w-24 rounded-lg text-right tabular-nums"
        />
        <span className="text-[13px] text-slate-500 w-16">{unit}</span>
      </span>
    </label>
  );
}

function SwitchRow({ label, text, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm text-slate-800 inline-flex items-center gap-1.5">
        {label}
        {text && <Hint>{text}</Hint>}
      </span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

// ---------- 1. Очередь и квоты ----------
function QueueTab() {
  const { serviceSettings, updateServiceSection, standRequests, users, stands } = useMockup();
  const [draft, setDraft] = useState(serviceSettings.queue);
  const dirty = JSON.stringify(draft) !== JSON.stringify(serviceSettings.queue);
  const set = (k) => (v) => setDraft((d) => ({ ...d, [k]: v }));
  const [peopleQ, setPeopleQ] = useState('');
  const [peoplePage, setPeoplePage] = useState(1);
  const PEOPLE_PAGE = 5;

  const active = standRequests.filter((r) => r.status === 'queued' || r.status === 'running');
  const adminNames = users.filter((u) => u.role === 'ADMIN').map((u) => u.name);
  const ordered = [...active].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'running' ? -1 : 1;
    if (serviceSettings.queue.adminPriority) {
      const pa = adminNames.includes(a.author) ? 0 : 1;
      const pb = adminNames.includes(b.author) ? 0 : 1;
      if (pa !== pb) return pa - pb;
    }
    return a.id - b.id;
  });
  const usage = users
    .filter((u) => u.status === 'active')
    .map((u) => ({
      ...u,
      active: active.filter((r) => r.author === u.name).length,
      today: standRequests.filter(
        (r) => r.author === u.name && String(r.created).startsWith('02.12')
      ).length,
    }))
    .sort((a, b) => b.active - a.active || b.today - a.today);
  const pq = peopleQ.trim().toLowerCase();
  const usageFiltered = usage.filter(
    (u) => !pq || `${u.name} ${u.department || ''}`.toLowerCase().includes(pq)
  );
  const safePeoplePage = Math.min(
    peoplePage,
    Math.max(1, Math.ceil(usageFiltered.length / PEOPLE_PAGE))
  );
  const usageShown = usageFiltered.slice(
    (safePeoplePage - 1) * PEOPLE_PAGE,
    safePeoplePage * PEOPLE_PAGE
  );
  const freeStands = stands.filter((s) => s.status === 'active' && s.acceptingJobs).length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4">
      <Card
        title="Правила очереди"
        sub="Ограничивают, чтобы один человек не занял стенды на весь день."
        actions={
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="h-9 rounded-lg"
              disabled={!dirty}
              onClick={() => setDraft(serviceSettings.queue)}
            >
              Сбросить
            </Button>
            <Button
              className="h-9 rounded-lg"
              disabled={!dirty}
              onClick={() => updateServiceSection('queue', draft, 'Изменил правила очереди')}
            >
              Сохранить
            </Button>
          </div>
        }
      >
        <div className="divide-y divide-slate-100">
          <NumberRow
            id="q-active"
            label="Заявок в работе на человека"
            value={draft.maxActivePerUser}
            unit="шт."
            min={1}
            onChange={set('maxActivePerUser')}
            hint="В очереди и выполняются одновременно. Новую заявку сверх лимита создать нельзя — человек увидит причину."
          />
          <NumberRow
            id="q-day"
            label="Заявок в сутки на человека"
            value={draft.maxPerDay}
            unit="шт."
            min={1}
            onChange={set('maxPerDay')}
          />
          <NumberRow
            id="q-timeout"
            label="Таймаут одного прогона"
            value={draft.runTimeoutMin}
            unit="мин"
            min={1}
            onChange={set('runTimeoutMin')}
            hint="RUN_TIMEOUT агента. Прогон дольше — ошибка «таймаут» и повтор, если он включён."
          />
          <NumberRow
            id="q-retry"
            label="Повторов при таймауте"
            value={draft.autoRetry}
            unit="раз"
            onChange={set('autoRetry')}
          />
          <SwitchRow
            label="Администраторы без лимита"
            text="Квоты не действуют на роль Admin"
            checked={draft.adminBypass}
            onChange={set('adminBypass')}
          />
          <SwitchRow
            label="Приоритет администраторов"
            text="Их заявки встают в начало очереди"
            checked={draft.adminPriority}
            onChange={set('adminPriority')}
          />
        </div>
      </Card>

      <div className="flex flex-col gap-4 min-w-0">
        <Card
          title={`Очередь сейчас · ${active.length}`}
          sub={`Свободных стендов: ${freeStands}. Порядок — как их заберут агенты.`}
          actions={
            <Button
              variant="outline"
              className="h-9 rounded-lg bg-white"
              onClick={() => go('tests/requests')}
            >
              Все заявки
            </Button>
          }
        >
          {ordered.length === 0 ? (
            <p className="text-sm text-slate-500">Очередь пуста.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-slate-100">
              {ordered.map((r, i) => (
                <li key={r.id} className="py-2.5 flex items-center gap-3 text-sm">
                  <span className="size-6 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold grid place-items-center tabular-nums">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900 truncate">
                      № {r.id} · {r.target}
                    </span>
                    <span className="block text-[13px] text-slate-500">
                      {r.author}
                      {adminNames.includes(r.author) && serviceSettings.queue.adminPriority
                        ? ' · приоритет'
                        : ''}
                    </span>
                  </span>
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                      r.status === 'running'
                        ? 'bg-sky-50 text-sky-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {r.status === 'running' ? 'выполняется' : 'ждёт'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card
          title="Загрузка по людям"
          sub="Заявки в работе из лимита и сколько создано сегодня. Красная полоса — человек упёрся в лимит."
          actions={
            <div className="relative w-56">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <Input
                value={peopleQ}
                onChange={(e) => {
                  setPeopleQ(e.target.value);
                  setPeoplePage(1);
                }}
                placeholder="Сотрудник или отдел…"
                className="pl-9 h-9 rounded-lg bg-white"
              />
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            {usageShown.length === 0 && (
              <p className="text-sm text-slate-500">Никого не найдено.</p>
            )}
            {usageShown.map((u) => {
              const bypass = u.role === 'ADMIN' && serviceSettings.queue.adminBypass;
              const pct = Math.min(
                100,
                Math.round((u.active / serviceSettings.queue.maxActivePerUser) * 100)
              );
              return (
                <div key={u.id} className="flex items-center gap-3 text-sm">
                  <span className="w-44 truncate text-slate-800">{u.name}</span>
                  <span className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <span
                      className={`block h-full rounded-full ${pct >= 100 && !bypass ? 'bg-rose-500' : 'bg-sky-500'}`}
                      style={{ width: `${bypass ? 0 : pct}%` }}
                    />
                  </span>
                  <span className="w-40 text-right text-[13px] text-slate-500 tabular-nums">
                    {bypass
                      ? 'без лимита'
                      : `${u.active} / ${serviceSettings.queue.maxActivePerUser} · ${u.today} сегодня`}
                  </span>
                </div>
              );
            })}
          </div>
          {usageFiltered.length > PEOPLE_PAGE && (
            <PaginationBar
              page={safePeoplePage}
              pageSize={PEOPLE_PAGE}
              total={usageFiltered.length}
              onPageChange={setPeoplePage}
            />
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------- 2. Автоимпорт ----------
const CATALOG_LIST = { GPU: 'gpus', Модели: 'models' };
const SIMULATED_RUNS = {
  'gpu-specs': {
    added: 0,
    changed: 1,
    skipped: 3,
    changes: [
      {
        name: 'L40S',
        kind: 'changed',
        text: 'источник: добавлена цитата из product brief',
        patch: { source: 'gpu-specs · 04.12.2026' },
      },
    ],
  },
  huggingface: {
    added: 1,
    changed: 0,
    skipped: 1,
    changes: [
      {
        name: 'Qwen3-235B-A22B',
        kind: 'new',
        text: 'новая модель · 94 слоя · KV 4 · контекст 131 072',
        item: {
          family: 'Qwen',
          n: '235',
          nAct: '22',
          layers: 94,
          kvHeads: 4,
          headDim: 128,
          context: '131 072',
          precisions: 'BF16, FP8',
          hfId: 'Qwen/Qwen3-235B-A22B',
          source: 'Hugging Face · 04.12.2026',
        },
      },
    ],
  },
  mlperf: { added: 0, changed: 0, skipped: 0, changes: [] },
};

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const MINUTES = ['00', '15', '30', '45'];

// Выбор расписания: режим, дни недели и время. Изменения применяются по «Сохранить».
function SchedulePicker({ src, onSave }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(src.schedule);
  const modes = [
    { id: 'days', label: 'По дням' },
    { id: 'manual', label: 'Вручную' },
    ...(src.releaseAware ? [{ id: 'release', label: 'При релизе' }] : []),
  ];
  const presets = [
    { label: 'Каждый день', days: [0, 1, 2, 3, 4, 5, 6] },
    { label: 'Будни', days: [0, 1, 2, 3, 4] },
    { label: 'Раз в неделю', days: [0] },
  ];
  const next = nextRunLabel(draft);
  const invalid = draft.mode === 'days' && (!draft.days.length || !draft.time);

  function toggleDay(d) {
    const days = draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d];
    setDraft({ ...draft, days });
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setDraft(src.schedule);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm inline-flex items-center gap-2 hover:bg-slate-50 data-[state=open]:border-sky-400"
          aria-label={`Расписание ${src.title}: ${scheduleLabel(src.schedule)}`}
        >
          <Icon icon="solar:calendar-linear" className="text-base text-slate-500" />
          <span className="max-w-[150px] truncate tabular-nums">{scheduleLabel(src.schedule)}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="z-50 w-[300px] rounded-xl border border-slate-200 bg-white p-4 shadow-lg flex flex-col gap-4"
        >
          <div
            className="grid gap-1 p-1 rounded-lg bg-slate-100"
            style={{ gridTemplateColumns: `repeat(${modes.length}, 1fr)` }}
          >
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={draft.mode === m.id}
                onClick={() => setDraft({ ...draft, mode: m.id })}
                className={`h-8 px-1 rounded-md text-[13px] font-medium whitespace-nowrap ${
                  draft.mode === m.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {draft.mode === 'days' && (
            <>
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((w, d) => {
                    const on = draft.days.includes(d);
                    return (
                      <button
                        key={w}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleDay(d)}
                        className={`h-9 rounded-lg text-[13px] font-medium capitalize ${
                          on
                            ? 'bg-sky-600 text-white'
                            : d > 4
                              ? 'bg-slate-50 text-slate-400 hover:bg-slate-100'
                              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setDraft({ ...draft, days: p.days })}
                      className="text-xs px-2 py-1 rounded-md text-sky-700 hover:bg-sky-50"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm text-slate-700">
                Время запуска
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <select
                    value={draft.time.split(':')[0]}
                    onChange={(e) =>
                      setDraft({ ...draft, time: `${e.target.value}:${draft.time.split(':')[1]}` })
                    }
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm"
                    aria-label="Часы"
                  >
                    {HOURS.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                  :
                  <select
                    value={draft.time.split(':')[1]}
                    onChange={(e) =>
                      setDraft({ ...draft, time: `${draft.time.split(':')[0]}:${e.target.value}` })
                    }
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm"
                    aria-label="Минуты"
                  >
                    {MINUTES.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </span>
              </div>
            </>
          )}

          <div className="text-[13px] leading-snug text-slate-500 flex items-start gap-1.5">
            <Icon icon="solar:clock-circle-linear" className="mt-0.5 shrink-0" />
            {draft.mode === 'manual' && 'Только по кнопке «Запустить»'}
            {draft.mode === 'release' &&
              'Результаты MLPerf выходят релизами (v5.0, v5.1…) пару раз в год. Каждый день проверяем, не вышел ли новый, — и сразу импортируем'}
            {draft.mode === 'days' &&
              (invalid ? 'Выберите хотя бы один день' : `Следующий запуск: ${next}`)}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" className="h-8 rounded-lg" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button
              className="h-8 rounded-lg"
              disabled={invalid}
              onClick={() => {
                onSave(draft);
                setOpen(false);
              }}
            >
              Сохранить
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ImportsTab() {
  const { serviceSettings, updateImportSource, pushNotification, logAction, setCatalogData } =
    useMockup();
  const [running, setRunning] = useState(null);
  const [openId, setOpenId] = useState('gpu-specs');

  // Применить изменения импорта к каталогу: новые записи добавить, у существующих поменять поля
  function applyToCatalog(src, list) {
    const key = CATALOG_LIST[src.target];
    if (!key || !list.length) return;
    setCatalogData((prev) => {
      let rows = prev[key];
      for (const c of list) {
        if (c.item && !rows.some((x) => x.name === c.name))
          rows = [...rows, { name: c.name, ...c.item }];
        if (c.patch) rows = rows.map((x) => (x.name === c.name ? { ...x, ...c.patch } : x));
      }
      return { ...prev, [key]: rows };
    });
    toast.success(
      list.length === 1
        ? `${list[0].name}: применено в каталоге`
        : `Применено в каталоге: ${list.length}`,
      { action: { label: 'Открыть', onClick: () => go('catalog') } }
    );
  }

  // accept: true — применить, false — отклонить. Строки остаются в списке со статусом.
  function resolve(src, list, accept) {
    if (accept) applyToCatalog(src, list);
    updateImportSource(
      src.id,
      {
        changes: src.changes.map((c) =>
          list.includes(c) ? { ...c, status: accept ? 'applied' : 'rejected' } : c
        ),
      },
      `${accept ? 'Применил' : 'Отклонил'} изменения импорта: ${list.map((c) => c.name).join(', ')}`
    );
  }

  function runNow(src) {
    setRunning(src.id);
    setTimeout(() => {
      const r = SIMULATED_RUNS[src.id] || { added: 0, changed: 0, skipped: 0, changes: [] };
      // С «Применять сразу» полные записи сразу уходят в каталог, неполные — всё равно нет
      const auto = src.autoApply ? r.changes.filter((c) => c.kind !== 'skipped') : [];
      if (auto.length) applyToCatalog(src, auto);
      updateImportSource(src.id, {
        lastRun: nowStr(),
        lastResult: { added: r.added, changed: r.changed, skipped: r.skipped, status: 'ok' },
        changes: r.changes.map((c) => (auto.includes(c) ? { ...c, status: 'applied' } : c)),
      });
      logAction(
        'Импорт',
        'Запустил импорт вручную',
        `${src.title} → ${src.target}`,
        `новых ${r.added}, изменено ${r.changed}, пропущено ${r.skipped}`
      );
      pushNotification({
        title: `Импорт ${src.title} выполнен`,
        body:
          r.added || r.changed
            ? `Новых: ${r.added}, изменено: ${r.changed}${src.autoApply ? ' — применено' : ' — проверьте и примените'}`
            : 'Изменений нет',
        kind: r.added || r.changed ? 'info' : 'success',
        href: 'service/imports',
      });
      setRunning(null);
      setOpenId(src.id);
    }, 1200);
  }

  return (
    <div className="flex flex-col gap-3">
      {serviceSettings.imports.map((src) => {
        const pending = src.changes.filter((c) => c.kind !== 'skipped' && !c.status);
        const open = openId === src.id;
        return (
          <section key={src.id} className="rounded-2xl border border-slate-200 bg-white">
            <div className="p-5 flex flex-wrap items-center gap-4">
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{src.title}</span>
                  <span className="text-xs text-slate-500">→ {src.target}</span>
                  <Hint>
                    {src.url}. Новые и изменённые записи ждут подтверждения, если не включено
                    «Применять сразу». Неполные записи не применяются никогда.
                  </Hint>
                  {pending.length > 0 && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-800">
                      ждут проверки: {pending.length}
                    </span>
                  )}
                </div>
                <div className="text-[13px] text-slate-500 mt-1 tabular-nums">
                  {src.lastRun} · +{src.lastResult.added} · изм. {src.lastResult.changed}
                  {src.enabled && nextRunLabel(src.schedule) && (
                    <> · след. {nextRunLabel(src.schedule)}</>
                  )}
                </div>
              </div>
              <SchedulePicker
                src={src}
                onSave={(schedule) =>
                  updateImportSource(src.id, { schedule }, `Расписание: ${scheduleLabel(schedule)}`)
                }
              />
              <span
                className="inline-flex items-center"
                title={src.enabled ? 'Источник включён' : 'Источник выключен'}
              >
                <Switch
                  checked={src.enabled}
                  onChange={(v) =>
                    updateImportSource(
                      src.id,
                      { enabled: v },
                      v ? 'Включил источник' : 'Выключил источник'
                    )
                  }
                  label={`Источник ${src.title}`}
                />
              </span>
              <Button
                variant="outline"
                className="h-9 rounded-lg gap-1.5 bg-white"
                disabled={running === src.id || !src.enabled}
                onClick={() => runNow(src)}
              >
                <Icon
                  icon="solar:refresh-linear"
                  className={running === src.id ? 'animate-spin' : ''}
                />
                {running === src.id ? 'Проверяем…' : 'Запустить'}
              </Button>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : src.id)}
                aria-expanded={open}
                className="size-9 rounded-lg border border-slate-200 grid place-items-center text-slate-600 hover:bg-slate-50"
                aria-label="Что изменилось"
              >
                <Icon
                  icon="solar:alt-arrow-down-linear"
                  className={`transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
            {open && (
              <div className="border-t border-slate-100 bg-slate-50/60 rounded-b-2xl px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-medium text-slate-900">Что изменилось</span>
                  <span className="inline-flex items-center gap-4 text-sm text-slate-700">
                    {pending.length > 1 && (
                      <Button
                        variant="outline"
                        className="h-8 px-3 text-sm rounded-lg bg-white"
                        onClick={() => resolve(src, pending, true)}
                      >
                        Применить все · {pending.length}
                      </Button>
                    )}
                    <span className="inline-flex items-center gap-2">
                      Применять сразу
                      <Switch
                        checked={src.autoApply}
                        onChange={(v) => {
                          updateImportSource(
                            src.id,
                            {
                              autoApply: v,
                              // включили — то, что ждало проверки, применяем сразу
                              ...(v && pending.length
                                ? {
                                    changes: src.changes.map((c) =>
                                      pending.includes(c) ? { ...c, status: 'applied' } : c
                                    ),
                                  }
                                : {}),
                            },
                            v ? 'Включил автоприменение' : 'Выключил автоприменение'
                          );
                          if (v) applyToCatalog(src, pending);
                        }}
                        label={`Применять сразу ${src.title}`}
                      />
                    </span>
                  </span>
                </div>
                {src.changes.length === 0 ? (
                  <p className="text-sm text-slate-500">Изменений нет.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-slate-200/70">
                    {src.changes.map((c) => (
                      <li
                        key={c.name + c.text}
                        className={`py-2.5 flex flex-wrap items-center gap-3 text-sm ${
                          c.status === 'rejected' ? 'opacity-50' : ''
                        }`}
                      >
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                            c.kind === 'new'
                              ? 'bg-emerald-50 text-emerald-700'
                              : c.kind === 'changed'
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.kind === 'new'
                            ? 'новая'
                            : c.kind === 'changed'
                              ? 'изменение'
                              : 'пропущена'}
                        </span>
                        <span className="font-medium text-slate-900">{c.name}</span>
                        <span className="text-slate-600 flex-1 min-w-[200px]">{c.text}</span>
                        {c.status === 'applied' && (
                          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-emerald-700">
                            <Icon icon="solar:check-circle-linear" className="text-base" />в
                            каталоге
                          </span>
                        )}
                        {c.status === 'rejected' && (
                          <span className="text-[13px] text-slate-500">отклонено</span>
                        )}
                        {c.kind !== 'skipped' && !c.status && (
                          <span className="flex gap-1.5">
                            <Button
                              className="h-8 px-3 text-sm rounded-lg"
                              onClick={() => resolve(src, [c], true)}
                            >
                              Применить
                            </Button>
                            <Button
                              variant="ghost"
                              className="h-8 px-3 text-sm rounded-lg"
                              onClick={() => resolve(src, [c], false)}
                            >
                              Отклонить
                            </Button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------- 3. Оповещения ----------
function parseRuDate(str = '') {
  const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(str);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
}

function AlertsTab() {
  const {
    serviceSettings,
    updateServiceSection,
    stands,
    standRequests,
    catalogData,
    pushNotification,
  } = useMockup();
  const [draft, setDraft] = useState(serviceSettings.alerts);
  const dirty = JSON.stringify(draft) !== JSON.stringify(serviceSettings.alerts);
  const set = (k) => (v) => setDraft((d) => ({ ...d, [k]: v }));

  const problems = useMemo(() => {
    const list = [];
    for (const s of stands) {
      if (s.status === 'offline') {
        list.push({
          level: 'critical',
          title: `Стенд офлайн: ${s.name}`,
          text: `Последний опрос ${s.lastPoll}`,
          href: 'stands',
        });
      } else if (s.status === 'connecting') {
        list.push({
          level: 'warn',
          title: `Агент не вышел на связь: ${s.name}`,
          text: `Ждём первый опрос ${s.agentId}`,
          href: 'stands',
        });
      }
    }
    const queued = standRequests.filter((r) => r.status === 'queued');
    if (queued.length && !stands.some((s) => s.status === 'active' && s.acceptingJobs)) {
      list.push({
        level: 'critical',
        title: `${queued.length} заявок ждут, свободных стендов нет`,
        text: 'Включите стенд или подключите новый',
        href: 'stands',
      });
    }
    const now = new Date(2026, 11, 4);
    const stale = (catalogData.gpus || []).filter((g) => {
      const d = parseRuDate(g.source);
      return d && (now - d) / 86400000 > serviceSettings.alerts.staleDataDays;
    });
    if (stale.length) {
      list.push({
        level: 'warn',
        title: `Устарели цены: ${stale.length} GPU`,
        text: stale.map((g) => g.name).join(', '),
        href: 'catalog',
      });
    }
    return list;
  }, [stands, standRequests, catalogData, serviceSettings]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
      <Card
        title="Пороги и получатели"
        sub="Когда и кому сообщать о проблемах."
        actions={
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="h-9 rounded-lg"
              disabled={!dirty}
              onClick={() => setDraft(serviceSettings.alerts)}
            >
              Сбросить
            </Button>
            <Button
              className="h-9 rounded-lg"
              disabled={!dirty}
              onClick={() => updateServiceSection('alerts', draft, 'Изменил оповещения')}
            >
              Сохранить
            </Button>
          </div>
        }
      >
        <div className="divide-y divide-slate-100">
          <NumberRow
            id="al-off"
            label="Стенд офлайн дольше"
            value={draft.standOfflineMin}
            unit="мин"
            min={1}
            onChange={set('standOfflineMin')}
          />
          <NumberRow
            id="al-agent"
            label="Агент молчит дольше"
            value={draft.agentSilentMin}
            unit="мин"
            min={1}
            onChange={set('agentSilentMin')}
            hint="Агент опрашивает API каждые 10 с. Тишина дольше порога — повод проверить сеть или контейнер."
          />
          <NumberRow
            id="al-queue"
            label="Заявка ждёт в очереди дольше"
            value={draft.queueWaitMin}
            unit="мин"
            min={1}
            onChange={set('queueWaitMin')}
          />
          <NumberRow
            id="al-stale"
            label="Цены и характеристики старше"
            value={draft.staleDataDays}
            unit="дней"
            min={1}
            onChange={set('staleDataDays')}
          />
          <div className="flex items-center justify-between gap-4 py-3">
            <span className="text-sm text-slate-800">Кому</span>
            <select
              value={draft.recipients}
              onChange={(e) => set('recipients')(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
              aria-label="Кому отправлять"
            >
              <option value="admins">Администраторам</option>
              <option value="all">Всем, у кого заявки на этом стенде</option>
            </select>
          </div>
          {[
            ['inApp', 'В интерфейсе', 'колокольчик и уведомление браузера'],
            ['email', 'Почта', 'нужен SMTP на стороне сервиса'],
          ].map(([k, label, text]) => (
            <SwitchRow
              key={k}
              label={label}
              text={text}
              checked={draft.channels[k]}
              onChange={(v) => setDraft((d) => ({ ...d, channels: { ...d.channels, [k]: v } }))}
            />
          ))}
        </div>
        <Button
          variant="outline"
          className="h-9 rounded-lg bg-white self-start gap-1.5"
          onClick={() =>
            pushNotification({
              title: 'Тестовое оповещение',
              body: 'Так будет выглядеть сообщение о проблеме стенда',
              kind: 'info',
            })
          }
        >
          <Icon icon="solar:bell-linear" />
          Отправить тестовое
        </Button>
      </Card>

      <Card
        title={`Проблемы сейчас · ${problems.length}`}
        sub="Пересчитываются по текущему состоянию стендов, очереди и каталога."
      >
        {problems.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-700">
            <Icon icon="solar:check-circle-linear" className="text-lg" />
            Всё в порядке
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {problems.map((p) => (
              <li
                key={p.title}
                className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${
                  p.level === 'critical'
                    ? 'border-rose-200 bg-rose-50/60'
                    : 'border-amber-200 bg-amber-50/60'
                }`}
              >
                <Icon
                  icon="solar:danger-triangle-linear"
                  className={`text-lg shrink-0 mt-0.5 ${p.level === 'critical' ? 'text-rose-600' : 'text-amber-600'}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{p.title}</span>
                  <span className="block text-[13px] text-slate-600 truncate">{p.text}</span>
                </span>
                <Button
                  variant="outline"
                  className="h-8 px-3 text-sm rounded-lg bg-white"
                  onClick={() => go(p.href)}
                >
                  Открыть
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ---------- 4. Журнал действий ----------
function downloadCsv(rows) {
  const head = ['Время', 'Кто', 'Раздел', 'Действие', 'Объект', 'Подробности'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [head, ...rows.map((r) => [r.at, r.user, r.area, r.action, r.target, r.details])]
    .map((r) => r.map(esc).join(';'))
    .join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'audit-log.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function AuditTab() {
  const { auditLog } = useMockup();
  const [area, setArea] = useState('all');
  const [who, setWho] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const people = [...new Set(auditLog.map((r) => r.user))];
  const ql = q.trim().toLowerCase();
  const rows = auditLog.filter(
    (r) =>
      (area === 'all' || r.area === area) &&
      (who === 'all' || r.user === who) &&
      (!ql || `${r.action} ${r.target} ${r.details || ''}`.toLowerCase().includes(ql))
  );
  const safe = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
  const shown = rows.slice((safe - 1) * pageSize, safe * pageSize);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Icon
            icon="solar:magnifer-linear"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Поиск по действию или объекту…"
            className="pl-9 h-10 rounded-lg bg-white"
          />
        </div>
        <select
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
          aria-label="Раздел"
        >
          <option value="all">Все разделы</option>
          {AUDIT_AREAS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select
          value={who}
          onChange={(e) => {
            setWho(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
          aria-label="Кто"
        >
          <option value="all">Все сотрудники</option>
          {people.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          className="h-10 rounded-lg gap-1.5 bg-white ml-auto"
          onClick={() => downloadCsv(rows)}
        >
          <Icon icon="solar:download-minimalistic-linear" />
          CSV · {rows.length}
        </Button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[140px_170px_120px_minmax(0,1fr)] gap-4 px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-200">
            <span>Когда</span>
            <span>Кто</span>
            <span>Раздел</span>
            <span>Что сделал</span>
          </div>
          {shown.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">Записей не найдено</div>
          ) : (
            shown.map((r) => (
              <div
                key={r.id}
                className="grid grid-cols-[140px_170px_120px_minmax(0,1fr)] gap-4 px-5 py-3 text-sm border-b border-slate-100 last:border-0 items-start"
              >
                <span className="text-slate-500 tabular-nums">{r.at}</span>
                <span className="text-slate-900 truncate">{r.user}</span>
                <span>
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded-md ${AREA_STYLE[r.area] || 'bg-slate-100 text-slate-700'}`}
                  >
                    {r.area}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="text-slate-900">{r.action}</span>
                  {r.target && <span className="text-slate-900 font-medium"> · {r.target}</span>}
                  {r.details && (
                    <span className="block text-[13px] text-slate-500">{r.details}</span>
                  )}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
      <PaginationBar
        page={safe}
        pageSize={pageSize}
        total={rows.length}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizes={[10, 25, 50]}
      />
    </div>
  );
}

export default function ServiceScreen({ param }) {
  const { can } = useMockup();
  const [tab, setTab] = useState(TABS.some((t) => t.id === param) ? param : 'queue');

  if (!can('service.manage')) {
    return (
      <div className="max-w-md mx-auto my-16 text-center flex flex-col items-center gap-2">
        <Icon icon="solar:lock-keyhole-linear" className="text-3xl text-slate-400" />
        <div className="font-semibold text-slate-900">Раздел для администраторов</div>
        <p className="text-sm text-slate-500">
          Квоты, автоимпорт и журнал действий настраивает администратор сервиса.
        </p>
      </div>
    );
  }

  return (
    <div className="mockup-fade-up flex flex-col gap-5">
      <h1 className="text-[22px] font-bold tracking-tight text-slate-900">Сервис</h1>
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
          </button>
        ))}
      </div>
      {tab === 'queue' && <QueueTab />}
      {tab === 'imports' && <ImportsTab />}
      {tab === 'alerts' && <AlertsTab />}
      {tab === 'audit' && <AuditTab />}
    </div>
  );
}
