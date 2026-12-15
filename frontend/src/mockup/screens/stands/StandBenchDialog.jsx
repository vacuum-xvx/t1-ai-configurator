// Чистый диалог живого бенчмарка на стенде:
// - Выпадающий список моделей с SVG-иконками и поддержкой ручного ввода HF ID
// - Основные параметры на виду, SSH / GPU util и кэш моделей — в аккуратных раскрывающихся блоках
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { ModelLogo } from '../../components/ModelLogo';
import { ModelCombobox } from './ModelCombobox';
import { useBenchModels } from './benchModels';
import { INSTALLER_API } from './utils';

export function StandBenchDialog({
  stand,
  defaultSshUser = 'root',
  defaultSshPort = '22',
  onClose,
}) {
  const [form, setForm] = useState({
    model: 'deepseek-ai/DeepSeek-R1-Distill-Llama-8B',
    quant: 'bf16',
    tp: '1',
    numPrompts: '50',
    maxModelLen: '4096',
    gpuUtil: '0.90',
    sshPort: defaultSshPort,
    sshUser: defaultSshUser,
  });
  const [benchState, setBenchState] = useState({
    status: 'idle',
    jobId: null,
    logs: [],
    metrics: null,
    error: '',
  });
  const benchModels = useBenchModels();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [cacheOpen, setCacheOpen] = useState(false);
  const [confirmDeleteDir, setConfirmDeleteDir] = useState(null);
  const [cacheState, setCacheState] = useState({
    loading: false,
    deletingDir: null,
    freeGb: null,
    totalGb: null,
    models: [],
    error: '',
  });
  // Запускаем только известную модель: из списка, найденную на Hugging Face или уже скачанную на стенд
  const modelKnown =
    benchModels.some((m) => m.id === form.model) ||
    cacheState.models.some((m) => m.name === form.model);

  const timerRef = useRef(null);
  const logRef = useRef(null);

  useEffect(() => {
    if (!stand) return;
    const m = String(stand.subtitle || '').match(/\(([^@]+)@([^:]+):(\d+)\)/);
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(`stand_bench_${stand.id}`) || '{}');
    } catch {
      /* ignore */
    }
    const mCount = String(stand.hardware || stand.gpuShort || '').match(/(\d+)\s*[×x]/i);
    const detectedGpuCount = mCount ? mCount[1] : '1';
    setForm({
      model:
        saved.model ||
        (stand.models || []).find((x) => x.includes('/')) ||
        'deepseek-ai/DeepSeek-R1-Distill-Llama-8B',
      quant: saved.quant || 'bf16',
      tp: saved.tp || detectedGpuCount,
      numPrompts: saved.numPrompts || '50',
      maxModelLen: saved.maxModelLen || '4096',
      gpuUtil: saved.gpuUtil || '0.90',
      sshUser: saved.sshUser || stand.sshUser || m?.[1] || defaultSshUser || 'root',
      sshPort: saved.sshPort || stand.sshPort || m?.[3] || defaultSshPort || '22',
    });
    setBenchState({ status: 'idle', jobId: null, logs: [], metrics: null, error: '' });
    setCacheState({
      loading: false,
      deletingDir: null,
      freeGb: null,
      totalGb: null,
      models: [],
      error: '',
    });
    setConfirmDeleteDir(null);
    setAdvancedOpen(false);
    setCacheOpen(false);
  }, [stand, defaultSshUser, defaultSshPort]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [benchState.logs]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const persistForm = (next) => {
    setForm(next);
    if (stand) {
      try {
        localStorage.setItem(`stand_bench_${stand.id}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  // Оценка VRAM и места на диске
  const mVram = String(stand?.hardware || '').match(/(\d+)\s*ГБ/i);
  const perGpuVramGb = mVram ? parseInt(mVram[1], 10) : 32;
  const tpCount = Math.max(1, parseInt(form.tp, 10) || 1);
  const totalVramGb = perGpuVramGb * tpCount;

  const mSize = form.model.match(/(\d+(?:\.\d+)?)\s*[bB]\b/);
  const paramsB = mSize ? parseFloat(mSize[1]) : 0;
  const isPreQuant = /awq|gptq|int4|fp8/i.test(form.model);
  const estDiskGb = paramsB ? Math.ceil(paramsB * (isPreQuant ? 0.7 : 2.0) + 3) : 0;
  const estVramGb = paramsB
    ? Math.ceil(
        paramsB *
          (form.quant === 'awq' || /awq|int4|gptq/i.test(form.model)
            ? 0.65
            : form.quant === 'fp8'
              ? 1.15
              : 2.15)
      )
    : 0;
  const vramAvail = Math.round(totalVramGb * (Number(form.gpuUtil) || 0.9));
  const vramRisk = paramsB > 0 && estVramGb > vramAvail;
  const alreadyCached = cacheState.models.some(
    (x) => x.name.toLowerCase() === form.model.trim().toLowerCase()
  );
  const diskRisk = !alreadyCached && cacheState.freeGb != null && estDiskGb > cacheState.freeGb;

  async function loadCache() {
    if (!stand) return;
    setCacheOpen(true);
    setCacheState((c) => ({ ...c, loading: true, error: '' }));
    try {
      const r = await fetch(`${INSTALLER_API}/api/cache/list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          standId: stand.id,
          host: stand.host,
          port: form.sshPort,
          user: form.sshUser,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setCacheState({
        loading: false,
        deletingDir: null,
        freeGb: d.freeGb,
        totalGb: d.totalGb,
        models: d.models || [],
        error: '',
      });
    } catch (e) {
      setCacheState((c) => ({ ...c, loading: false, error: String(e?.message || e) }));
    }
  }

  async function deleteCachedModel(m) {
    if (!stand) return;
    setCacheState((c) => ({ ...c, deletingDir: m.dir, error: '' }));
    setConfirmDeleteDir(null);
    try {
      const r = await fetch(`${INSTALLER_API}/api/cache/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          standId: stand.id,
          host: stand.host,
          port: form.sshPort,
          user: form.sshUser,
          dir: m.dir,
        }),
      });
      if (!r.ok) {
        const errD = await r.json().catch(() => ({}));
        throw new Error(errD.error || `HTTP ${r.status}`);
      }
      await loadCache();
    } catch (e) {
      setCacheState((c) => ({
        ...c,
        deletingDir: null,
        error: `Ошибка удаления: ${e?.message || e}`,
      }));
    }
  }

  async function startBench() {
    if (!stand) return;
    persistForm(form);
    setBenchState({
      status: 'running',
      jobId: null,
      logs: ['Запуск бенчмарка…'],
      metrics: null,
      error: '',
    });
    try {
      const res = await fetch(`${INSTALLER_API}/api/bench`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          standId: stand.id,
          containerName: stand.containerName || 'llm-engine',
          host: stand.host,
          port: form.sshPort,
          user: form.sshUser,
          model: form.model,
          quant: form.quant,
          tp: Math.max(1, Number(form.tp) || 1),
          numPrompts: Number(form.numPrompts) || 50,
          maxModelLen: Number(form.maxModelLen) || 4096,
          gpuUtil: Number(form.gpuUtil) || 0.9,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const jobId = data.jobId;
      setBenchState((prev) => ({ ...prev, jobId }));
      timerRef.current = setInterval(async () => {
        try {
          const p = await fetch(`${INSTALLER_API}/api/bench/${jobId}`);
          const job = await p.json();
          setBenchState({
            status: job.status,
            jobId,
            logs: job.logs || [],
            metrics: job.metrics || null,
            error: job.error || '',
          });
          if (job.status === 'done' || job.status === 'error' || job.status === 'cancelled') {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
        } catch (err) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          setBenchState((prev) => ({ ...prev, status: 'error', error: String(err) }));
        }
      }, 1000);
    } catch (err) {
      setBenchState({
        status: 'error',
        jobId: null,
        logs: [],
        metrics: null,
        error: `Ошибка: ${err?.message || err}`,
      });
    }
  }

  async function cancelBench() {
    if (benchState.jobId) {
      try {
        await fetch(`${INSTALLER_API}/api/bench/${benchState.jobId}/cancel`, { method: 'POST' });
      } catch {
        /* ignore */
      }
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setBenchState((prev) => ({ ...prev, status: 'cancelled', error: 'Тест остановлен' }));
  }

  return (
    <Dialog
      open={Boolean(stand)}
      onOpenChange={(o) => {
        if (!o) {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          onClose();
        }
      }}
    >
      <DialogContent
        className="sm:max-w-3xl w-[95vw] max-h-[90vh] overflow-y-auto"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2">
            <Icon icon="solar:bolt-linear" className="text-lg text-sky-600 shrink-0" />
            <span className="truncate">Бенчмарк: {stand?.name}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3.5 text-xs min-w-0">
          {/* Модель и разрядность */}
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_210px] gap-3">
            <div>
              <div className="text-slate-500 mb-1.5 font-medium">Модель (HuggingFace ID)</div>
              <ModelCombobox
                value={form.model}
                totalVramGb={totalVramGb}
                onChange={(val) => persistForm({ ...form, model: val })}
                onSelectItem={(item) => persistForm({ ...form, model: item.id, quant: item.quant })}
              />
            </div>
            <div>
              <div className="text-slate-500 mb-1.5 font-medium">Разрядность</div>
              <Select
                value={form.quant}
                onValueChange={(val) => persistForm({ ...form, quant: val })}
              >
                <SelectTrigger className="h-10 text-xs bg-white rounded-lg">
                  <SelectValue placeholder="Разрядность" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bf16">16-bit (BF16)</SelectItem>
                  <SelectItem value="fp8">8-bit (FP8 онлайн)</SelectItem>
                  <SelectItem value="awq">4-bit (AWQ / GPTQ)</SelectItem>
                  <SelectItem value="bnb4">4-bit (BitsAndBytes)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 3 основных параметра */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-slate-500 mb-1 font-medium">TP (GPU)</div>
              <Input
                type="number"
                min={1}
                max={8}
                value={form.tp}
                onChange={(e) => persistForm({ ...form, tp: e.target.value })}
                className="h-9 text-xs bg-white rounded-lg"
              />
            </div>
            <div>
              <div className="text-slate-500 mb-1 font-medium">Промптов</div>
              <Input
                value={form.numPrompts}
                onChange={(e) => persistForm({ ...form, numPrompts: e.target.value })}
                className="h-9 text-xs bg-white rounded-lg"
              />
            </div>
            <div>
              <div className="text-slate-500 mb-1 font-medium">Max context</div>
              <Input
                value={form.maxModelLen}
                onChange={(e) => persistForm({ ...form, maxModelLen: e.target.value })}
                className="h-9 text-xs bg-white rounded-lg"
              />
            </div>
          </div>

          {vramRisk && (
            <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2 text-amber-900">
              <b>Риск OOM:</b> {paramsB}B ({form.quant.toUpperCase()}) ≈ {estVramGb} ГБ &gt;{' '}
              {vramAvail} ГБ доступно. Выберите 4-bit AWQ или увеличьте TP.
            </div>
          )}

          {/* Раскрывающийся блок: Доп. параметры (GPU util, SSH) */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
            >
              <span className="font-medium text-slate-700">
                Параметры SSH и памяти{' '}
                <span className="text-slate-400 font-normal ml-1">
                  ({form.sshUser}@{stand?.host}:{form.sshPort} · GPU util {form.gpuUtil})
                </span>
              </span>
              <Icon
                icon="solar:alt-arrow-down-linear"
                className={`text-sm text-slate-400 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {advancedOpen && (
              <div className="px-3.5 pb-3 pt-1 border-t border-slate-100 grid grid-cols-3 gap-2.5">
                <div>
                  <div className="text-[11px] text-slate-500 mb-1">GPU util</div>
                  <Input
                    value={form.gpuUtil}
                    onChange={(e) => persistForm({ ...form, gpuUtil: e.target.value })}
                    className="h-8 text-xs rounded-lg"
                  />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 mb-1">SSH user</div>
                  <Input
                    value={form.sshUser}
                    onChange={(e) => persistForm({ ...form, sshUser: e.target.value })}
                    className="h-8 text-xs rounded-lg"
                  />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 mb-1">SSH port</div>
                  <Input
                    value={form.sshPort}
                    onChange={(e) => persistForm({ ...form, sshPort: e.target.value })}
                    className="h-8 text-xs rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Раскрывающийся блок: Кэш моделей на стенде */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  cacheState.freeGb == null && !cacheOpen ? loadCache() : setCacheOpen((v) => !v)
                }
                className="flex items-center gap-2 text-left min-w-0 flex-1"
              >
                <span className="font-medium text-slate-700">Кэш моделей на диске</span>
                {cacheState.freeGb != null && (
                  <span className="text-slate-400 tabular-nums">
                    свободно {cacheState.freeGb} из {cacheState.totalGb} ГБ
                  </span>
                )}
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px] rounded-lg bg-white"
                  disabled={cacheState.loading}
                  onClick={loadCache}
                >
                  {cacheState.loading
                    ? 'Обновление…'
                    : cacheState.freeGb == null
                      ? 'Проверить'
                      : 'Обновить'}
                </Button>
                <button
                  type="button"
                  onClick={() => setCacheOpen((v) => !v)}
                  className="size-7 rounded-lg hover:bg-slate-100 grid place-items-center text-slate-400"
                >
                  <Icon
                    icon="solar:alt-arrow-down-linear"
                    className={`text-sm transition-transform ${cacheOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            </div>

            {cacheOpen && (
              <div className="px-3.5 pb-3 pt-2 border-t border-slate-100 flex flex-col gap-2">
                {cacheState.freeGb != null &&
                  cacheState.totalGb > 0 &&
                  (() => {
                    const usedGb = Math.max(0, cacheState.totalGb - cacheState.freeGb);
                    const usedPct = Math.min(100, Math.round((usedGb / cacheState.totalGb) * 100));
                    const bar =
                      usedPct >= 85
                        ? 'bg-rose-500'
                        : usedPct >= 70
                          ? 'bg-amber-500'
                          : 'bg-emerald-500';
                    return (
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full transition-all ${bar}`}
                          style={{ width: `${usedPct}%` }}
                        />
                      </div>
                    );
                  })()}

                {diskRisk && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900">
                    Не хватает места (~{estDiskGb} ГБ нужно, свободно {cacheState.freeGb} ГБ) –
                    удалите лишние веса ниже.
                  </div>
                )}

                {cacheState.error && (
                  <div className="text-rose-600 text-[11px]">{cacheState.error}</div>
                )}

                {cacheState.models.length > 0 ? (
                  <div className="divide-y divide-slate-100 max-h-32 overflow-y-auto">
                    {cacheState.models.map((m) => (
                      <div key={m.dir} className="py-1.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => persistForm({ ...form, model: m.name })}
                          className="flex items-center gap-2 min-w-0 text-left hover:text-sky-700"
                        >
                          <ModelLogo name={m.name} size={18} />
                          <span className="font-mono text-[11px] truncate">{m.name}</span>
                        </button>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {m.sizeGb} ГБ
                          </span>
                          {confirmDeleteDir === m.dir ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => deleteCachedModel(m)}
                                className="text-[11px] font-semibold text-rose-600 hover:underline"
                              >
                                Удалить?
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDir(null)}
                                className="text-[11px] text-slate-400 hover:text-slate-700"
                              >
                                Нет
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={cacheState.deletingDir === m.dir}
                              onClick={() => setConfirmDeleteDir(m.dir)}
                              className="text-slate-400 hover:text-rose-600 disabled:opacity-40"
                              title="Удалить веса с диска"
                            >
                              <Icon icon="solar:trash-bin-trash-linear" className="text-sm" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  !cacheState.loading &&
                  !cacheState.error && (
                    <div className="text-[11px] text-slate-400">Кэш пуст или ещё не загружен</div>
                  )
                )}
              </div>
            )}
          </div>

          {benchState.error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-rose-800">
              {benchState.error}
            </div>
          )}

          {benchState.metrics && (
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { label: 'Requests / s', val: benchState.metrics.reqPerSec },
                { label: 'Total tok / s', val: benchState.metrics.totalTokPerSec },
                { label: 'Output tok / s', val: benchState.metrics.outputTokPerSec },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3"
                >
                  <div className="text-[11px] text-emerald-700">{m.label}</div>
                  <div className="text-base font-bold text-emerald-950 tabular-nums mt-0.5">
                    {m.val}
                  </div>
                </div>
              ))}
            </div>
          )}

          {benchState.logs.length > 0 && (
            <pre
              ref={logRef}
              className="w-full max-h-60 overflow-y-auto rounded-xl bg-slate-900 text-slate-100 p-3.5 text-[11.5px] leading-relaxed font-mono whitespace-pre-wrap break-all"
            >
              {benchState.logs.join('\n')}
            </pre>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Закрыть
          </Button>
          {benchState.status === 'running' && benchState.jobId && (
            <Button variant="destructive" onClick={cancelBench}>
              Остановить
            </Button>
          )}
          <Button
            disabled={benchState.status === 'running' || !modelKnown}
            title={modelKnown ? undefined : 'Выберите модель из списка или найдите на Hugging Face'}
            className="bg-slate-900 text-white hover:bg-slate-800"
            onClick={startBench}
          >
            {benchState.status === 'running' ? 'Идёт прогон…' : 'Запустить тест'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
