// Экран «Стенды»:
// - Вкладка «Активные стенды»: лаконичный список стендов с логотипами движков/GPU, сменой образа и логами
// - Вкладка «Подключить стенд»: широкий пошаговый мастер (выбор GPU и количества по поиску с SVG, образ, запуск)
// - Вкладка «Образы и Registry»: подключённые Docker Registry и каталог образов движков
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Choice } from '../components/Fields';
import { Panel } from '../components/Panel';
import { PaginationBar } from '../components/PaginationBar';
import { EngineLogo, GpuVendorLogo } from '../components/VendorLogo';
import { useMockup } from '../store/MockupContext';
import { AGENT_DIAGNOSTICS } from '../data/stands';
import { go } from '../useHashRoute';

const POPULAR_MODELS = [
  'Llama-3.1-8B-Instruct',
  'Qwen3-30B-A3B',
  'Llama 3.3 70B Instruct',
  'Qwen 2.5 72B',
  'DeepSeek-V3',
];

const ARCH_OPTIONS = [
  'NVIDIA H200 / H100 / A100',
  'NVIDIA L40S / RTX 4090',
  'MetaX C500 64 ГБ',
  'Huawei Ascend 910B',
  'AMD Instinct MI300X',
  'CPU · x86_64 (без GPU)',
];

function shortTag(tag = '') {
  return tag.split('-')[0];
}

function StandStatusBadge({ status, acceptingJobs }) {
  if (status === 'connecting') {
    return (
      <Badge
        variant="outline"
        className="bg-sky-50 text-sky-700 border-sky-200 gap-1.5 font-semibold"
      >
        <span className="size-1.5 rounded-full bg-sky-500 animate-ping" />
        Ожидает агента
      </Badge>
    );
  }
  if (status === 'active' && acceptingJobs) {
    return (
      <Badge
        variant="outline"
        className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1.5 font-semibold"
      >
        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Активен к заявкам
      </Badge>
    );
  }
  if (status === 'active' && !acceptingJobs) {
    return (
      <Badge
        variant="outline"
        className="bg-amber-50 text-amber-700 border-amber-200 gap-1.5 font-semibold"
      >
        <span className="size-1.5 rounded-full bg-amber-500" />
        На паузе
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="bg-rose-50 text-rose-700 border-rose-200 gap-1.5 font-semibold"
    >
      <span className="size-1.5 rounded-full bg-rose-500" />
      Офлайн
    </Badge>
  );
}

function ImageKindBadge({ kind }) {
  if (kind === 'sim') {
    return (
      <Badge variant="outline" className="bg-slate-50 text-slate-700 border-slate-200 text-[11px]">
        Симулятор CPU
      </Badge>
    );
  }
  if (kind === 'agent') {
    return (
      <Badge variant="outline" className="bg-slate-100 text-slate-700 border-slate-200 text-[11px]">
        Агент стенда
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="bg-slate-50 text-slate-800 border-slate-200 text-[11px]">
      GPU Движок
    </Badge>
  );
}

function parseLogEntry(raw = '') {
  const m = /^(\d{2}:\d{2}:\d{2})\s+([\s\S]+)$/.exec(raw.trim());
  const time = m ? m[1] : '—';
  const body = m ? m[2] : raw;
  const low = body.toLowerCase();
  let tone = 'info';
  if (
    low.includes('sigterm') ||
    low.includes('останов') ||
    low.includes('401') ||
    low.includes('409') ||
    low.includes('ошиб')
  ) {
    tone = 'warn';
  } else if (
    low.includes('200') ||
    low.includes('ready') ||
    low.includes('succeeded') ||
    low.includes(' ok') ||
    low.includes('подключился') ||
    low.includes('готов к')
  ) {
    tone = 'ok';
  }
  return { time, body, tone };
}

function renderFormattedLogBody(text = '') {
  // Выделяем HTTP-коды, пути, флаги и команды аккуратными светлыми плашками без разрыва дефисов
  const tokenRegex =
    /(GET\s+\/\S+|POST\s+\/\S+|https?:\/\/\S+|--[a-zA-Z0-9-]+|200\s*OK|204\s*No\s*Content|Login\s*Succeeded|SIGTERM|Ready|:\d+(?:\/\S*)?)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, i) =>
    tokenRegex.test(part) ? (
      <code
        key={i}
        className="pleasant-code whitespace-nowrap rounded-md bg-slate-200/65 px-1.5 py-0.5 text-[11.5px] font-medium text-slate-800"
      >
        {part}
      </code>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

function CopyButton({ text, label = 'Копировать', className = '' }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={`h-7 px-2.5 text-xs rounded-lg gap-1.5 bg-white shrink-0 ${className}`}
      onClick={() => {
        navigator.clipboard?.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      <Icon icon={copied ? 'solar:check-circle-linear' : 'solar:copy-linear'} className="text-sm" />
      {copied ? 'Скопировано' : label}
    </Button>
  );
}

export default function StandsScreen() {
  const {
    stands,
    registries,
    engineImages,
    catalogData,
    can,
    addRegistry,
    addEngineImage,
    connectStand,
    toggleStandJobs,
    updateStandEngine,
    removeStand,
    pushNotification,
  } = useMockup();

  const [tab, setTab] = useState('pool');
  const [diagOpen, setDiagOpen] = useState(false);

  // Поиск и пагинация для пула стендов и каталога образов
  const [standQuery, setStandQuery] = useState('');
  const [standPage, setStandPage] = useState(1);
  const [standPageSize, setStandPageSize] = useState(5);

  const [imgQuery, setImgQuery] = useState('');
  const [imgPage, setImgPage] = useState(1);
  const [imgPageSize, setImgPageSize] = useState(6);

  const [regQuery, setRegQuery] = useState('');
  const [regPage, setRegPage] = useState(1);
  const [regPageSize, setRegPageSize] = useState(4);

  // Модальные окна пула
  const [logsStandId, setLogsStandId] = useState(null);
  const [engineDialogStandId, setEngineDialogStandId] = useState(null);
  const [selectedStandImages, setSelectedStandImages] = useState([]);
  const [modalImgQuery, setModalImgQuery] = useState('');
  const [modalImgPage, setModalImgPage] = useState(1);
  const modalImgPageSize = 5;
  const [confirmDeleteStand, setConfirmDeleteStand] = useState(null);

  // Модальные окна Registry и образов
  const [addRegOpen, setAddRegOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    name: '',
    domain: '',
    username: '',
    password: '',
  });

  const [addImgOpen, setAddImgOpen] = useState(false);
  const [imgForm, setImgForm] = useState({
    registryId: registries[0]?.id || 'reg-t1',
    name: '',
    tag: 'latest',
    kind: 'gpu',
    arch: ARCH_OPTIONS[0],
    summary: '',
  });

  // Пошаговый мастер подключения (1 -> 2 -> 3)
  const [wizardStep, setWizardStep] = useState(1);
  const [connMode, setConnMode] = useState('ssh'); // 'ssh' | 'manual'
  const [manualFormat, setManualFormat] = useState('compose'); // 'compose' | 'docker' | 'k3s'
  const [standForm, setStandForm] = useState({
    name: '',
    host: '',
    sshPort: '22',
    sshUser: 'root',
    authMethod: 'key',
    sshSecret: '',
    gpuName: catalogData.gpus[1]?.name || 'H100 SXM',
    gpuCount: '2',
    customHardware: '',
  });

  const deployableImages = useMemo(
    () => engineImages.filter((e) => e.kind !== 'agent'),
    [engineImages]
  );

  const gpuChoiceOptions = useMemo(
    () => [
      { value: 'Своя конфигурация', note: 'Ввести вручную', vendor: 'custom' },
      { value: 'CPU (без GPU)', note: 'Симулятор / CPU', vendor: 'cpu' },
      ...catalogData.gpus.map((g) => ({
        value: g.name,
        note: `${g.memory} ГБ · ${g.vendor}`,
        vendor: g.vendor,
      })),
    ],
    [catalogData.gpus]
  );

  const [showWizardCustomReg, setShowWizardCustomReg] = useState(false);
  const [showModalCustomReg, setShowModalCustomReg] = useState(false);
  const [wizardSelectedImages, setWizardSelectedImages] = useState(() => {
    const first = deployableImages.find((e) => e.kind === 'gpu') || deployableImages[0];
    return first ? [first.fullImage] : [];
  });
  const [wizImgQuery, setWizImgQuery] = useState('');
  const [wizImgPage, setWizImgPage] = useState(1);
  const wizImgPageSize = 4;
  const [customReg, setCustomReg] = useState({
    domain: '',
    username: '',
    password: '',
    imageName: 'vllm-openai',
    imageTag: 'v0.11.2',
    kind: 'gpu',
  });
  const [modalCustomReg, setModalCustomReg] = useState({
    domain: '',
    username: '',
    password: '',
    imageName: 'vllm-openai',
    imageTag: 'v0.11.2',
    kind: 'gpu',
  });

  const [selectedModels, setSelectedModels] = useState(['Llama-3.1-8B-Instruct', 'Qwen3-30B-A3B']);
  const [customModelInput, setCustomModelInput] = useState('');
  const [generatedToken] = useState(() => `stnd_t1_${Math.random().toString(16).slice(2, 14)}`);

  const [deployStep, setDeployStep] = useState(0); // 0=idle, 1..4=running, 5=done
  const deployTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (deployTimerRef.current) clearInterval(deployTimerRef.current);
    };
  }, []);

  const activeStands = stands.filter((s) => s.status === 'active' && s.acceptingJobs);
  const logsStand = stands.find((s) => s.id === logsStandId) || null;
  const engineDialogStand = stands.find((s) => s.id === engineDialogStandId) || null;

  const filteredStands = useMemo(() => {
    const q = standQuery.trim().toLowerCase();
    if (!q) return stands;
    return stands.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.host.toLowerCase().includes(q) ||
        (s.hardware || '').toLowerCase().includes(q) ||
        (s.engineShort || '').toLowerCase().includes(q) ||
        (s.models || []).some((m) => m.toLowerCase().includes(q))
    );
  }, [stands, standQuery]);

  const safeStandPage = Math.min(
    standPage,
    Math.max(1, Math.ceil(filteredStands.length / standPageSize))
  );
  const pagedStands = filteredStands.slice(
    (safeStandPage - 1) * standPageSize,
    safeStandPage * standPageSize
  );

  const filteredImages = useMemo(() => {
    const q = imgQuery.trim().toLowerCase();
    if (!q) return engineImages;
    return engineImages.filter(
      (img) =>
        img.name.toLowerCase().includes(q) ||
        img.tag.toLowerCase().includes(q) ||
        (img.arch || '').toLowerCase().includes(q) ||
        (img.summary || '').toLowerCase().includes(q)
    );
  }, [engineImages, imgQuery]);

  const safeImgPage = Math.min(
    imgPage,
    Math.max(1, Math.ceil(filteredImages.length / imgPageSize))
  );
  const pagedImages = filteredImages.slice(
    (safeImgPage - 1) * imgPageSize,
    safeImgPage * imgPageSize
  );

  const filteredRegistries = useMemo(() => {
    const q = regQuery.trim().toLowerCase();
    if (!q) return registries;
    return registries.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.domain.toLowerCase().includes(q) ||
        (r.username || '').toLowerCase().includes(q)
    );
  }, [registries, regQuery]);

  const safeRegPage = Math.min(
    regPage,
    Math.max(1, Math.ceil(filteredRegistries.length / regPageSize))
  );
  const pagedRegistries = filteredRegistries.slice(
    (safeRegPage - 1) * regPageSize,
    safeRegPage * regPageSize
  );

  const canConnect = can('stands.connect');
  const canDelete = can('stands.delete');

  const apiBaseUrl =
    typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? `${window.location.origin}/api`
      : 'https://dev.it-camp-5/api';

  const resolvedHardwareLabel = useMemo(() => {
    if (standForm.gpuName === 'Своя конфигурация') {
      return standForm.customHardware.trim() || 'Своя конфигурация GPU / CPU';
    }
    if (standForm.gpuName === 'CPU (без GPU)') {
      return 'CPU · x86_64 (без GPU)';
    }
    const gpuObj = catalogData.gpus.find((g) => g.name === standForm.gpuName);
    const vram = gpuObj ? ` ${gpuObj.memory} ГБ` : '';
    const vendor = gpuObj?.vendor ? `${gpuObj.vendor} ` : '';
    return `${standForm.gpuCount}× ${vendor}${standForm.gpuName}${vram}`;
  }, [standForm.gpuName, standForm.gpuCount, standForm.customHardware, catalogData.gpus]);

  const resolvedWizardImages = useMemo(() => {
    const picked = deployableImages.filter((e) => wizardSelectedImages.includes(e.fullImage));
    const list = picked.length > 0 ? picked : deployableImages.slice(0, 1);
    return list.map((matched) => {
      const regObj = registries.find((r) => r.id === matched?.registryId);
      return {
        ...matched,
        registryUser: regObj?.username || 'deploy-token-t1',
      };
    });
  }, [deployableImages, wizardSelectedImages, registries]);

  const resolvedWizardImage = resolvedWizardImages[0];

  const uniqueWizardRegistries = useMemo(() => {
    const map = new Map();
    for (const img of resolvedWizardImages) {
      if (img?.registryDomain && !map.has(img.registryDomain)) {
        map.set(img.registryDomain, img.registryUser || 'deploy-token-t1');
      }
    }
    return Array.from(map.entries()).map(([domain, user]) => ({ domain, user }));
  }, [resolvedWizardImages]);

  const composeEngineServices = resolvedWizardImages
    .map(
      (img, idx) => `  llm-engine${resolvedWizardImages.length > 1 ? `-${idx + 1}` : ''}:
    image: ${img.fullImage}
    restart: unless-stopped
    ports: ["${8000 + idx}:8000"]`
    )
    .join('\n\n');

  const manualComposeSnippet = `services:
${composeEngineServices}

  stand-agent:
    image: it-camp.innoca.local:5050/ai-configurator-t1/ai-configurator/stand-agent:9f3c2ab
    restart: unless-stopped
    network_mode: host
    environment:
      API_URL: "${apiBaseUrl}"
      AGENT_TOKEN: "${generatedToken}"
      MODELS_JSON: '${JSON.stringify(selectedModels)}'`;

  const dockerLoginLines = uniqueWizardRegistries
    .map((r) => `docker login ${r.domain} -u ${r.user}`)
    .join('\n');

  const dockerEngineRuns = resolvedWizardImages
    .map(
      (img, idx) =>
        `docker run -d --name llm-engine${resolvedWizardImages.length > 1 ? `-${idx + 1}` : ''} --gpus all -p ${8000 + idx}:8000 \\\n  ${img.fullImage}`
    )
    .join('\n\n');

  const manualDockerSnippet = `${dockerLoginLines}

${dockerEngineRuns}

docker run -d --name stand-agent --network host \\
  -e API_URL="${apiBaseUrl}" \\
  -e AGENT_TOKEN="${generatedToken}" \\
  -e MODELS_JSON='${JSON.stringify(selectedModels)}' \\
  it-camp.innoca.local:5050/ai-configurator-t1/ai-configurator/stand-agent:9f3c2ab`;

  const k3sRegistrySecrets = uniqueWizardRegistries
    .map(
      (
        r,
        idx
      ) => `kubectl -n stand create secret docker-registry registry${uniqueWizardRegistries.length > 1 ? `-${idx + 1}` : ''} \\
  --docker-server="${r.domain}" \\
  --docker-username="${r.user}" \\
  --docker-password="<REGISTRY_PASSWORD>"`
    )
    .join('\n\n');

  const manualK3sSnippet = `kubectl -n stand create secret generic stand-agent-token \\
  --from-literal=token="${generatedToken}"

${k3sRegistrySecrets}`;

  const currentSnippet =
    manualFormat === 'compose'
      ? manualComposeSnippet
      : manualFormat === 'docker'
        ? manualDockerSnippet
        : manualK3sSnippet;

  function openWizard() {
    setWizardStep(1);
    setDeployStep(0);
    setTab('connect');
  }

  function toggleModel(m) {
    setSelectedModels((prev) =>
      prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m]
    );
  }

  function addCustomModel() {
    const val = customModelInput.trim();
    if (!val) return;
    if (!selectedModels.includes(val)) {
      setSelectedModels((prev) => [...prev, val]);
    }
    setCustomModelInput('');
  }

  function attachExternalRegistryImage(
    formState,
    setFormState,
    setSelection,
    closeForm,
    archFallback
  ) {
    const cleanDom = formState.domain
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '');
    const cleanImg = formState.imageName.trim();
    if (!cleanDom || !cleanImg) return null;
    const reg = addRegistry({
      name: `Registry (${cleanDom.split('/')[0]})`,
      domain: cleanDom,
      username: formState.username.trim() || 'registry-user',
    });
    const createdImg = addEngineImage({
      name: cleanImg,
      tag: formState.imageTag.trim() || 'latest',
      registryId: reg.id,
      registryDomain: reg.domain,
      kind: formState.kind || 'gpu',
      arch: archFallback || 'Linux x86_64 / GPU',
    });
    setSelection((prev) =>
      prev.includes(createdImg.fullImage) ? prev : [...prev, createdImg.fullImage]
    );
    pushNotification({
      title: `Образ подключён из ${reg.domain.split('/')[0]}`,
      body: `${createdImg.name}:${createdImg.tag} добавлен в выборку`,
      kind: 'success',
    });
    setFormState({
      domain: '',
      username: '',
      password: '',
      imageName: 'vllm-openai',
      imageTag: 'v0.11.2',
      kind: 'gpu',
    });
    closeForm?.(false);
    return { ...createdImg, registryUser: reg.username };
  }

  function finalizeStandConnection() {
    let finalEnginesList = [...resolvedWizardImages];

    // Если пользователь заполнил поля внешнего Registry, но ещё не нажал «Добавить в выборку» — тоже учтём его!
    if (showWizardCustomReg && customReg.domain.trim() && customReg.imageName.trim()) {
      const added = attachExternalRegistryImage(
        customReg,
        setCustomReg,
        setWizardSelectedImages,
        setShowWizardCustomReg,
        resolvedHardwareLabel
      );
      if (added && !finalEnginesList.some((x) => x.fullImage === added.fullImage)) {
        finalEnginesList.push(added);
      }
    }

    const finalEngine = finalEnginesList[0];
    const hostVal = standForm.host.trim() || (connMode === 'ssh' ? '10.24.19.88' : '10.24.22.15');
    const nameVal =
      standForm.name.trim() ||
      (connMode === 'ssh' ? `gpu-node · ${hostVal}` : `manual-stand · ${hostVal}`);

    connectStand({
      name: nameVal,
      subtitle:
        connMode === 'ssh'
          ? `Подключён по SSH (${standForm.sshUser}@${hostVal}:${standForm.sshPort})`
          : 'Подключён вручную (Docker / k3s)',
      host: hostVal,
      mode: connMode,
      env: 'dev',
      hardware: resolvedHardwareLabel,
      gpuShort:
        standForm.gpuName === 'Своя конфигурация'
          ? resolvedHardwareLabel
          : standForm.gpuName === 'CPU (без GPU)'
            ? 'CPU Симулятор'
            : `${standForm.gpuCount}× ${standForm.gpuName}`,
      engineImage: finalEngine.fullImage,
      engineShort: `${finalEngine.name}:${finalEngine.tag}`,
      engines: finalEnginesList.map((e) => ({
        fullImage: e.fullImage,
        short: `${e.name}:${e.tag}`,
      })),
      registryDomain: finalEngine.registryDomain,
      registryUser: finalEngine.registryUser,
      models: selectedModels,
      tokenPreview: `${generatedToken.slice(0, 12)}••••••••${generatedToken.slice(-4)}`,
    });
  }

  function startSshDeployment() {
    if (deployStep > 0 && deployStep < 5) return;
    setDeployStep(1);
    let step = 1;
    deployTimerRef.current = setInterval(() => {
      step += 1;
      if (step >= 5) {
        clearInterval(deployTimerRef.current);
        deployTimerRef.current = null;
        setDeployStep(5);
        finalizeStandConnection();
      } else {
        setDeployStep(step);
      }
    }, 650);
  }

  function handleSaveRegistry(e) {
    e.preventDefault();
    if (!regForm.domain.trim()) return;
    const created = addRegistry({
      name: regForm.name,
      domain: regForm.domain,
      username: regForm.username,
    });
    pushNotification({
      title: `Registry подключён: ${created.domain}`,
      body: `Пользователь: ${created.username}`,
      kind: 'success',
    });
    setRegForm({ name: '', domain: '', username: '', password: '' });
    setAddRegOpen(false);
  }

  function handleSaveImage(e) {
    e.preventDefault();
    if (!imgForm.name.trim()) return;
    const reg = registries.find((r) => r.id === imgForm.registryId) || registries[0];
    const created = addEngineImage({
      name: imgForm.name,
      tag: imgForm.tag,
      registryId: reg.id,
      registryDomain: reg.domain,
      kind: imgForm.kind,
      arch: imgForm.arch,
      summary: imgForm.summary,
    });
    pushNotification({
      title: `Образ добавлен: ${created.name}:${created.tag}`,
      body: created.fullImage,
      kind: 'success',
    });
    setImgForm({
      registryId: registries[0]?.id || 'reg-t1',
      name: '',
      tag: 'latest',
      kind: 'gpu',
      arch: ARCH_OPTIONS[0],
      summary: '',
    });
    setAddImgOpen(false);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Лаконичная шапка */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Стенды</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Активных к заявкам: <b className="text-foreground tabular">{activeStands.length}</b> из{' '}
            {stands.length}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-9 rounded-lg gap-1.5"
            onClick={() => go('tests/requests')}
          >
            <Icon icon="solar:stopwatch-linear" className="text-base" />
            Заявки на стенд
          </Button>
          {canConnect && (
            <Button
              size="sm"
              className="h-9 rounded-lg gap-1.5 bg-foreground text-background hover:bg-foreground/90"
              onClick={openWizard}
            >
              <Icon icon="solar:add-circle-linear" className="text-base" />
              Подключить стенд
            </Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-5">
        <TabsList className="w-fit">
          <TabsTrigger value="pool" className="rounded-lg gap-1.5 text-xs sm:text-sm">
            <Icon icon="solar:server-square-linear" className="text-base" />
            Активные стенды ({stands.length})
          </TabsTrigger>
          <TabsTrigger value="connect" className="rounded-lg gap-1.5 text-xs sm:text-sm">
            <Icon icon="solar:plug-circle-linear" className="text-base" />
            Подключить стенд
          </TabsTrigger>
          <TabsTrigger value="registry" className="rounded-lg gap-1.5 text-xs sm:text-sm">
            <Icon icon="solar:layers-linear" className="text-base" />
            Образы и Registry
          </TabsTrigger>
        </TabsList>

        {/* Вкладка 1: Чистый список стендов с поиском и пагинацией */}
        <TabsContent value="pool" className="flex flex-col gap-3 mt-0">
          {stands.length > 0 && (
            <div className="relative max-w-sm">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                placeholder="Поиск стенда, хоста, GPU или модели…"
                value={standQuery}
                onChange={(e) => {
                  setStandQuery(e.target.value);
                  setStandPage(1);
                }}
                className="pl-9 h-9 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </div>
          )}

          {filteredStands.length === 0 ? (
            <Panel className="text-center py-12">
              <Icon
                icon="solar:server-minimalistic-linear"
                className="text-3xl text-muted-foreground mx-auto mb-2"
              />
              <div className="font-semibold">
                {stands.length === 0 ? 'Стенды не подключены' : 'Ничего не найдено'}
              </div>
              <p className="text-sm text-muted-foreground mt-1 mb-4">
                {stands.length === 0
                  ? 'Подключите сервер по SSH или разверните агент вручную.'
                  : 'Попробуйте изменить поисковый запрос.'}
              </p>
              {stands.length === 0 && (
                <Button size="sm" onClick={openWizard}>
                  Подключить стенд
                </Button>
              )}
            </Panel>
          ) : (
            pagedStands.map((s) => {
              const standEngines =
                s.engines?.length > 0
                  ? s.engines
                  : [{ fullImage: s.engineImage, short: s.engineShort }];
              return (
                <div
                  key={s.id}
                  className="rounded-2xl border border-border bg-background p-4 sm:p-5 flex flex-col gap-3 transition-colors hover:border-slate-300"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <EngineLogo name={s.engineShort} arch={s.hardware} size={36} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-[15px] text-foreground">{s.name}</h3>
                          <StandStatusBadge status={s.status} acceptingJobs={s.acceptingJobs} />
                          <span className="text-xs font-mono text-muted-foreground">{s.host}</span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span>{s.hardware}</span>
                          <span>·</span>
                          <span className="tabular">
                            Опрос: {s.lastPoll}
                            {s.latencyMs ? ` (${s.latencyMs} мс)` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 w-[104px] text-xs rounded-lg gap-1.5"
                        onClick={() => toggleStandJobs(s.id)}
                      >
                        <Icon
                          icon={
                            s.status === 'active' && s.acceptingJobs
                              ? 'solar:pause-circle-linear'
                              : 'solar:play-circle-linear'
                          }
                          className="text-sm"
                        />
                        {s.status === 'active' && s.acceptingJobs ? 'Пауза' : 'Включить'}
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs rounded-lg gap-1.5"
                        onClick={() => {
                          setEngineDialogStandId(s.id);
                          setSelectedStandImages(standEngines.map((e) => e.fullImage));
                          setModalImgQuery('');
                          setModalImgPage(1);
                          setShowModalCustomReg(false);
                        }}
                      >
                        <Icon icon="solar:box-minimalistic-linear" className="text-sm" />
                        Образы ({standEngines.length})
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs rounded-lg gap-1.5"
                        onClick={() => setLogsStandId(s.id)}
                      >
                        <Icon icon="solar:code-square-linear" className="text-sm" />
                        Логи
                      </Button>

                      {canDelete && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title="Удалить стенд"
                          className="text-muted-foreground hover:text-rose-700"
                          onClick={() => setConfirmDeleteStand(s)}
                        >
                          <Icon icon="solar:trash-bin-trash-linear" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Образы тестирования и модели стенда — чистая единая полоса */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 border-t border-border/60">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">Образы:</span>
                      {standEngines.map((eng) => (
                        <span
                          key={eng.fullImage}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-200 bg-white text-slate-800 text-[11px] font-mono font-medium"
                        >
                          <EngineLogo name={eng.short} arch={s.hardware} size={14} />
                          {eng.short}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">Модели:</span>
                      {(s.models || []).map((m) => (
                        <span
                          key={m}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                        >
                          {m}
                        </span>
                      ))}
                    </div>

                    <span className="ml-auto text-[11px] text-muted-foreground tabular">
                      Прогонов: {s.jobsDone}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <PaginationBar
              page={safeStandPage}
              pageSize={standPageSize}
              total={filteredStands.length}
              onPageChange={setStandPage}
              onPageSizeChange={setStandPageSize}
              pageSizes={[5, 10, 20]}
            />
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground gap-1.5 ml-auto"
              onClick={() => setDiagOpen(true)}
            >
              <Icon icon="solar:info-circle-linear" className="text-sm" />
              Шпаргалка по ошибкам агента
            </Button>
          </div>
        </TabsContent>

        {/* Вкладка 2: Широкий пошаговый мастер подключения (max-w-3xl, аккуратные окантовки) */}
        <TabsContent value="connect" className="mt-0">
          <div className="max-w-3xl mx-auto flex flex-col gap-4">
            {/* Индикатор 3 этапов без яркой голубой заливки */}
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { num: 1, title: '1. Подключение и GPU' },
                { num: 2, title: '2. Движок и модели' },
                { num: 3, title: '3. Запуск' },
              ].map((s) => {
                const active = wizardStep === s.num;
                const passed = wizardStep > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => s.num < wizardStep && setWizardStep(s.num)}
                    className={`py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold transition-colors text-center ${
                      active
                        ? 'border-foreground bg-background text-foreground'
                        : passed
                          ? 'border-emerald-500 bg-background text-emerald-700 cursor-pointer'
                          : 'border-border bg-background text-muted-foreground cursor-default'
                    }`}
                  >
                    {s.title}
                  </button>
                );
              })}
            </div>

            {/* Этап 1: Способ подключения и выбор GPU по поиску */}
            {wizardStep === 1 && (
              <Panel
                title="Подключение сервера и конфигурация GPU"
                sub="Выберите способ установки и укажите ускорители, установленные на узле."
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                  <button
                    type="button"
                    onClick={() => setConnMode('ssh')}
                    className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                      connMode === 'ssh'
                        ? 'border-foreground bg-background'
                        : 'border-border hover:border-slate-300 bg-background'
                    }`}
                  >
                    <Icon
                      icon="solar:shield-keyhole-linear"
                      className={`text-xl shrink-0 mt-0.5 ${
                        connMode === 'ssh' ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    />
                    <div>
                      <div className="font-semibold text-sm">По SSH (автоустановка)</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        Мастер сам установит движок и агент на сервер.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConnMode('manual')}
                    className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                      connMode === 'manual'
                        ? 'border-foreground bg-background'
                        : 'border-border hover:border-slate-300 bg-background'
                    }`}
                  >
                    <Icon
                      icon="solar:code-square-linear"
                      className={`text-xl shrink-0 mt-0.5 ${
                        connMode === 'manual' ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    />
                    <div>
                      <div className="font-semibold text-sm">Вручную (Docker / k3s)</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        Команда запуска и токен для закрытого контура.
                      </div>
                    </div>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field>
                    <FieldLabel>Название стенда</FieldLabel>
                    <Input
                      placeholder="gpu-cluster-02"
                      value={standForm.name}
                      onChange={(e) => setStandForm((f) => ({ ...f, name: e.target.value }))}
                      className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                    />
                  </Field>
                  <Field>
                    <FieldLabel>IP или домен</FieldLabel>
                    <Input
                      placeholder="10.24.19.88"
                      value={standForm.host}
                      onChange={(e) => setStandForm((f) => ({ ...f, host: e.target.value }))}
                      className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                    />
                  </Field>
                </div>

                {/* Выбор GPU по поиску с SVG + количество GPU */}
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px] gap-3.5 mt-3.5">
                  <Choice
                    id="stand-gpu-choice"
                    label="Ускоритель (GPU / CPU)"
                    options={gpuChoiceOptions}
                    value={standForm.gpuName}
                    placeholder="Поиск GPU (H100, H200, MetaX…)"
                    renderPrefix={(val) => {
                      const found = gpuChoiceOptions.find((o) => o.value === val);
                      return (
                        <GpuVendorLogo vendorOrName={`${found?.vendor || ''} ${val}`} size={20} />
                      );
                    }}
                    onChange={(v) => setStandForm((f) => ({ ...f, gpuName: v }))}
                  />
                  <Field>
                    <FieldLabel>Количество</FieldLabel>
                    <Select
                      value={standForm.gpuCount}
                      disabled={
                        standForm.gpuName === 'CPU (без GPU)' ||
                        standForm.gpuName === 'Своя конфигурация'
                      }
                      onValueChange={(v) => setStandForm((f) => ({ ...f, gpuCount: v }))}
                    >
                      <SelectTrigger className="w-full h-10 rounded-lg">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {['1', '2', '4', '8', '16'].map((cnt) => (
                          <SelectItem key={cnt} value={cnt}>
                            {cnt}× GPU
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                {standForm.gpuName === 'Своя конфигурация' && (
                  <Field className="mt-3.5">
                    <FieldLabel>Своя конфигурация оборудования</FieldLabel>
                    <Input
                      placeholder="Например: 4× RTX 5090 32 ГБ или 2× Intel Xeon · 128 ГБ RAM"
                      value={standForm.customHardware}
                      onChange={(e) =>
                        setStandForm((f) => ({ ...f, customHardware: e.target.value }))
                      }
                      className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                    />
                  </Field>
                )}

                {connMode === 'ssh' && (
                  <div className="mt-4 pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <Field>
                      <FieldLabel>Пользователь</FieldLabel>
                      <Input
                        value={standForm.sshUser}
                        onChange={(e) => setStandForm((f) => ({ ...f, sshUser: e.target.value }))}
                        className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Порт</FieldLabel>
                      <Input
                        value={standForm.sshPort}
                        onChange={(e) => setStandForm((f) => ({ ...f, sshPort: e.target.value }))}
                        className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Доступ</FieldLabel>
                      <Select
                        value={standForm.authMethod}
                        onValueChange={(v) => setStandForm((f) => ({ ...f, authMethod: v }))}
                      >
                        <SelectTrigger className="w-full h-10 rounded-lg">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="key">SSH-ключ</SelectItem>
                          <SelectItem value="password">Пароль</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field className="sm:col-span-3">
                      <FieldLabel>
                        {standForm.authMethod === 'key' ? 'Приватный SSH-ключ' : 'Пароль'}
                      </FieldLabel>
                      <Input
                        type={standForm.authMethod === 'password' ? 'password' : 'text'}
                        placeholder={
                          standForm.authMethod === 'key'
                            ? '-----BEGIN OPENSSH PRIVATE KEY----- ...'
                            : '••••••••••••'
                        }
                        value={standForm.sshSecret}
                        onChange={(e) => setStandForm((f) => ({ ...f, sshSecret: e.target.value }))}
                        className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                      />
                    </Field>
                  </div>
                )}

                <div className="flex justify-end mt-5">
                  <Button
                    onClick={() => setWizardStep(2)}
                    className="rounded-xl gap-1.5 bg-foreground text-background hover:bg-foreground/90"
                  >
                    Далее
                    <Icon icon="solar:alt-arrow-right-linear" />
                  </Button>
                </div>
              </Panel>
            )}

            {/* Этап 2: Комбинированный мультивыбор образов (наш Registry + внешние по логину/паролю) и модели */}
            {wizardStep === 2 && (
              <Panel
                title="Образы движка и модели"
                sub="Можно одновременно выбрать образы из нашего Registry Т1 и подключить образы из внешних Registry по логину и паролю."
              >
                {(() => {
                  const q = wizImgQuery.trim().toLowerCase();
                  const wizFiltered = q
                    ? deployableImages.filter(
                        (img) =>
                          img.name.toLowerCase().includes(q) ||
                          img.tag.toLowerCase().includes(q) ||
                          (img.arch || '').toLowerCase().includes(q) ||
                          (img.registryDomain || '').toLowerCase().includes(q)
                      )
                    : deployableImages;
                  const safeWizPage = Math.min(
                    wizImgPage,
                    Math.max(1, Math.ceil(wizFiltered.length / wizImgPageSize))
                  );
                  const wizShown = wizFiltered.slice(
                    (safeWizPage - 1) * wizImgPageSize,
                    safeWizPage * wizImgPageSize
                  );

                  return (
                    <div className="flex flex-col gap-3">
                      {/* Полоса выбранных образов (из нашего и внешних Registry вместе) */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">
                            Выбранные образы стенда ({wizardSelectedImages.length})
                          </span>
                          <span className="text-muted-foreground">
                            {uniqueWizardRegistries.length > 1
                              ? `${uniqueWizardRegistries.length} реестра (мульти-Registry)`
                              : uniqueWizardRegistries[0]?.domain.split('/')[0]}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {resolvedWizardImages.map((img) => {
                            const isT1 = img.registryId === 'reg-t1';
                            return (
                              <span
                                key={img.fullImage}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium shadow-2xs"
                              >
                                <EngineLogo
                                  name={img.name}
                                  arch={img.arch}
                                  kind={img.kind}
                                  size={16}
                                />
                                <span className="font-mono font-semibold text-slate-900">
                                  {img.name}:{shortTag(img.tag)}
                                </span>
                                <span className="text-[10px] px-1.5 py-0 rounded bg-slate-100 text-slate-600">
                                  {isT1 ? 'Т1' : img.registryDomain?.split('/')[0]}
                                </span>
                                {wizardSelectedImages.length > 1 && (
                                  <button
                                    type="button"
                                    aria-label={`Убрать ${img.name}`}
                                    onClick={() =>
                                      setWizardSelectedImages((prev) =>
                                        prev.filter((x) => x !== img.fullImage)
                                      )
                                    }
                                    className="text-slate-400 hover:text-rose-600 ml-0.5"
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <FieldLabel>Из каталога Registry (Т1 и подключённые)</FieldLabel>
                        <Button
                          type="button"
                          variant={showWizardCustomReg ? 'secondary' : 'outline'}
                          size="sm"
                          className="h-8 text-xs rounded-lg gap-1.5"
                          onClick={() => setShowWizardCustomReg((v) => !v)}
                        >
                          <Icon
                            icon={
                              showWizardCustomReg
                                ? 'solar:minus-circle-linear'
                                : 'solar:add-circle-linear'
                            }
                            className="text-sm"
                          />
                          Из внешнего Registry (логин / пароль)
                        </Button>
                      </div>

                      {showWizardCustomReg && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col gap-3">
                          <div className="text-xs font-semibold text-slate-800">
                            Подключить образ из приватного Registry и добавить к выбранным
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <Field className="sm:col-span-2">
                              <FieldLabel>Домен Registry *</FieldLabel>
                              <Input
                                placeholder="registry.company.ru:5050/ml"
                                value={customReg.domain}
                                onChange={(e) =>
                                  setCustomReg((r) => ({ ...r, domain: e.target.value }))
                                }
                                className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                              />
                            </Field>
                            <Field>
                              <FieldLabel>Логин</FieldLabel>
                              <Input
                                placeholder="deploy-token"
                                value={customReg.username}
                                onChange={(e) =>
                                  setCustomReg((r) => ({ ...r, username: e.target.value }))
                                }
                                className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                              />
                            </Field>
                            <Field>
                              <FieldLabel>Пароль / Токен</FieldLabel>
                              <Input
                                type="password"
                                placeholder="••••••••"
                                value={customReg.password}
                                onChange={(e) =>
                                  setCustomReg((r) => ({ ...r, password: e.target.value }))
                                }
                                className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                              />
                            </Field>
                            <Field>
                              <FieldLabel>Образ *</FieldLabel>
                              <Input
                                placeholder="vllm-openai"
                                value={customReg.imageName}
                                onChange={(e) =>
                                  setCustomReg((r) => ({ ...r, imageName: e.target.value }))
                                }
                                className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                              />
                            </Field>
                            <Field>
                              <FieldLabel>Тег</FieldLabel>
                              <Input
                                placeholder="v0.11.2"
                                value={customReg.imageTag}
                                onChange={(e) =>
                                  setCustomReg((r) => ({ ...r, imageTag: e.target.value }))
                                }
                                className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                              />
                            </Field>
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 text-xs rounded-lg"
                              onClick={() => setShowWizardCustomReg(false)}
                            >
                              Скрыть
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!customReg.domain.trim() || !customReg.imageName.trim()}
                              className="h-8 text-xs rounded-lg bg-foreground text-background hover:bg-foreground/90"
                              onClick={() =>
                                attachExternalRegistryImage(
                                  customReg,
                                  setCustomReg,
                                  setWizardSelectedImages,
                                  setShowWizardCustomReg,
                                  resolvedHardwareLabel
                                )
                              }
                            >
                              Подключить и добавить в выборку
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="relative">
                        <Icon
                          icon="solar:magnifer-linear"
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm"
                        />
                        <Input
                          placeholder="Поиск образа (vLLM, SGLang, MetaX, MindIE, симулятор…)"
                          value={wizImgQuery}
                          onChange={(e) => {
                            setWizImgQuery(e.target.value);
                            setWizImgPage(1);
                          }}
                          className="pl-9 h-9 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {wizShown.map((img) => {
                          const checked = wizardSelectedImages.includes(img.fullImage);
                          const isT1 = img.registryId === 'reg-t1';
                          return (
                            <label
                              key={img.id}
                              className={`flex items-center gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                                checked
                                  ? 'border-foreground bg-slate-50/70'
                                  : 'border-border bg-background hover:border-foreground/40'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setWizardSelectedImages((prev) =>
                                    prev.includes(img.fullImage)
                                      ? prev.length > 1
                                        ? prev.filter((x) => x !== img.fullImage)
                                        : prev
                                      : [...prev, img.fullImage]
                                  )
                                }
                                className="size-4 accent-foreground shrink-0"
                              />
                              <EngineLogo
                                name={img.name}
                                arch={img.arch}
                                kind={img.kind}
                                size={24}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-xs truncate">
                                    {img.name}:{shortTag(img.tag)}
                                  </span>
                                  <span className="text-[10px] px-1.5 py-0 rounded bg-slate-100 text-slate-500 shrink-0">
                                    {isT1 ? 'Т1' : img.registryDomain?.split('/')[0]}
                                  </span>
                                </div>
                                <div className="text-[11px] text-muted-foreground truncate">
                                  {img.arch}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>

                      {wizFiltered.length > wizImgPageSize && (
                        <PaginationBar
                          page={safeWizPage}
                          pageSize={wizImgPageSize}
                          total={wizFiltered.length}
                          onPageChange={setWizImgPage}
                        />
                      )}
                    </div>
                  );
                })()}

                <div className="mt-4 pt-4 border-t border-border">
                  <FieldLabel className="mb-2 block">Модели на стенде</FieldLabel>
                  <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {POPULAR_MODELS.map((m) => {
                      const active = selectedModels.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleModel(m)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                            active
                              ? 'border-foreground bg-foreground text-background'
                              : 'bg-background text-foreground border-border hover:border-slate-300'
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                    {selectedModels
                      .filter((m) => !POPULAR_MODELS.includes(m))
                      .map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleModel(m)}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium border border-foreground bg-foreground text-background"
                        >
                          {m} ×
                        </button>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Своя модель (например, Qwen/Qwen3-235B-A22B)"
                      value={customModelInput}
                      onChange={(e) => setCustomModelInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomModel();
                        }
                      }}
                      className="h-9 text-xs rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9"
                      onClick={addCustomModel}
                    >
                      Добавить
                    </Button>
                  </div>
                </div>

                <div className="flex justify-between mt-5">
                  <Button variant="outline" onClick={() => setWizardStep(1)} className="rounded-xl">
                    Назад
                  </Button>
                  <Button
                    onClick={() => {
                      setDeployStep(0);
                      setWizardStep(3);
                    }}
                    className="rounded-xl gap-1.5 bg-foreground text-background hover:bg-foreground/90"
                  >
                    Далее
                    <Icon icon="solar:alt-arrow-right-linear" />
                  </Button>
                </div>
              </Panel>
            )}

            {/* Этап 3: Запуск */}
            {wizardStep === 3 && (
              <Panel
                title={connMode === 'ssh' ? 'Установка и запуск по SSH' : 'Ручной запуск агента'}
                sub={
                  connMode === 'ssh'
                    ? `${standForm.sshUser}@${standForm.host || '10.24.19.88'} · ${resolvedHardwareLabel}`
                    : `${resolvedHardwareLabel} · ${resolvedWizardImage?.name}:${shortTag(resolvedWizardImage?.tag)}`
                }
              >
                {connMode === 'ssh' ? (
                  <>
                    <div className="flex flex-col gap-2 mb-4">
                      {[
                        { step: 1, title: 'Проверка SSH, Docker и GPU' },
                        {
                          step: 2,
                          title: `Авторизация в Registry (${uniqueWizardRegistries.map((r) => r.domain.split('/')[0]).join(', ')})`,
                        },
                        {
                          step: 3,
                          title: `Запуск образов (${resolvedWizardImages.map((i) => `${i.name}:${shortTag(i.tag)}`).join(', ')})`,
                        },
                        { step: 4, title: 'Старт stand-agent и регистрация в пуле' },
                      ].map((item) => {
                        const done = deployStep > item.step || deployStep === 5;
                        const current = deployStep === item.step;
                        return (
                          <div
                            key={item.step}
                            className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 transition-colors ${
                              done
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                : current
                                  ? 'bg-slate-50 border-foreground text-foreground'
                                  : 'bg-slate-50/50 border-border text-muted-foreground'
                            }`}
                          >
                            <Icon
                              icon={
                                done
                                  ? 'solar:check-circle-linear'
                                  : current
                                    ? 'solar:refresh-linear'
                                    : 'solar:server-minimalistic-linear'
                              }
                              className={`text-base shrink-0 ${
                                done
                                  ? 'text-emerald-600'
                                  : current
                                    ? 'text-foreground animate-spin'
                                    : 'text-muted-foreground'
                              }`}
                            />
                            <span className="font-medium">{item.title}</span>
                          </div>
                        );
                      })}
                    </div>

                    {deployStep === 5 ? (
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs flex flex-col gap-3">
                        <div className="font-bold text-emerald-800 flex items-center gap-1.5 text-sm">
                          <Icon icon="solar:check-circle-linear" className="text-lg" />
                          Стенд подключён и активен к заявкам
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            className="bg-foreground text-background hover:bg-foreground/90"
                            onClick={() => setTab('pool')}
                          >
                            Открыть стенды
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => go('tests/requests')}>
                            К заявкам
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-between gap-2">
                        <Button
                          variant="outline"
                          disabled={deployStep > 0}
                          onClick={() => setWizardStep(2)}
                          className="rounded-xl"
                        >
                          Назад
                        </Button>
                        <Button
                          className="flex-1 rounded-xl gap-2 bg-foreground text-background hover:bg-foreground/90"
                          disabled={deployStep > 0 && deployStep < 5}
                          onClick={startSshDeployment}
                        >
                          <Icon icon="solar:plug-circle-linear" className="text-lg" />
                          {deployStep > 0 ? 'Установка…' : 'Установить и подключить'}
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="rounded-xl bg-slate-50 border border-border p-3 mb-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] text-muted-foreground">AGENT_TOKEN</div>
                        <div className="font-mono text-xs font-semibold truncate">
                          {generatedToken}
                        </div>
                      </div>
                      <CopyButton text={generatedToken} label="Токен" />
                    </div>

                    <div className="flex gap-1.5 mb-2.5">
                      {[
                        { id: 'compose', label: 'docker-compose' },
                        { id: 'docker', label: 'Docker CLI' },
                        { id: 'k3s', label: 'k3s' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setManualFormat(f.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                            manualFormat === f.id
                              ? 'border-foreground bg-foreground text-background'
                              : 'border-border bg-background text-foreground hover:border-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Светлый аккуратный блок кода с шапкой и кнопкой копирования */}
                    <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden">
                      <div className="px-4 py-2 bg-white border-b border-slate-200/80 flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500">
                          {manualFormat === 'compose'
                            ? 'docker-compose.yml'
                            : manualFormat === 'docker'
                              ? 'Команды запуска Docker'
                              : 'Манифест секретов k3s'}
                        </span>
                        <CopyButton text={currentSnippet} />
                      </div>
                      <pre className="pleasant-code p-4 text-[12.5px] text-slate-800 leading-relaxed overflow-auto max-h-64 whitespace-pre-wrap break-all">
                        {currentSnippet}
                      </pre>
                    </div>

                    <div className="flex justify-between gap-2 mt-4">
                      <Button
                        variant="outline"
                        onClick={() => setWizardStep(2)}
                        className="rounded-xl"
                      >
                        Назад
                      </Button>
                      <Button
                        className="flex-1 rounded-xl gap-2 bg-foreground text-background hover:bg-foreground/90"
                        onClick={() => {
                          finalizeStandConnection();
                          setTab('pool');
                        }}
                      >
                        <Icon icon="solar:check-circle-linear" className="text-lg" />Я запустил —
                        активировать стенд
                      </Button>
                    </div>
                  </>
                )}
              </Panel>
            )}
          </div>
        </TabsContent>

        {/* Вкладка 3: Образы движков и Registry */}
        <TabsContent value="registry" className="flex flex-col gap-6 mt-0">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold">Подключённые Docker Registry</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Icon
                    icon="solar:magnifer-linear"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm"
                  />
                  <Input
                    placeholder="Поиск Registry…"
                    value={regQuery}
                    onChange={(e) => {
                      setRegQuery(e.target.value);
                      setRegPage(1);
                    }}
                    className="pl-8 h-8 text-xs rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-lg gap-1.5"
                  onClick={() => setAddRegOpen(true)}
                >
                  <Icon icon="solar:add-circle-linear" />
                  Добавить Registry
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pagedRegistries.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-border bg-background p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 grid place-items-center shrink-0">
                      <Icon icon="solar:server-square-cloud-linear" className="text-lg" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{r.name}</div>
                      <div className="font-mono text-xs text-muted-foreground truncate">
                        {r.domain}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Пользователь:{' '}
                        <span className="font-mono text-foreground">{r.username}</span>
                      </div>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] shrink-0"
                  >
                    {r.latencyMs} мс
                  </Badge>
                </div>
              ))}
            </div>

            <PaginationBar
              page={safeRegPage}
              pageSize={regPageSize}
              total={filteredRegistries.length}
              onPageChange={setRegPage}
              onPageSizeChange={setRegPageSize}
              pageSizes={[4, 8, 12]}
            />
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold">Каталог образов движков</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Icon
                    icon="solar:magnifer-linear"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm"
                  />
                  <Input
                    placeholder="Поиск образа…"
                    value={imgQuery}
                    onChange={(e) => {
                      setImgQuery(e.target.value);
                      setImgPage(1);
                    }}
                    className="pl-8 h-8 text-xs rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                  />
                </div>
                <Button
                  size="sm"
                  className="h-8 rounded-lg gap-1.5 bg-foreground text-background hover:bg-foreground/90"
                  onClick={() => setAddImgOpen(true)}
                >
                  <Icon icon="solar:add-circle-linear" />
                  Добавить образ
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {pagedImages.map((img) => (
                <div
                  key={img.id}
                  className="rounded-2xl border border-border bg-background p-4 flex flex-col gap-2.5 justify-between"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EngineLogo name={img.name} arch={img.arch} kind={img.kind} size={28} />
                        <div className="min-w-0">
                          <div className="font-bold text-sm truncate">{img.name}</div>
                          <div className="font-mono text-xs text-muted-foreground truncate">
                            {img.tag}
                          </div>
                        </div>
                      </div>
                      <ImageKindBadge kind={img.kind} />
                    </div>
                    <div className="text-xs text-muted-foreground leading-relaxed">
                      {img.summary}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border/60 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="truncate mr-2">{img.arch}</span>
                    <span className="tabular font-medium shrink-0">{img.size}</span>
                  </div>
                </div>
              ))}
            </div>

            <PaginationBar
              page={safeImgPage}
              pageSize={imgPageSize}
              total={filteredImages.length}
              onPageChange={setImgPage}
              onPageSizeChange={setImgPageSize}
              pageSizes={[6, 12, 24]}
            />
          </div>
        </TabsContent>
      </Tabs>

      {/* Диалог: Логи агента */}
      <Dialog open={Boolean(logsStand)} onOpenChange={(o) => !o && setLogsStandId(null)}>
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="sm:max-w-[860px] max-h-[90vh] overflow-y-auto w-full"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Icon icon="solar:code-square-linear" className="text-foreground shrink-0" />
              <span className="truncate">Логи агента: {logsStand?.name}</span>
            </DialogTitle>
          </DialogHeader>
          {logsStand && (
            <div className="flex flex-col gap-3.5 min-w-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#edf3fa]/75 rounded-xl px-4 py-3">
                <div className="min-w-0">
                  <div className="text-slate-500">Хост</div>
                  <div className="pleasant-code font-semibold text-slate-900 truncate mt-0.5">
                    {logsStand.host}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500">API</div>
                  <div className="pleasant-code font-semibold text-slate-900 truncate mt-0.5">
                    {logsStand.apiUrl}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500">Токен</div>
                  <div className="pleasant-code font-semibold text-slate-900 truncate mt-0.5">
                    {logsStand.tokenPreview}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500">Агент</div>
                  <div className="pleasant-code font-semibold text-slate-900 truncate mt-0.5">
                    {logsStand.agentVersion}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden">
                <div className="px-4 py-2.5 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Журнал событий ({(logsStand.logs || []).length})
                  </span>
                  <CopyButton text={(logsStand.logs || []).join('\n')} label="Скопировать логи" />
                </div>
                <div className="divide-y divide-slate-200/60 max-h-80 overflow-y-auto">
                  {(logsStand.logs || []).map((line, idx) => {
                    const entry = parseLogEntry(line);
                    return (
                      <div
                        key={idx}
                        className="px-4 py-3 flex items-baseline gap-3 text-[13px] leading-relaxed hover:bg-white transition-colors"
                      >
                        <span className="inline-flex items-center gap-2 shrink-0 w-[74px]">
                          <span
                            className={`size-2 rounded-full shrink-0 ${
                              entry.tone === 'ok'
                                ? 'bg-emerald-500'
                                : entry.tone === 'warn'
                                  ? 'bg-amber-500'
                                  : 'bg-sky-500'
                            }`}
                          />
                          <span className="tabular-nums text-xs font-medium text-slate-400">
                            {entry.time}
                          </span>
                        </span>
                        <div className="text-slate-800 min-w-0 flex-1 break-words">
                          {renderFormattedLogBody(entry.body)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLogsStandId(null)}>
              Закрыть
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Диалог: Управление образами тестирования на стенде (поддержка нескольких образов + поиск и пагинация) */}
      <Dialog
        open={Boolean(engineDialogStand)}
        onOpenChange={(o) => !o && setEngineDialogStandId(null)}
      >
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="sm:max-w-[800px] max-h-[90vh] overflow-y-auto w-full gap-4"
        >
          <DialogHeader>
            <DialogTitle>Образы тестирования на стенде</DialogTitle>
          </DialogHeader>
          {engineDialogStand &&
            (() => {
              const effectivePageSize = showModalCustomReg ? 3 : modalImgPageSize;
              const q = modalImgQuery.trim().toLowerCase();
              const modalFiltered = q
                ? deployableImages.filter(
                    (img) =>
                      img.name.toLowerCase().includes(q) ||
                      img.tag.toLowerCase().includes(q) ||
                      (img.arch || '').toLowerCase().includes(q) ||
                      (img.summary || '').toLowerCase().includes(q)
                  )
                : deployableImages;
              const safeModalPage = Math.min(
                modalImgPage,
                Math.max(1, Math.ceil(modalFiltered.length / effectivePageSize))
              );
              const modalShown = modalFiltered.slice(
                (safeModalPage - 1) * effectivePageSize,
                safeModalPage * effectivePageSize
              );

              const toggleStandImg = (fullImg) => {
                setSelectedStandImages((prev) =>
                  prev.includes(fullImg)
                    ? prev.length > 1
                      ? prev.filter((x) => x !== fullImg)
                      : prev
                    : [...prev, fullImg]
                );
              };

              return (
                <div className="flex flex-col gap-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Стенд: <b className="text-foreground">{engineDialogStand.name}</b> ·
                      комбинируйте образы из нашего Registry и внешних Registry
                    </span>
                    <Button
                      type="button"
                      variant={showModalCustomReg ? 'secondary' : 'outline'}
                      size="sm"
                      className="h-8 text-xs rounded-lg gap-1.5 text-foreground"
                      onClick={() => setShowModalCustomReg((v) => !v)}
                    >
                      <Icon
                        icon={
                          showModalCustomReg
                            ? 'solar:minus-circle-linear'
                            : 'solar:add-circle-linear'
                        }
                        className="text-sm"
                      />
                      Из своего Registry (логин / пароль)
                    </Button>
                  </div>

                  {showModalCustomReg && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col gap-3">
                      <div className="text-xs font-semibold text-slate-800">
                        Подключить образ из внешнего Registry и включить на этом стенде
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <Field className="sm:col-span-2">
                          <FieldLabel>Домен Registry *</FieldLabel>
                          <Input
                            placeholder="registry.company.ru:5050/ml"
                            value={modalCustomReg.domain}
                            onChange={(e) =>
                              setModalCustomReg((r) => ({ ...r, domain: e.target.value }))
                            }
                            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                          />
                        </Field>
                        <Field>
                          <FieldLabel>Логин</FieldLabel>
                          <Input
                            placeholder="deploy-token"
                            value={modalCustomReg.username}
                            onChange={(e) =>
                              setModalCustomReg((r) => ({ ...r, username: e.target.value }))
                            }
                            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                          />
                        </Field>
                        <Field>
                          <FieldLabel>Пароль / Токен</FieldLabel>
                          <Input
                            type="password"
                            placeholder="••••••••"
                            value={modalCustomReg.password}
                            onChange={(e) =>
                              setModalCustomReg((r) => ({ ...r, password: e.target.value }))
                            }
                            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                          />
                        </Field>
                        <Field>
                          <FieldLabel>Образ *</FieldLabel>
                          <Input
                            placeholder="vllm-openai"
                            value={modalCustomReg.imageName}
                            onChange={(e) =>
                              setModalCustomReg((r) => ({ ...r, imageName: e.target.value }))
                            }
                            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                          />
                        </Field>
                        <Field>
                          <FieldLabel>Тег</FieldLabel>
                          <Input
                            placeholder="v0.11.2"
                            value={modalCustomReg.imageTag}
                            onChange={(e) =>
                              setModalCustomReg((r) => ({ ...r, imageTag: e.target.value }))
                            }
                            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-foreground"
                          />
                        </Field>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs rounded-lg"
                          onClick={() => setShowModalCustomReg(false)}
                        >
                          Скрыть
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            !modalCustomReg.domain.trim() || !modalCustomReg.imageName.trim()
                          }
                          className="h-8 text-xs rounded-lg bg-foreground text-background hover:bg-foreground/90"
                          onClick={() =>
                            attachExternalRegistryImage(
                              modalCustomReg,
                              setModalCustomReg,
                              setSelectedStandImages,
                              setShowModalCustomReg,
                              engineDialogStand.hardware
                            )
                          }
                        >
                          Подключить и выбрать
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="relative">
                    <Icon
                      icon="solar:magnifer-linear"
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm"
                    />
                    <Input
                      placeholder="Поиск образа по названию, тегу или GPU…"
                      value={modalImgQuery}
                      onChange={(e) => {
                        setModalImgQuery(e.target.value);
                        setModalImgPage(1);
                      }}
                      className="pl-9 h-9 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    {modalShown.length === 0 ? (
                      <div className="py-8 text-center text-xs text-muted-foreground">
                        Образы не найдены
                      </div>
                    ) : (
                      modalShown.map((img) => {
                        const checked = selectedStandImages.includes(img.fullImage);
                        return (
                          <label
                            key={img.id}
                            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
                              checked
                                ? 'border-foreground bg-slate-50/70'
                                : 'border-border bg-background hover:border-foreground/40'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleStandImg(img.fullImage)}
                                className="size-4 accent-foreground shrink-0"
                              />
                              <EngineLogo
                                name={img.name}
                                arch={img.arch}
                                kind={img.kind}
                                size={28}
                              />
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5">
                                  <span className="font-semibold text-sm truncate">
                                    {img.name}:{img.tag}
                                  </span>
                                  <span className="text-[10px] px-1.5 py-0 rounded bg-slate-100 text-slate-600 shrink-0">
                                    {img.registryId === 'reg-t1'
                                      ? 'Т1'
                                      : img.registryDomain?.split('/')[0]}
                                  </span>
                                </span>
                                <span className="block text-xs text-muted-foreground truncate">
                                  {img.arch}
                                </span>
                              </span>
                            </span>

                            <span className="flex items-center gap-2 shrink-0">
                              <ImageKindBadge kind={img.kind} />
                              <span className="text-xs text-muted-foreground tabular w-14 text-right">
                                {img.size}
                              </span>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  <PaginationBar
                    page={safeModalPage}
                    pageSize={effectivePageSize}
                    total={modalFiltered.length}
                    onPageChange={setModalImgPage}
                  />
                </div>
              );
            })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEngineDialogStandId(null)}>
              Отмена
            </Button>
            <Button
              className="bg-foreground text-background hover:bg-foreground/90"
              onClick={() => {
                const chosenList = deployableImages.filter((e) =>
                  selectedStandImages.includes(e.fullImage)
                );
                if (chosenList.length > 0 && engineDialogStand) {
                  const primary = chosenList[0];
                  const reg = registries.find((r) => r.id === primary.registryId);
                  updateStandEngine(engineDialogStand.id, {
                    engineImage: primary.fullImage,
                    engineShort: `${primary.name}:${primary.tag}`,
                    engines: chosenList.map((c) => ({
                      fullImage: c.fullImage,
                      short: `${c.name}:${c.tag}`,
                    })),
                    registryDomain: primary.registryDomain,
                    registryUser: reg?.username,
                  });
                }
                setEngineDialogStandId(null);
              }}
            >
              Сохранить образы ({selectedStandImages.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Диалог: Шпаргалка по ошибкам */}
      <Dialog open={diagOpen} onOpenChange={setDiagOpen}>
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="sm:max-w-[760px] w-full"
        >
          <DialogHeader>
            <DialogTitle>Шпаргалка по диагностике агента</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2.5 max-h-96 overflow-y-auto">
            {AGENT_DIAGNOSTICS.map((d) => (
              <div
                key={d.symptom}
                className="rounded-xl bg-slate-50 border border-border p-3 text-xs"
              >
                <div className="font-mono font-semibold text-rose-700">{d.symptom}</div>
                <div className="text-muted-foreground mt-1">{d.cause}</div>
                <div className="text-foreground font-medium mt-1">→ {d.fix}</div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiagOpen(false)}>
              Закрыть
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Диалог: Добавление Docker Registry */}
      <Dialog open={addRegOpen} onOpenChange={setAddRegOpen}>
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="sm:max-w-[640px] w-full"
        >
          <DialogHeader>
            <DialogTitle>Подключить Docker Registry</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveRegistry} className="flex flex-col gap-3">
            <Field>
              <FieldLabel>Название</FieldLabel>
              <Input
                placeholder="Корпоративный Harbor / GitLab Registry"
                value={regForm.name}
                onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))}
                className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </Field>
            <Field>
              <FieldLabel>Домен Registry *</FieldLabel>
              <Input
                required
                placeholder="registry.company.ru:5050/ai"
                value={regForm.domain}
                onChange={(e) => setRegForm((f) => ({ ...f, domain: e.target.value }))}
                className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field>
                <FieldLabel>Пользователь</FieldLabel>
                <Input
                  placeholder="deploy-token"
                  value={regForm.username}
                  onChange={(e) => setRegForm((f) => ({ ...f, username: e.target.value }))}
                  className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
              <Field>
                <FieldLabel>Пароль / Токен</FieldLabel>
                <Input
                  type="password"
                  placeholder="••••••••"
                  value={regForm.password}
                  onChange={(e) => setRegForm((f) => ({ ...f, password: e.target.value }))}
                  className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
            </div>
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => setAddRegOpen(false)}>
                Отмена
              </Button>
              <Button
                type="submit"
                className="bg-foreground text-background hover:bg-foreground/90"
              >
                Подключить
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Диалог: Добавление образа движка (Совместимость — с поиском, пагинацией и SVG) */}
      <Dialog open={addImgOpen} onOpenChange={setAddImgOpen}>
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="sm:max-w-[660px] w-full"
        >
          <DialogHeader>
            <DialogTitle>Добавить образ движка</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveImage} className="flex flex-col gap-3">
            <Field>
              <FieldLabel>Реестр (Registry)</FieldLabel>
              <Select
                value={imgForm.registryId}
                onValueChange={(v) => setImgForm((f) => ({ ...f, registryId: v }))}
              >
                <SelectTrigger className="w-full min-w-0 h-10 rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {registries.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-3 gap-2.5">
              <Field className="col-span-2">
                <FieldLabel>Репозиторий *</FieldLabel>
                <Input
                  required
                  placeholder="engines/vllm-openai"
                  value={imgForm.name}
                  onChange={(e) => setImgForm((f) => ({ ...f, name: e.target.value }))}
                  className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
              <Field>
                <FieldLabel>Тег</FieldLabel>
                <Input
                  placeholder="v0.11.2"
                  value={imgForm.tag}
                  onChange={(e) => setImgForm((f) => ({ ...f, tag: e.target.value }))}
                  className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field>
                <FieldLabel>Тип</FieldLabel>
                <Select
                  value={imgForm.kind}
                  onValueChange={(v) => setImgForm((f) => ({ ...f, kind: v }))}
                >
                  <SelectTrigger className="w-full h-10 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gpu">GPU Движок</SelectItem>
                    <SelectItem value="sim">Симулятор CPU</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Choice
                id="add-img-arch"
                label="Совместимость"
                options={ARCH_OPTIONS}
                value={imgForm.arch}
                placeholder="Поиск платформы / GPU…"
                renderPrefix={(val) => <GpuVendorLogo vendorOrName={val} size={20} />}
                onChange={(v) => setImgForm((f) => ({ ...f, arch: v }))}
              />
            </div>
            <Field>
              <FieldLabel>Описание</FieldLabel>
              <Input
                placeholder="Краткое описание"
                value={imgForm.summary}
                onChange={(e) => setImgForm((f) => ({ ...f, summary: e.target.value }))}
                className="h-10 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </Field>
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => setAddImgOpen(false)}>
                Отмена
              </Button>
              <Button
                type="submit"
                className="bg-foreground text-background hover:bg-foreground/90"
              >
                Добавить
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Диалог: Подтверждение удаления стенда */}
      <Dialog
        open={Boolean(confirmDeleteStand)}
        onOpenChange={(o) => !o && setConfirmDeleteStand(null)}
      >
        <DialogContent className="sm:max-w-sm w-full">
          <DialogHeader>
            <DialogTitle>Удалить стенд?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Стенд <b className="text-foreground">{confirmDeleteStand?.name}</b> (
            {confirmDeleteStand?.host}) перестанет принимать новые заявки.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteStand(null)}>
              Отмена
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (confirmDeleteStand) removeStand(confirmDeleteStand.id);
                setConfirmDeleteStand(null);
              }}
            >
              Удалить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
