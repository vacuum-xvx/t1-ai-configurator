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

export function MockupProvider({ children }) {
  // --- Пользователи и сессия ---
  const [users, setUsers] = useState(initialUsers);
  // По умолчанию открываем экран входа? Сделаем стартовую сессию null ИЛИ позволим войти за 1 клик!
  // Пользователь попросил «добавить вход (роли админ и юзер)» — покажем стильный экран входа при первом открытии,
  // а также кнопку смены роли / выхода в сайдбаре.
  const [currentUser, setCurrentUser] = useState(null);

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
      if (watch) await allowNotify();
      const activePool = stands.filter((s) => s.status === 'active' && s.acceptingJobs);
      const chosenStand = stands.find((s) => s.id === standId) || activePool[0] || null;
      const maxId = standRequests.reduce((m, r) => Math.max(m, r.id), 14);
      const nextId = maxId + 1;
      const job = {
        id: nextId,
        target,
        load,
        status: 'queued',
        created: `02.12 ${timeNow()}`,
        author: currentUser?.name || 'Инженер',
        standName: chosenStand ? chosenStand.name : 'Ожидание активного стенда',
        action: 'cancel',
        watch,
      };
      setStandRequests((prev) => [job, ...prev]);
      pushNotification({
        title: `Заявка № ${nextId} в очереди`,
        body: chosenStand ? `${target} → ${chosenStand.name}` : target,
        kind: 'info',
        href: 'tests/requests',
      });
      return job;
    },
    [stands, standRequests, currentUser, pushNotification]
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
      const tokenTail = Math.random().toString(16).slice(2, 6);
      const isAwaiting = payload.mode === 'manual' || Boolean(payload.awaitingAgent);
      const stand = {
        id,
        name: payload.name,
        subtitle: payload.subtitle || 'Подключённый узел нагрузочного тестирования',
        host: payload.host,
        mode: payload.mode || 'ssh',
        modeLabel:
          payload.mode === 'ssh'
            ? 'SSH автоустановка · Docker'
            : payload.mode === 'k3s'
              ? 'k3s · ns stand'
              : 'Ручная установка · Агент',
        env: payload.env || 'dev',
        apiUrl:
          payload.env === 'prod'
            ? 'https://it-camp-5.innoca.local/api'
            : 'https://dev.it-camp-5/api',
        hardware: payload.hardware || 'Выделенный сервер Linux x86_64',
        gpuShort: payload.gpuShort || 'GPU Узел',
        status: isAwaiting ? 'connecting' : 'active',
        acceptingJobs: !isAwaiting,
        agentVersion: 'stand-agent:9f3c2ab',
        engineImage: payload.engineImage,
        engineShort: payload.engineShort,
        engines:
          payload.engines?.length > 0
            ? payload.engines
            : [{ fullImage: payload.engineImage, short: payload.engineShort }],
        registryDomain: payload.registryDomain,
        registryUser: payload.registryUser || 'deploy-token-t1',
        models: payload.models?.length ? payload.models : ['Llama 3.3 70B Instruct'],
        latencyMs: isAwaiting ? null : 11 + Math.floor(Math.random() * 14),
        lastPoll: isAwaiting ? 'ожидание опроса…' : 'только что',
        jobsDone: 0,
        jobsFailed: 0,
        metricsPort: 9100,
        tokenPreview: payload.tokenPreview || `stnd_t1_7d20••••••••${tokenTail}`,
        logs:
          payload.logs ||
          (isAwaiting
            ? [
                `${nowStamp} токен выдан (${payload.tokenPreview || 'stnd_t1_••••'}) — ожидаем первый запрос GET /api/stand/jobs/next от агента…`,
              ]
            : [
                `${nowStamp} авторизация в Registry ${payload.registryDomain} (${payload.registryUser || 'token'}) → Login Succeeded`,
                `${nowStamp} образ движка ${payload.engineImage} развёрнут и слушает :8000/v1/models`,
                `${nowStamp} агент запущен (stand-agent:9f3c2ab) → GET /api/stand/jobs/next → 204 No Content (стенд активен к заявкам)`,
              ]),
      };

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
                      `${pollStamp} первый опрос GET /api/stand/jobs/next → 204 No Content (агент подключился, стенд активен к заявкам)`,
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
    [pushNotification]
  );

  const toggleStandJobs = useCallback(
    (standId) => {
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
    [pushNotification]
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
      pushNotification({
        title:
          resolvedEngines.length > 1
            ? `Образы стенда обновлены (${resolvedEngines.length})`
            : 'Образ движка обновлён на стенде',
        body: summaryShorts,
        kind: 'success',
      });
    },
    [pushNotification]
  );

  const removeStand = useCallback(
    (standId) => {
      const target = stands.find((s) => s.id === standId);
      setStands((prev) => prev.filter((s) => s.id !== standId));
      if (target) {
        pushNotification({
          title: 'Стенд отключён и удалён',
          body: `${target.name} (${target.host})`,
          kind: 'info',
        });
      }
    },
    [stands, pushNotification]
  );

  // --- Настройки: статьи TCO и формулы ---
  const [tcoCosts, setTcoCosts] = useState(initialCosts);
  const [formulas, setFormulas] = useState(initialFormulas);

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
