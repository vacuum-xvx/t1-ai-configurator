// Центральное реактивное хранилище интерактивного макета:
// - Авторизация (вход/выход, роли ADMIN / USER, проверка блокировки, матрица прав)
// - Уведомления (колокольчик с непрочитанными + всплывающие тосты Sonner + браузерные пуши)
// - Каталог (модели, GPU, платформы, сборки — обновляется при ручной правке и при синхронизации с API)
// - Активный расчёт, результаты, пользовательские варианты из ползунков и выбор для сравнения A/B
// - Очередь заявок на стенд и журнал тестов
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { hasPermission, initialUsers, ROLES } from '../data/permissions';
import { initialCatalog } from '../data/catalog';
import { candidates as defaultCandidates, rejected as defaultRejected } from '../data/result';
import { initialRequests, initialTestsCatalog, testCardsById } from '../data/tests';
import { initialAuditLog, initialServiceSettings, initialSubscriptions } from '../data/service';
import { rankStands } from '../screens/stands/routing';
import { initialEngineImages, initialRegistries, initialStands } from '../data/stands';
import { costs as initialCosts, initialFormulas } from '../data/settings';
import { computeVariant, findPlatformForGpu } from '../engine';
import { allowNotify, notify as browserNotify } from '../notify';
import { go } from '../useHashRoute';

const MockupContext = createContext(null);

function timeNow() {
  return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function dateTimeNow() {
  const now = new Date();
  return `${now.toLocaleDateString('ru-RU')} ${timeNow()}`;
}

// Что можно отмечать звёздочкой: записи каталога (по имени) и тесты скорости (по id)
const EMPTY_FAVORITES = { models: [], gpus: [], platforms: [], builds: [], tests: [] };

export function MockupProvider({ children }) {
  // --- Пользователи и сессия ---
  const [users, setUsers] = useState(initialUsers);
  // По умолчанию открываем экран входа? Сделаем стартовую сессию null ИЛИ позволим войти за 1 клик!
  // Пользователь попросил «добавить вход (роли админ и юзер)» — покажем стильный экран входа при первом открытии,
  // а также кнопку смены роли / выхода в сайдбаре.
  const [currentUser, setCurrentUser] = useState(null);
  const currentUserRef = useRef(null);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // --- Сервис: журнал действий, настройки очереди / импорта / оповещений, подписки ---
  const [auditLog, setAuditLog] = useState(initialAuditLog);
  const [serviceSettings, setServiceSettings] = useState(initialServiceSettings);
  const [subscriptions, setSubscriptions] = useState(initialSubscriptions);

  // Запись в журнал: кто (текущий пользователь), где, что сделал и с чем
  const logAction = useCallback((area, action, target = '', details = '') => {
    setAuditLog((prev) => [
      {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        at: dateTimeNow(),
        user: currentUserRef.current?.name || 'Система',
        area,
        action,
        target,
        details,
      },
      ...prev,
    ]);
  }, []);

  const can = useCallback(
    (permission) => hasPermission(currentUser?.role, permission),
    [currentUser]
  );

  // --- Центр уведомлений ---
  const [notifications, setNotifications] = useState([
    {
      id: 'n-init-1',
      title: 'Тест № 27 готов',
      body: 'Llama 3.3 70B · MetaX C500',
      time: '13:31',
      kind: 'success',
      href: 'tests/27',
      read: false,
    },
    {
      id: 'n-init-2',
      title: 'Проверить прайс MetaX C500',
      body: 'Старше 90 дней',
      time: '11:05',
      kind: 'warn',
      href: 'catalog',
      read: false,
    },
  ]);

  const pushNotification = useCallback(
    ({ title, body, kind = 'info', href = null, toastPopup = true }) => {
      const entry = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        time: timeNow(),
        kind,
        href,
        read: false,
      };
      setNotifications((prev) => [entry, ...prev.slice(0, 24)]);
      if (toastPopup) {
        const fn =
          kind === 'success'
            ? toast.success
            : kind === 'error'
              ? toast.error
              : kind === 'warn'
                ? toast.warning
                : toast.info;
        // Однострочный тост с комфортным временем показа (6,5 с), чтобы спокойно успеть нажать «Открыть»
        fn(title, {
          duration: 6500,
          action: href
            ? {
                label: 'Открыть',
                onClick: () => go(href),
              }
            : undefined,
        });
      }
    },
    []
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const markRead = useCallback((id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  // --- Авторизация ---
  const loginWithCredentials = useCallback(
    (email, password) => {
      const normalized = email.trim().toLowerCase();
      const found = users.find((u) => u.email.toLowerCase() === normalized);
      if (!found) {
        return { ok: false, error: 'Пользователь с таким email не найден в контуре Т1' };
      }
      if (found.status === 'blocked') {
        return {
          ok: false,
          error: 'Учётная запись заблокирована администратором. Обратитесь в ИБ / ИТ-поддержку',
        };
      }
      if (password && found.password && password !== found.password && password !== 'demo') {
        return { ok: false, error: 'Неверный пароль (для демо подойдёт admin / user)' };
      }
      const updated = { ...found, lastLogin: dateTimeNow() };
      setUsers((list) => list.map((u) => (u.id === found.id ? updated : u)));
      setCurrentUser(updated);
      toast.success(`Вход выполнен: ${found.role === ROLES.ADMIN ? 'Admin' : 'User'}`, {
        duration: 4000,
      });
      return { ok: true, user: updated };
    },
    [users]
  );

  const quickSwitchRole = useCallback(
    (targetRole) => {
      const candidate = users.find((u) => u.role === targetRole && u.status === 'active');
      if (!candidate) return;
      setCurrentUser(candidate);
      toast(`Активна роль: ${targetRole === ROLES.ADMIN ? 'Admin' : 'User'}`, { duration: 4000 });
    },
    [users]
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
    go('login');
  }, []);

  // --- Каталог ---
  const [catalogData, setCatalogData] = useState(initialCatalog);
  const [snoozedPrices, setSnoozedPrices] = useState([]);
  const [testsGpuPreFilter, setTestsGpuPreFilter] = useState(null);

  const snoozePrice = useCallback((name, days = 7) => {
    setSnoozedPrices((prev) => (prev.includes(name) ? prev : [...prev, name]));
    toast.success(`${name}: продлено на ${days} дн.`, { duration: 5000 });
  }, []);

  // --- Профиль: избранное, история расчётов, уведомления (по id пользователя) ---
  const [favoritesByUser, setFavoritesByUser] = useState({
    1: {
      models: ['Llama 3.3 70B Instruct', 'Qwen3 30B-A3B (MoE)'],
      gpus: ['H200', 'H100 SXM', 'L40S'],
      platforms: [],
      builds: ['Типовой: HGX, 8 карт H200'],
      tests: [1, 4],
    },
    2: { models: [], gpus: [], platforms: [], builds: [], tests: [3] },
  });
  const [calcHistory, setCalcHistory] = useState([
    {
      id: 'c3',
      userId: 1,
      at: '02.12.2026 14:20',
      params: {
        model: 'Llama 3.3 70B Instruct',
        rps: 10,
        sessions: 100,
        tokensIn: 2000,
        tokensOut: 500,
        ttft: 500,
        tpot: 50,
      },
      best: 'H200 141 ГБ',
      tco: 149.2,
    },
    {
      id: 'c2',
      userId: 1,
      at: '01.12.2026 17:05',
      params: {
        model: 'Qwen3 30B-A3B (MoE)',
        rps: 20,
        sessions: 64,
        tokensIn: 512,
        tokensOut: 256,
        ttft: 450,
        tpot: 40,
      },
      best: 'L40S 48 ГБ',
      tco: 38.6,
    },
    {
      id: 'c1',
      userId: 2,
      at: '30.11.2026 11:40',
      params: {
        model: 'DeepSeek-R1 Distill Qwen 32B',
        rps: 5,
        sessions: 32,
        tokensIn: 1024,
        tokensOut: 2048,
        ttft: 2000,
        tpot: 80,
      },
      best: 'H100 80 ГБ SXM',
      tco: 61.4,
    },
  ]);
  const [notifyPrefsByUser, setNotifyPrefsByUser] = useState({});

  // --- Параметры расчёта и результаты ---
  const [calcParams, setCalcParams] = useState({
    model: 'Llama 3.3 70B Instruct',
    weights: 'bf16',
    kv: '16',
    rps: 10,
    sessions: 100,
    tokensIn: 2000,
    tokensOut: 500,
    ttft: 500,
    tpot: 50,
    batch: 'auto',
    batchValue: 16,
    rpsMargin: 20,
    reserve: true,
    rackLimit: 8,
    gpu: 'Любые из каталога',
    platform: 'Любые из каталога',
    presetName: 'Продуктовый ассистент',
    calculatedAt: '02.12.2026 14:20',
  });

  const [resultCandidates, setResultCandidates] = useState(defaultCandidates);
  const [resultRejected, setResultRejected] = useState(defaultRejected);
  const [compareSelection, setCompareSelection] = useState(['h200', 'h100']);

  // Пересчёт вариантов по текущему каталогу и входным параметрам
  const runCalculation = useCallback(
    (nextParams) => {
      const p = { ...calcParams, ...nextParams, calculatedAt: dateTimeNow() };
      setCalcParams(p);

      // Если параметры совпадают с эталонным демо И в каталоге нет новых API-карт —
      // обогатим эталон новыми картами из каталога (например L40S, A100, B200, Ascend 910B!)
      const isDefaultScenario =
        p.model === 'Llama 3.3 70B Instruct' &&
        p.weights === 'bf16' &&
        p.kv === '16' &&
        Number(p.rps) === 10 &&
        Number(p.sessions) === 100 &&
        Number(p.tokensIn) === 2000 &&
        Number(p.tokensOut) === 500 &&
        Number(p.rackLimit) === 8 &&
        p.gpu === 'Любые из каталога' &&
        p.platform === 'Любые из каталога';

      const modelRow = catalogData.models.find((m) => m.name === p.model) || {
        name: p.model,
        n: String(p.manualN || '70,6'),
        nAct: String(p.manualNAct || p.manualN || '70,6'),
        layers: p.manualLayers || 80,
        kvHeads: p.manualKvHeads || 8,
        headDim: p.manualHeadDim || 128,
        context: String(p.manualContext || '128 000'),
        precisions: 'BF16, FP8, INT8, INT4',
      };

      const wUpper = p.weights.toUpperCase();
      const kvLabel = p.kv === '16' ? '16 бит' : p.kv.toUpperCase();
      const batchVal = p.batch === 'manual' ? Number(p.batchValue || 16) : 16;

      const gpusToCheck = catalogData.gpus.filter((g) => {
        if (p.gpu && p.gpu !== 'Любые из каталога') {
          return g.name === p.gpu || `${g.name} ${g.memory} ГБ` === p.gpu;
        }
        return true;
      });

      const nextCandidates = [];
      const nextRejected = [];

      for (const g of gpusToCheck) {
        // Для дефолтного сценария сохраняем точные эталонные карточки H200, MetaX C500, H100 (с полным breakdown!)
        if (isDefaultScenario) {
          if (g.name === 'H200') {
            nextCandidates.push(defaultCandidates[0]);
            continue;
          }
          if (g.name === 'MetaX C500' && String(g.price) === '1,20') {
            nextCandidates.push(defaultCandidates[1]);
            continue;
          }
          if (g.name === 'H100 SXM') {
            nextCandidates.push(defaultCandidates[2]);
            continue;
          }
        }

        const plat = findPlatformForGpu(g, catalogData.platforms, p.platform);
        const calcRes = computeVariant({
          gpuRow: g,
          platformRow: plat,
          modelRow,
          w: wUpper,
          kv: kvLabel,
          batch: batchVal,
          margin: Number(p.rpsMargin ?? 20),
          reserve: Boolean(p.reserve),
          targetRps: Number(p.rps || 10),
          targetSessions: Number(p.sessions || 100),
          tokensIn: Number(p.tokensIn || 2000),
          tokensOut: Number(p.tokensOut || 500),
          ttftLimit: Number(p.ttft || 500),
          tpotLimit: Number(p.tpot || 50),
          rackLimit: Number(p.rackLimit || 8),
        });

        const id = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        if (calcRes.canSave && calcRes.rackOk && calcRes.ttftOk && calcRes.tpotOk) {
          nextCandidates.push({
            id,
            gpu: `${g.name} ${g.memory} ГБ`,
            gpuName: g.name,
            platform: plat.name,
            tp: calcRes.tp,
            cards: calcRes.cards,
            servers: calcRes.servers,
            racks: calcRes.racks,
            power: calcRes.power,
            ttft: calcRes.ttft,
            tpot: calcRes.tpot,
            rps: calcRes.holds,
            capex: calcRes.capex,
            tco: calcRes.tco,
            speed: calcRes.speed,
            speedNote: calcRes.speedNote,
            testKey: `${modelRow.name} · ${calcRes.tp} карты ${g.name}`,
            years: calcRes.years,
            tune: {
              gpu: g.name,
              w: wUpper === 'FP4' ? 'INT4' : wUpper,
              kv: kvLabel === 'INT8' ? 'FP8' : kvLabel,
              tp: calcRes.tp,
              instances: calcRes.instances,
              batch: batchVal,
              margin: Number(p.rpsMargin ?? 20),
              rackLimit: Number(p.rackLimit ?? 8),
            },
            breakdown: [
              {
                label: 'Видеопамять экземпляра',
                value: `${calcRes.need.toLocaleString('ru-RU')} из ${calcRes.avail.toLocaleString('ru-RU')} ГБ`,
                sub: `веса ${calcRes.weightsGb.toLocaleString('ru-RU')} + KV ${calcRes.kvGb.toLocaleString('ru-RU')}`,
                formula: `Веса + KV-кэш на ${batchVal} сессий при контексте ${p.tokensIn + p.tokensOut} ток.`,
                src: ['catalog', 'settings'],
              },
              {
                label: 'Экземпляров модели',
                value: String(calcRes.instances),
                sub: p.reserve ? 'включая +1 резервный (N+1)' : 'без резерва N+1',
                formula: `Под целевой поток ${p.rps} RPS с запасом ${p.rpsMargin}%`,
                src: ['form', 'settings'],
              },
              {
                label: 'Питание сервера',
                value: `${calcRes.serverKw.toLocaleString('ru-RU')} кВт`,
                sub: `лимит стойки ${p.rackLimit} кВт`,
                formula: `${calcRes.slots} карт × ${(Number(g.tdp || 500) / 1000).toLocaleString('ru-RU')} кВт + платформа`,
                src: ['catalog', 'settings'],
              },
              {
                label: 'Throughput кластера',
                value: `${calcRes.throughput.toLocaleString('ru-RU')} ток/с`,
                sub: `Электричество ${calcRes.annualElec.toLocaleString('ru-RU')} млн руб./год`,
                formula: 'Суммарная генерация выходных токенов рабочими репликами',
                src: ['auto'],
              },
            ],
          });
        } else {
          nextRejected.push({
            id,
            name: `${g.name} ${g.memory} ГБ${plat ? ` в ${plat.name}` : ''}`,
            reason:
              calcRes.rejectedReason ||
              (!calcRes.tpotOk
                ? `TPOT ${calcRes.tpot} мс превышает норму ${p.tpot} мс`
                : `TTFT ${calcRes.ttft} мс превышает норму ${p.ttft} мс`),
            fix:
              calcRes.fix ||
              'снизить точность до FP8 или выбрать ускоритель с большей пропускной способностью',
            tune: {
              gpu: g.name,
              w: wUpper === 'FP4' ? 'INT4' : wUpper,
              kv: kvLabel === 'INT8' ? 'FP8' : kvLabel,
              tp: calcRes.tp || 4,
              instances: calcRes.instances || 4,
              batch: batchVal,
              margin: Number(p.rpsMargin ?? 20),
              rackLimit: Number(p.rackLimit ?? 8),
            },
          });
        }
      }

      nextCandidates.sort((a, b) => a.tco - b.tco);
      if (!nextParams?.silent) {
        setCalcHistory((prev) => [
          {
            id: `c-${Date.now()}`,
            userId: currentUserRef.current?.id,
            at: p.calculatedAt,
            params: p,
            best: nextCandidates[0]?.gpu || null,
            tco: nextCandidates[0]?.tco ?? null,
          },
          ...prev,
        ]);
      }
      setResultCandidates(nextCandidates);
      setResultRejected(nextRejected);
      if (nextCandidates.length >= 2) {
        setCompareSelection([nextCandidates[0].id, nextCandidates[1].id]);
      } else if (nextCandidates.length === 1) {
        setCompareSelection([nextCandidates[0].id]);
      }
      return nextCandidates;
    },
    [calcParams, catalogData]
  );

  // --- Тесты, стенды, образы движков и очередь заявок ---
  const [testsList, setTestsList] = useState(initialTestsCatalog);
  const [standRequests, setStandRequests] = useState(initialRequests);
  const [testDetailsMap, setTestDetailsMap] = useState(testCardsById);
  const [stands, setStands] = useState(initialStands);
  const [registries, setRegistries] = useState(initialRegistries);
  const [engineImages, setEngineImages] = useState(initialEngineImages);

  const standRef = useRef(standRequests);
  useEffect(() => {
    standRef.current = standRequests;
  }, [standRequests]);

  const standsListRef = useRef(stands);
  useEffect(() => {
    standsListRef.current = stands;
  }, [stands]);

  // Живая симуляция агентов активных стендов каждые 8 секунд
  useEffect(() => {
    const timer = setInterval(() => {
      const cur = standRef.current;
      const activePool = standsListRef.current.filter(
        (s) => s.status === 'active' && s.acceptingJobs
      );
      if (activePool.length === 0) return;

      const hasActive = cur.some((r) => r.status === 'running' || r.status === 'queued');
      if (!hasActive) return;

      const workerStand = activePool[0];
      let finishedJob = null;
      const updated = cur.map((r) => {
        if (r.status === 'running') {
          const newTestId = 28 + Math.floor(Math.random() * 60);
          finishedJob = { ...r, newTestId, standName: r.standName || workerStand.name };
          return {
            ...r,
            status: 'done',
            action: 'open',
            link: `tests/${newTestId}`,
            standName: r.standName || workerStand.name,
          };
        }
        return r;
      });

      // Если не стало running — продвигаем первую queued в running на активном стенде
      if (!updated.some((r) => r.status === 'running')) {
        const idx = updated.findIndex((r) => r.status === 'queued');
        if (idx >= 0) {
          updated[idx] = {
            ...updated[idx],
            status: 'running',
            action: undefined,
            standName: updated[idx].standName || workerStand.name,
          };
        }
      }

      setStandRequests(updated);

      if (finishedJob) {
        const execStand = activePool.find((s) => s.name === finishedJob.standName) || workerStand;
        const [mPart, gPart] = finishedJob.target.split(' · ');
        const newId = finishedJob.newTestId;
        const isSimStand = execStand.engineShort?.includes('sim');
        const nowStamp = new Date().toLocaleTimeString('ru-RU', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        setStands((prev) =>
          prev.map((s) =>
            s.id === execStand.id
              ? {
                  ...s,
                  jobsDone: (s.jobsDone || 0) + 1,
                  lastPoll: 'только что',
                  logs: [
                    ...(s.logs || []).slice(-6),
                    `${nowStamp} заявка ${finishedJob.id} (${finishedJob.target}): TTFT p50 175.0 ms, TPOT p50 20.1 ms → 200 OK (тест № ${newId})`,
                  ],
                }
              : s
          )
        );

        setTestsList((prev) => [
          {
            id: newId,
            model: mPart || finishedJob.target,
            gpu: gPart || execStand.gpuShort || 'Сборка стенда',
            tp: 2,
            runtime: execStand.engineShort || 'llm-d-inference-sim:v1.2.0',
            precision: 'BF16',
            tokens: '2000 → 500',
            s: 16,
            ttft: 192,
            tpot: 22,
            throughput: 720,
            rps: 1.4,
            source: isSimStand ? 'sim' : 'open',
            date: new Date().toLocaleDateString('ru-RU'),
            link: `tests/${newId}`,
          },
          ...prev,
        ]);
        setTestDetailsMap((prev) => ({
          ...prev,
          [newId]: {
            id: newId,
            title: finishedJob.target,
            sourceType: isSimStand ? 'sim' : 'open',
            params: [
              ['Стенд', execStand.name],
              ['Движок', execStand.engineShort || 'llm-d-inference-sim v1.2.0'],
              ['Нагрузка', finishedJob.load],
              ['Автор заявки', finishedJob.author],
              ['RPS / Поток', '1,4 · 720 ток/с'],
            ],
            simConfig: `${execStand.name} (${execStand.host}) · ${execStand.engineImage}`,
            source: `заявка № ${finishedJob.id} со стенда ${execStand.name}`,
            percentiles: [
              { metric: 'TTFT', p50: '175', p90: '186', p99: '192', unit: 'мс' },
              { metric: 'TPOT', p50: '20', p90: '21', p99: '22', unit: 'мс' },
              { metric: 'ITL', p50: '20', p90: '21', p99: '22', unit: 'мс' },
              { metric: 'E2E', p50: '10,1', p90: '10,7', p99: '11,2', unit: 'с' },
            ],
            command: `vllm bench serve --backend openai-chat --base-url http://localhost:8000 --dataset-name random --max-concurrency 16`,
          },
        }));

        // Тост завершения теста всплывает ТОЛЬКО если пользователь включил колокольчик на этой заявке
        pushNotification({
          title: `Тест № ${newId} готов`,
          body: `${finishedJob.target} (${execStand.name})`,
          kind: 'success',
          href: `tests/${newId}`,
          toastPopup: Boolean(finishedJob.watch),
        });
        if (finishedJob.watch) {
          browserNotify(`Тест № ${newId} готов`, finishedJob.target);
        }
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [pushNotification]);

  const enqueueStandJob = useCallback(
    async ({ target, load = '2000 / 500 ток. · 16 сессий', watch = false, standId = null }) => {
      // Квоты очереди (раздел «Сервис → Очередь и квоты»)
      const q = serviceSettings.queue;
      const me = currentUser?.name;
      const isAdmin = currentUser?.role === ROLES.ADMIN;
      if (!(isAdmin && q.adminBypass)) {
        const mineActive = standRequests.filter(
          (r) => r.author === me && (r.status === 'queued' || r.status === 'running')
        ).length;
        const mineToday = standRequests.filter(
          (r) => r.author === me && String(r.created).startsWith('02.12')
        ).length;
        const reason =
          mineActive >= q.maxActivePerUser
            ? `У вас уже ${mineActive} заявки в работе — лимит ${q.maxActivePerUser}. Дождитесь завершения или отмените одну.`
            : mineToday >= q.maxPerDay
              ? `Лимит ${q.maxPerDay} заявок в сутки исчерпан. Новые можно создать завтра.`
              : null;
        if (reason) {
          toast.error('Заявка не создана', { description: reason, duration: 6000 });
          return null;
        }
      }
      if (watch) await allowNotify();
      // Кандидаты: стенды, которые реально смогут прогнать тест (доступ, GPU, карты, модель, на связи).
      // Из них — наименее загруженный; реальный GPU предпочтительнее симулятора.
      const ranked = rankStands(stands, { target }, currentUser?.id, standRequests).filter(
        (x) => x.ok
      );
      const chosenStand =
        (standId && ranked.find((x) => x.stand.id === standId)?.stand) || ranked[0]?.stand || null;
      const maxId = standRequests.reduce((m, r) => Math.max(m, r.id), 14);
      const nextId = maxId + 1;
      const job = {
        id: nextId,
        target,
        load,
        status: 'queued',
        created: `02.12 ${timeNow()}`,
        author: currentUser?.name || 'Инженер',
        standName: chosenStand ? chosenStand.name : 'Нет подходящего стенда',
        authorId: currentUser?.id,
        candidates: ranked.map((x) => x.stand.id),
        action: 'cancel',
        watch,
      };
      setStandRequests((prev) => [job, ...prev]);
      logAction('Очередь', 'Создал заявку на тест', `№ ${nextId} · ${target}`, load);
      pushNotification({
        title: `Заявка № ${nextId} в очереди`,
        body: chosenStand
          ? `${target} → ${chosenStand.name}${ranked.length > 1 ? ` (подходит ${ranked.length})` : ''}`
          : `${target}: нет стенда с нужными GPU и моделью — заявка подождёт`,
        kind: 'info',
        href: 'tests/requests',
      });
      return job;
    },
    [stands, standRequests, currentUser, pushNotification, serviceSettings, logAction]
  );

  // --- Управление стендами, образами движков и Docker Registry ---
  const addRegistry = useCallback(
    ({ name, domain, username, note = '' }) => {
      const cleanDomain = domain
        .trim()
        .replace(/^https?:\/\//, '')
        .replace(/\/+$/, '');
      const existing = registries.find((r) => r.domain.toLowerCase() === cleanDomain.toLowerCase());
      if (existing) return existing;
      const entry = {
        id: `reg-${Date.now().toString(36)}`,
        name: name?.trim() || `Registry (${cleanDomain.split('/')[0]})`,
        domain: cleanDomain,
        username: username?.trim() || 'registry-user',
        secretName: `reg-${cleanDomain.split(/[.:/]/)[0]}`,
        builtIn: false,
        status: 'online',
        latencyMs: 14 + Math.floor(Math.random() * 25),
        note: note?.trim() || 'Пользовательский реестр образов (docker-registry secret)',
      };
      setRegistries((prev) => [entry, ...prev]);
      return entry;
    },
    [registries]
  );

  const addEngineImage = useCallback(
    ({
      name,
      tag = 'latest',
      registryId,
      registryDomain,
      kind = 'gpu',
      arch = 'Linux x86_64',
      summary = '',
    }) => {
      const cleanName = name.trim().replace(/^\/+/, '');
      const cleanTag = tag.trim() || 'latest';
      const fullImage = cleanName.includes(':')
        ? `${registryDomain}/${cleanName}`
        : `${registryDomain}/${cleanName}:${cleanTag}`;
      const [shortRepo, resolvedTag] = cleanName.includes(':')
        ? cleanName.split(':')
        : [cleanName, cleanTag];
      const baseName = shortRepo.split('/').pop();
      const entry = {
        id: `eng-${Date.now().toString(36)}`,
        name: baseName,
        tag: resolvedTag,
        registryId,
        registryDomain,
        fullImage,
        digest: `sha256:${Math.random().toString(16).slice(2, 14)}a901bc42e0f811`,
        kind,
        arch,
        size: kind === 'sim' ? '360 МБ' : '6,1 ГБ',
        summary:
          summary?.trim() ||
          `Образ рантайма из реестра ${registryDomain} (совместим с OpenAI API :8000)`,
      };
      setEngineImages((prev) => [entry, ...prev]);
      return entry;
    },
    []
  );

  const connectStand = useCallback(
    (payload) => {
      const nowStamp = new Date().toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const id = payload.id || `stand-${Date.now().toString(36)}`;
      const agentId = payload.agentId || `agent-${id}`;
      const tokenTail = Math.random().toString(16).slice(2, 6);
      const isAwaiting =
        payload.mode === 'manual' ? !payload.verified : Boolean(payload.awaitingAgent);
      const stand = {
        id,
        agentId,
        scope: payload.scope || 'shared',
        ownerId: payload.ownerId ?? currentUserRef.current?.id,
        capability: payload.capability || {
          gpu: payload.gpuShort || 'GPU',
          gpuCount: 1,
          vramGb: 0,
        },
        name: payload.name,
        subtitle: payload.subtitle || 'Подключённый узел нагрузочного тестирования',
        host: payload.host,
        sshPort: payload.sshPort || '22',
        sshUser: payload.sshUser || 'root',
        containerName: payload.containerName || 'llm-engine',
        mode: payload.mode || 'ssh',
        modeLabel:
          payload.mode === 'ssh'
            ? 'SSH автоустановка · Docker'
            : payload.mode === 'k3s'
              ? 'k3s · ns stand'
              : 'Ручная установка · Агент',
        env: payload.env || 'dev',
        apiUrl:
          payload.apiUrl ||
          (payload.env === 'prod'
            ? 'https://it-camp-5.innoca.local/api'
            : 'https://dev.it-camp-5/api'),
        hardware: payload.hardware || 'Выделенный сервер Linux x86_64',
        gpuShort: payload.gpuShort || 'GPU Узел',
        status: isAwaiting ? 'connecting' : 'active',
        acceptingJobs: !isAwaiting,
        agentVersion: payload.includeAgent === false ? 'без агента (SSH)' : 'stand-agent:9f3c2ab',
        engineImage: payload.engineImage,
        engineShort: payload.engineShort,
        engines:
          payload.engines?.length > 0
            ? payload.engines
            : [{ fullImage: payload.engineImage, short: payload.engineShort }],
        registryDomain: payload.registryDomain,
        registryUser: payload.registryUser || 'deploy-token-t1',
        models: payload.models?.length ? payload.models : ['Llama 3.3 70B Instruct'],
        latencyMs: isAwaiting ? null : (payload.latencyMs ?? 11 + Math.floor(Math.random() * 14)),
        lastPoll: isAwaiting ? 'ожидание опроса…' : 'только что',
        jobsDone: 0,
        jobsFailed: 0,
        metricsPort: 9100,
        tokenPreview: payload.tokenPreview || `stnd_t1_7d20••••••••${tokenTail}`,
        logs:
          payload.logs ||
          (isAwaiting
            ? [
                `${nowStamp} стенд ${id} создан · привязка AGENT_ID=${agentId}, токен ${payload.tokenPreview || 'stnd_t1_••••'} — ожидаем первый запрос GET /api/stand/jobs/next…`,
              ]
            : [
                `${nowStamp} привязка STAND_ID=${id} ↔ AGENT_ID=${agentId} подтверждена`,
                `${nowStamp} образ движка ${payload.engineImage} развёрнут (${payload.containerName || 'llm-engine'})`,
                payload.includeAgent === false
                  ? `${nowStamp} режим внешнего стенда без stand-agent — бенчмарки выполняются через SSH`
                  : `${nowStamp} агент ${agentId} запущен → GET /api/stand/jobs/next → 204 No Content (стенд активен к заявкам)`,
              ]),
      };

      logAction(
        'Стенды',
        isAwaiting ? 'Добавил стенд (ждёт агента)' : 'Подключил стенд',
        stand.name,
        `${stand.modeLabel} · агент ${agentId}`
      );
      setStands((prev) => {
        const exists = prev.some((s) => s.id === id);
        return exists ? prev.map((s) => (s.id === id ? stand : s)) : [stand, ...prev];
      });

      if (isAwaiting) {
        pushNotification({
          title: `Ожидаем агента: ${stand.name}`,
          body: 'Запись создана, ждём первый запрос от stand-agent',
          kind: 'info',
          href: 'stands',
        });

        // Имитация прихода первого запроса от агента через 4.5 секунды
        setTimeout(() => {
          const pollStamp = new Date().toLocaleTimeString('ru-RU', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          setStands((prev) =>
            prev.map((s) =>
              s.id === id && s.status === 'connecting'
                ? {
                    ...s,
                    status: 'active',
                    acceptingJobs: true,
                    latencyMs: 12 + Math.floor(Math.random() * 10),
                    lastPoll: 'только что',
                    logs: [
                      ...(s.logs || []),
                      `${pollStamp} первый опрос от ${agentId} (STAND_ID=${id}) GET /api/stand/jobs/next → 204 No Content (стенд активен к заявкам)`,
                    ],
                  }
                : s
            )
          );
          pushNotification({
            title: `Стенд активен к заявкам: ${stand.name}`,
            body: `${stand.host} · агент вышел на связь`,
            kind: 'success',
            href: 'stands',
          });
        }, 4500);
      } else {
        pushNotification({
          title: `Стенд активен к заявкам: ${stand.name}`,
          body: `${stand.host} · ${stand.engineShort}`,
          kind: 'success',
          href: 'stands',
        });
      }
      return stand;
    },
    [pushNotification, logAction]
  );

  const toggleStandJobs = useCallback(
    (standId) => {
      const cur = stands.find((x) => x.id === standId);
      if (cur) {
        const resume = cur.status === 'offline' || !cur.acceptingJobs;
        logAction('Стенды', resume ? 'Включил приём заявок' : 'Поставил стенд на паузу', cur.name);
      }
      const nowStamp = new Date().toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setStands((prev) =>
        prev.map((s) => {
          if (s.id !== standId) return s;
          if (s.status === 'offline' || !s.acceptingJobs) {
            pushNotification({
              title: `Стенд принимает заявки: ${s.name}`,
              body: `${s.host} · агент на связи`,
              kind: 'success',
            });
            return {
              ...s,
              status: 'active',
              acceptingJobs: true,
              latencyMs: s.latencyMs || 14,
              lastPoll: 'только что',
              logs: [
                ...(s.logs || []).slice(-6),
                `${nowStamp} агент переподключён → GET /api/stand/jobs/next → 204 No Content (приём заявок включён)`,
              ],
            };
          }
          pushNotification({
            title: `Приём заявок приостановлен: ${s.name}`,
            body: 'Стенд временно исключён из очереди новых тестов',
            kind: 'info',
          });
          return {
            ...s,
            acceptingJobs: false,
            logs: [
              ...(s.logs || []).slice(-6),
              `${nowStamp} приём новых заявок поставлен на паузу оператором`,
            ],
          };
        })
      );
    },
    [pushNotification, stands, logAction]
  );

  const updateStandEngine = useCallback(
    (standId, { engineImage, engineShort, engines, registryDomain, registryUser }) => {
      const resolvedEngines =
        engines?.length > 0 ? engines : [{ fullImage: engineImage, short: engineShort }];
      const primary = resolvedEngines[0];
      const summaryShorts = resolvedEngines.map((e) => e.short).join(', ');
      const nowStamp = new Date().toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setStands((prev) =>
        prev.map((s) =>
          s.id === standId
            ? {
                ...s,
                status: 'active',
                acceptingJobs: true,
                engineImage: primary.fullImage,
                engineShort: primary.short,
                engines: resolvedEngines,
                registryDomain: registryDomain || s.registryDomain,
                registryUser: registryUser || s.registryUser,
                lastPoll: 'только что',
                latencyMs: s.latencyMs || 15,
                logs: [
                  ...(s.logs || []).slice(-5),
                  `${nowStamp} docker login ${registryDomain || s.registryDomain} (${registryUser || s.registryUser}) → OK`,
                  `${nowStamp} активные образы тестирования (${resolvedEngines.length}): ${summaryShorts}`,
                ],
              }
            : s
        )
      );
      logAction(
        'Стенды',
        'Сменил образы стенда',
        stands.find((x) => x.id === standId)?.name || standId,
        summaryShorts
      );
      pushNotification({
        title:
          resolvedEngines.length > 1
            ? `Образы стенда обновлены (${resolvedEngines.length})`
            : 'Образ движка обновлён на стенде',
        body: summaryShorts,
        kind: 'success',
      });
    },
    [pushNotification, stands, logAction]
  );

  const removeStand = useCallback(
    (standId) => {
      const target = stands.find((s) => s.id === standId);
      setStands((prev) => prev.filter((s) => s.id !== standId));
      if (target) {
        logAction('Стенды', 'Удалил стенд', target.name, target.host);
        pushNotification({
          title: 'Стенд отключён и удалён',
          body: `${target.name} (${target.host})`,
          kind: 'info',
        });
      }
    },
    [stands, pushNotification, logAction]
  );

  // --- Настройки: статьи TCO и формулы ---
  const [tcoCosts, setTcoCosts] = useState(initialCosts);
  const [formulas, setFormulas] = useState(initialFormulas);

  // Подписки: «сообщить, когда появится тест для модели и GPU»
  const addSubscription = useCallback(
    ({ model, gpu }) => {
      const uidNow = currentUserRef.current?.id;
      const norm = (v) => String(v || '').toLowerCase();
      const match = testsList.find(
        (t) =>
          norm(t.model).includes(norm(model)) &&
          (gpu === 'Любой GPU' || norm(t.gpu).includes(norm(gpu)))
      );
      setSubscriptions((prev) => [
        {
          id: `s-${Date.now()}`,
          userId: uidNow,
          model,
          gpu,
          createdAt: new Date().toLocaleDateString('ru-RU'),
          matchedTestId: match ? match.id : null,
        },
        ...prev,
      ]);
      toast.success(match ? 'Такой тест уже есть — подписка отмечена' : 'Подписка оформлена', {
        description: match
          ? `Тест № ${match.id}`
          : `${model} · ${gpu}: сообщим, когда тест появится`,
        duration: 4000,
      });
    },
    [testsList]
  );
  const removeSubscription = useCallback((id) => {
    setSubscriptions((prev) => prev.filter((x) => x.id !== id));
  }, []);

  // Когда в каталоге тестов появляется подходящий тест (импорт MLPerf, прогон на стенде) — уведомляем подписчика
  useEffect(() => {
    const norm = (v) => String(v || '').toLowerCase();
    const pending = subscriptions.filter((sub) => !sub.matchedTestId);
    if (!pending.length) return;
    const hits = [];
    for (const sub of pending) {
      const t = testsList.find(
        (x) =>
          norm(x.model).includes(norm(sub.model)) &&
          (sub.gpu === 'Любой GPU' || norm(x.gpu).includes(norm(sub.gpu)))
      );
      if (t) hits.push([sub, t]);
    }
    if (!hits.length) return;
    const timer = setTimeout(() => {
      setSubscriptions((prev) =>
        prev.map((x) => {
          const h = hits.find(([sub]) => sub.id === x.id);
          return h ? { ...x, matchedTestId: h[1].id } : x;
        })
      );
      for (const [sub, t] of hits) {
        if (sub.userId === currentUserRef.current?.id) {
          pushNotification({
            title: `Появился тест: ${sub.model} · ${sub.gpu}`,
            body: `№ ${t.id} · ${t.gpu} · ${t.source === 'open' ? 'открытый источник' : 'стенд'}`,
            kind: 'success',
            href: t.link || 'tests',
          });
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [testsList, subscriptions, pushNotification]);

  // Расчёты: заметка, клиент, публичная ссылка
  const updateCalc = useCallback((id, patch) => {
    setCalcHistory((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  // Настройки сервиса (очередь, оповещения) с записью в журнал
  const updateServiceSection = useCallback(
    (section, patch, label) => {
      setServiceSettings((prev) => ({ ...prev, [section]: { ...prev[section], ...patch } }));
      if (label) logAction('Сервис', label);
    },
    [logAction]
  );
  const updateImportSource = useCallback(
    (id, patch, label) => {
      setServiceSettings((prev) => ({
        ...prev,
        imports: prev.imports.map((x) => (x.id === id ? { ...x, ...patch } : x)),
      }));
      if (label) logAction('Импорт', label, id);
    },
    [logAction]
  );

  const uid = currentUser?.id;
  const mySubscriptions = useMemo(
    () => subscriptions.filter((x) => x.userId === uid),
    [subscriptions, uid]
  );
  const favorites = useMemo(
    () => ({ ...EMPTY_FAVORITES, ...favoritesByUser[uid] }),
    [favoritesByUser, uid]
  );
  const toggleFavorite = useCallback(
    (kind, id) => {
      if (!uid) return;
      setFavoritesByUser((prev) => {
        const mine = prev[uid] || EMPTY_FAVORITES;
        const list = mine[kind] || [];
        const on = list.includes(id);
        toast(on ? 'Убрано из избранного' : 'Добавлено в избранное', { duration: 2500 });
        return {
          ...prev,
          [uid]: { ...mine, [kind]: on ? list.filter((x) => x !== id) : [...list, id] },
        };
      });
    },
    [uid]
  );
  const notifyPrefs = useMemo(
    () =>
      notifyPrefsByUser[uid] || {
        testDone: true,
        testFailed: true,
        standOffline: false,
        staleData: true,
        weeklyDigest: false,
      },
    [notifyPrefsByUser, uid]
  );
  const setNotifyPref = useCallback(
    (key, val) => {
      if (!uid) return;
      setNotifyPrefsByUser((prev) => ({
        ...prev,
        [uid]: { ...(prev[uid] || notifyPrefs), [key]: val },
      }));
    },
    [uid, notifyPrefs]
  );
  const myCalcHistory = useMemo(
    () => calcHistory.filter((c) => c.userId === uid),
    [calcHistory, uid]
  );

  const value = useMemo(
    () => ({
      // Auth & Users
      currentUser,
      users,
      setUsers,
      can,
      loginWithCredentials,
      quickSwitchRole,
      logout,
      // Notifications
      notifications,
      pushNotification,
      markAllRead,
      markRead,
      // Catalog
      catalogData,
      setCatalogData,
      snoozedPrices,
      snoozePrice,
      // Calc & Results
      calcParams,
      setCalcParams,
      resultCandidates,
      setResultCandidates,
      resultRejected,
      setResultRejected,
      runCalculation,
      compareSelection,
      setCompareSelection,
      // Tests & Stand
      testsList,
      setTestsList,
      standRequests,
      setStandRequests,
      testDetailsMap,
      setTestDetailsMap,
      enqueueStandJob,
      testsGpuPreFilter,
      setTestsGpuPreFilter,
      // Service & profile extras
      auditLog,
      logAction,
      serviceSettings,
      updateServiceSection,
      updateImportSource,
      mySubscriptions,
      addSubscription,
      removeSubscription,
      updateCalc,
      calcHistory,
      // Profile
      favorites,
      toggleFavorite,
      myCalcHistory,
      notifyPrefs,
      setNotifyPref,
      // Stands, Registries & Engine Images
      stands,
      registries,
      engineImages,
      addRegistry,
      addEngineImage,
      connectStand,
      toggleStandJobs,
      updateStandEngine,
      removeStand,
      // Settings shared
      tcoCosts,
      setTcoCosts,
      formulas,
      setFormulas,
    }),
    [
      currentUser,
      users,
      can,
      loginWithCredentials,
      quickSwitchRole,
      logout,
      notifications,
      pushNotification,
      markAllRead,
      markRead,
      catalogData,
      snoozedPrices,
      snoozePrice,
      calcParams,
      resultCandidates,
      resultRejected,
      runCalculation,
      compareSelection,
      testsList,
      standRequests,
      testDetailsMap,
      enqueueStandJob,
      testsGpuPreFilter,
      stands,
      registries,
      engineImages,
      addRegistry,
      addEngineImage,
      connectStand,
      toggleStandJobs,
      updateStandEngine,
      removeStand,
      tcoCosts,
      formulas,
      favorites,
      toggleFavorite,
      myCalcHistory,
      notifyPrefs,
      setNotifyPref,
      auditLog,
      logAction,
      serviceSettings,
      updateServiceSection,
      updateImportSource,
      mySubscriptions,
      addSubscription,
      removeSubscription,
      updateCalc,
      calcHistory,
    ]
  );

  return <MockupContext.Provider value={value}>{children}</MockupContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMockup() {
  const ctx = useContext(MockupContext);
  if (!ctx) throw new Error('useMockup must be used inside MockupProvider');
  return ctx;
}
