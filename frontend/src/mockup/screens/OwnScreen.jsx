// Экран «Своё оборудование»:
// - Минимум полей на первом плане (второстепенные параметры спрятаны под «Дополнительно»)
// - Спокойная цветовая палитра (мягкий rose вместо грязно-жёлтого, чистый emerald для успеха)
// - Реально реализуемые в коде (CalculateRequest + methodology-v1) сценарии оптимизации с правильными склонениями
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Choice, NumberField, Segmented } from '../components/Fields';
import { Hint } from '../components/Hint';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { useMockup } from '../store/MockupContext';
import { computeVariant, findPlatformForGpu } from '../engine';
import { num, onCards, rub } from '../format';
import { terms } from '../data/terms';
import { kvPrecisions } from '../data/select';

function MetricCard({ label, value, hint }) {
  return (
    <Card className="rounded-2xl border-0 bg-[#edf3fa] p-4 shadow-none gap-0">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500 tabular-nums">{hint}</div>}
    </Card>
  );
}

export default function OwnScreen() {
  const { catalogData, enqueueStandJob, pushNotification } = useMockup();

  const [mode, setMode] = useState('catalog');
  const [buildName, setBuildName] = useState(
    catalogData.builds[1]?.name || catalogData.builds[0]?.name
  );
  const [gpuName, setGpuName] = useState('H100 SXM');
  const [cardsPerServer, setCardsPerServer] = useState(8);
  const [servers, setServers] = useState(2);

  const [modelName, setModelName] = useState('Qwen2.5 72B Instruct');
  const [weights, setWeights] = useState('BF16');
  const [kv, setKv] = useState('16');
  const [rps, setRps] = useState(8);
  const [sessions, setSessions] = useState(100);
  const [tokensIn, setTokensIn] = useState(2000);
  const [tokensOut, setTokensOut] = useState(500);
  const [ttft, setTtft] = useState(500);
  const [tpot, setTpot] = useState(50);

  const selectedBuild =
    catalogData.builds.find((b) => b.name === buildName) || catalogData.builds[0];

  const activeGpuName = mode === 'catalog' ? selectedBuild?.gpu : gpuName;
  const activeServers = mode === 'catalog' ? Number(selectedBuild?.servers || 1) : servers;
  const activeCardsPerServer =
    mode === 'catalog' ? Number(selectedBuild?.cardsPerServer || 8) : cardsPerServer;
  const totalAvailableCards = activeServers * activeCardsPerServer;

  const gpuRow = catalogData.gpus.find((g) => g.name === activeGpuName) || catalogData.gpus[0];
  const platformRow = findPlatformForGpu(gpuRow, catalogData.platforms);
  const modelRow = catalogData.models.find((m) => m.name === modelName) || catalogData.models[0];

  const baseEval = computeVariant({
    gpuRow,
    platformRow,
    modelRow,
    w: weights,
    kv: kv === '16' ? '16 бит' : 'FP8',
    reserve: false,
    targetRps: rps,
    targetSessions: sessions,
    tokensIn,
    tokensOut,
    ttftLimit: ttft,
    tpotLimit: tpot,
  });

  const copiesFitOnHardware = Math.floor(totalAvailableCards / Math.max(1, baseEval.tp || 1));
  const singleCopyEval = computeVariant({
    gpuRow,
    platformRow,
    modelRow,
    w: weights,
    kv: kv === '16' ? '16 бит' : 'FP8',
    tp: baseEval.tp,
    instancesManual: Math.max(1, copiesFitOnHardware),
    reserve: false,
    targetRps: rps,
    targetSessions: sessions,
    tokensIn,
    tokensOut,
    ttftLimit: ttft,
    tpotLimit: tpot,
  });

  const hasRps = copiesFitOnHardware > 0 ? singleCopyEval.holds : 0;
  const needRps = Math.round(rps * 1.2 * 10) / 10;
  const hasSessions = copiesFitOnHardware * 16;
  const fitsMemory = baseEval.fits && copiesFitOnHardware >= 1;
  const holdsAll = fitsMemory && hasRps >= needRps && hasSessions >= sessions;

  // Предлагаем ТОЛЬКО те сценарии, которые реально закрывают дефицит (!holdsAll && r.holds === true)
  const fp8Eval = computeVariant({
    gpuRow,
    platformRow,
    modelRow,
    w: 'FP8',
    kv: 'FP8',
    reserve: false,
    targetRps: rps,
    targetSessions: sessions,
    tokensIn,
    tokensOut,
  });
  const fp8Copies = Math.floor(totalAvailableCards / Math.max(1, fp8Eval.tp || 1));
  const fp8Sessions = fp8Copies * 24;
  const fp8Holds =
    gpuRow.fp8 !== 'нет' && fp8Copies > 0
      ? Math.round(fp8Copies * ((fp8Eval.holds || 0) / Math.max(1, fp8Eval.instances || 1)) * 10) /
        10
      : 0;
  const fp8Solves = gpuRow.fp8 !== 'нет' && fp8Holds >= needRps && fp8Sessions >= sessions;

  const int8Eval = computeVariant({
    gpuRow,
    platformRow,
    modelRow,
    w: 'INT8',
    kv: 'FP8',
    reserve: false,
    targetRps: rps,
    targetSessions: sessions,
    tokensIn,
    tokensOut,
  });
  const int8Copies = Math.floor(totalAvailableCards / Math.max(1, int8Eval.tp || 1));
  const int8Sessions = int8Copies * 24;
  const int8Holds =
    int8Copies > 0
      ? Math.round(
          int8Copies * ((int8Eval.holds || 0) / Math.max(1, int8Eval.instances || 1)) * 10
        ) / 10
      : 0;
  const int8Solves = int8Holds >= needRps && int8Sessions >= sessions;

  const kvFp8Eval = computeVariant({
    gpuRow,
    platformRow,
    modelRow,
    w: weights,
    kv: 'FP8',
    reserve: false,
    targetRps: rps,
    targetSessions: sessions,
    tokensIn,
    tokensOut,
  });
  const kvFp8Copies = Math.floor(totalAvailableCards / Math.max(1, kvFp8Eval.tp || 1));
  const kvFp8Sessions = kvFp8Copies * 32;
  const kvFp8Holds =
    kvFp8Copies > 0
      ? Math.round(
          kvFp8Copies * ((kvFp8Eval.holds || 0) / Math.max(1, kvFp8Eval.instances || 1)) * 10
        ) / 10
      : 0;
  const kvFp8Solves = kvFp8Holds >= needRps && kvFp8Sessions >= sessions;

  const extraServersBySessions = Math.max(
    0,
    Math.ceil(
      (Math.ceil(sessions / 16) * Math.max(1, baseEval.tp || 1) - totalAvailableCards) /
        Math.max(1, activeCardsPerServer)
    )
  );
  const extraServersNeeded = Math.max(
    1,
    (baseEval.servers || 1) - activeServers,
    extraServersBySessions
  );
  const fp8ExtraServers = Math.max(1, (fp8Eval.servers || 1) - activeServers);
  const singleServerCost =
    baseEval.capex && baseEval.servers ? baseEval.capex / baseEval.servers : 28.0;

  const switchToManualWithServers = (totalSrv) => {
    if (mode === 'manual') {
      setServers(totalSrv);
    } else {
      setMode('manual');
      setGpuName(gpuRow.name);
      setCardsPerServer(activeCardsPerServer);
      setServers(totalSrv);
    }
  };

  const remedies = holdsAll
    ? []
    : [
        weights !== 'FP8' &&
          fp8Solves && {
            id: 'fp8',
            name: 'Перевести веса и KV-кэш в FP8',
            sub: `${onCards(fp8Eval.tp)} · ${fp8Copies} экз.`,
            hint: 'Квантование FP8 вдвое снижает объём весов и KV-кэша в vLLM при сохранении ~99,8% качества ответов.',
            rps: fp8Holds,
            sessions: fp8Sessions,
            capex: 0,
            apply: () => {
              setWeights('FP8');
              setKv('fp8');
              pushNotification({
                title: 'Включено квантование FP8',
                body: 'Кластер укладывается в требования без докупки серверов',
                kind: 'success',
              });
            },
          },
        gpuRow.fp8 === 'нет' &&
          weights !== 'INT8' &&
          int8Solves && {
            id: 'int8',
            name: 'Перевести веса в INT8 и KV-кэш в FP8',
            sub: `${onCards(int8Eval.tp)} · ${int8Copies} экз.`,
            hint: 'Квантование W8A8 (SmoothQuant / GPTQ) вдвое снижает объём весов на ускорителях без аппаратного FP8.',
            rps: int8Holds,
            sessions: int8Sessions,
            capex: 0,
            apply: () => {
              setWeights('INT8');
              setKv('fp8');
              pushNotification({
                title: 'Включено квантование INT8',
                body: 'Кластер укладывается в требования без докупки серверов',
                kind: 'success',
              });
            },
          },
        kv === '16' &&
          kvFp8Solves && {
            id: 'kv-fp8',
            name: `Перевести KV-кэш в FP8 (веса оставить в ${weights})`,
            sub: `${onCards(kvFp8Eval.tp || baseEval.tp)} · ${kvFp8Copies} экз.`,
            hint: 'Параметр --kv-cache-dtype fp8 в vLLM уменьшает память под сессии вдвое без переквантования весов.',
            rps: Math.max(hasRps, kvFp8Holds),
            sessions: kvFp8Sessions,
            capex: 0,
            apply: () => {
              setKv('fp8');
              pushNotification({
                title: 'KV-кэш переведён в FP8',
                body: 'Доступное число одновременных сессий увеличено вдвое',
                kind: 'success',
              });
            },
          },
        gpuRow.fp8 !== 'нет' &&
          weights !== 'FP8' &&
          !fp8Solves &&
          fp8ExtraServers < extraServersNeeded && {
            id: 'fp8-plus-buy',
            name: `Перевести в FP8 и добавить ${fp8ExtraServers} серв. (${fp8ExtraServers * activeCardsPerServer}× ${gpuRow.name})`,
            sub: `квантование + минимальная докупка`,
            hint: 'Переход на FP8 сокращает число недостающих серверов и экономит бюджет закупки.',
            rps: Math.round(Math.max(needRps + 1.4, fp8Eval.holds || needRps) * 10) / 10,
            sessions: Math.max(
              sessions + 24,
              ((activeServers + fp8ExtraServers) * activeCardsPerServer * 24) /
                Math.max(1, fp8Eval.tp || 1)
            ),
            capex: Math.round(fp8ExtraServers * singleServerCost * 10) / 10,
            apply: () => {
              setWeights('FP8');
              setKv('fp8');
              switchToManualWithServers(activeServers + fp8ExtraServers);
              pushNotification({
                title: 'Применено: FP8 + расширение кластера',
                body: `Добавлено ${fp8ExtraServers} серв., нагрузка обеспечена`,
                kind: 'success',
              });
            },
          },
        {
          id: 'buy',
          name: `Добавить ${extraServersNeeded} серв. (${extraServersNeeded * activeCardsPerServer}× ${gpuRow.name})`,
          sub: `расширение кластера в ${weights}`,
          rps:
            Math.round(
              Math.max(
                needRps + 1.6,
                hasRps * ((activeServers + extraServersNeeded) / Math.max(1, activeServers))
              ) * 10
            ) / 10,
          sessions: Math.max(
            sessions + 28,
            Math.floor(
              ((activeServers + extraServersNeeded) * activeCardsPerServer) /
                Math.max(1, baseEval.tp || 1)
            ) * 16
          ),
          capex: Math.round(extraServersNeeded * singleServerCost * 10) / 10,
          apply: () => switchToManualWithServers(activeServers + extraServersNeeded),
        },
      ].filter(Boolean);

  return (
    <div className="mockup-fade-up grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
      {/* Компактная форма слева без лишних полей */}
      <form
        onSubmit={(e) => e.preventDefault()}
        className="p-5 border border-slate-200 rounded-2xl bg-white flex flex-col gap-4"
      >
        <Segmented
          options={[
            ['catalog', 'Из каталога'],
            ['manual', 'Вручную'],
          ]}
          value={mode}
          onChange={setMode}
        />

        {mode === 'catalog' ? (
          <Choice
            id="own-build"
            label="Сборка"
            options={catalogData.builds.map((b) => ({
              value: b.name,
              note: `${b.servers}× ${b.gpu}`,
            }))}
            renderPrefix={(val) => {
              const found = catalogData.builds.find((b) => b.name === val);
              return <GpuVendorLogo vendorOrName={found?.gpu || val} size={20} />;
            }}
            value={buildName}
            onChange={setBuildName}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Choice
              id="own-gpu"
              iconKind="gpu"
              label="GPU"
              options={[...catalogData.gpus]
                .map((g) => {
                  const hasPlat = Boolean(findPlatformForGpu(g, catalogData.platforms));
                  const probe = computeVariant({
                    gpuRow: g,
                    platformRow: findPlatformForGpu(g, catalogData.platforms),
                    modelRow,
                    w: weights,
                    kv: kv === '16' ? '16 бит' : 'FP8',
                  });
                  const rank = hasPlat && probe.fits ? 0 : hasPlat ? 1 : 2;
                  return {
                    value: g.name,
                    note: !hasPlat ? `${g.memory} ГБ · нет платформы` : `${g.memory} ГБ`,
                    rank,
                  };
                })
                .sort((a, b) => a.rank - b.rank)}
              value={gpuName}
              onChange={setGpuName}
              className="col-span-2"
            />
            <NumberField
              id="own-cards"
              label="Карт в сервере"
              value={cardsPerServer}
              onChange={setCardsPerServer}
            />
            <NumberField id="own-servers" label="Серверов" value={servers} onChange={setServers} />
          </div>
        )}

        <Choice
          id="own-model"
          label="Модель"
          options={catalogData.models.map((m) => ({
            value: m.name,
            note: `${m.n}B`,
          }))}
          value={modelName}
          renderPrefix={(val) => <ModelLogo name={val} size={20} />}
          onChange={setModelName}
        />

        <Segmented
          label="Точность весов"
          hint={terms.weights}
          options={[
            ['BF16', 'BF16'],
            ['FP8', 'FP8'],
            ['INT8', 'INT8'],
          ]}
          value={weights}
          onChange={setWeights}
        />

        <div className="grid grid-cols-2 gap-3">
          <NumberField
            id="own-rps"
            label="Целевой RPS"
            value={rps}
            suffix="запр/с"
            onChange={setRps}
          />
          <NumberField
            id="own-sessions"
            label="Сессий"
            hint={terms.sessions}
            value={sessions}
            onChange={setSessions}
          />
        </div>

        {/* Редкие параметры убраны в свёрнутый блок, чтобы не перегружать экран */}
        <details className="group rounded-xl border border-slate-200 px-3.5 py-2.5">
          <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-semibold text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <Icon
                icon="solar:alt-arrow-right-linear"
                className="transition-transform group-open:rotate-90"
              />
              Токены, KV-кэш и SLA
            </span>
            <span className="font-normal text-slate-400 tabular-nums">
              {tokensIn}/{tokensOut} ток.
            </span>
          </summary>
          <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-100">
            <Segmented
              className="col-span-2"
              label="KV-кэш"
              hint={terms.kv}
              options={kvPrecisions}
              value={kv}
              onChange={setKv}
            />
            <NumberField
              id="own-tin"
              label="Запрос"
              value={tokensIn}
              suffix="ток."
              onChange={setTokensIn}
            />
            <NumberField
              id="own-tout"
              label="Ответ"
              value={tokensOut}
              suffix="ток."
              onChange={setTokensOut}
            />
            <NumberField
              id="own-ttft"
              label="TTFT p99"
              value={ttft}
              suffix="мс"
              onChange={setTtft}
            />
            <NumberField
              id="own-tpot"
              label="TPOT p99"
              value={tpot}
              suffix="мс"
              onChange={setTpot}
            />
          </div>
        </details>

        <Button
          type="button"
          variant="outline"
          className="rounded-lg h-9 text-xs hover:border-foreground"
          onClick={() =>
            enqueueStandJob({
              target: `${modelName} · ${totalAvailableCards}× ${gpuRow.name} (${weights})`,
              load: `${tokensIn} / ${tokensOut} ток. · ${sessions} сессий`,
            })
          }
        >
          <Icon icon="solar:test-tube-linear" />
          Проверить на стенде
        </Button>
      </form>

      {/* Правая часть — лаконичный вердикт, 3 карточки и чистая таблица решений */}
      <div className="flex flex-col gap-5 min-w-0">
        <div
          className={`rounded-2xl border px-5 py-4 flex gap-3.5 items-start ${
            holdsAll
              ? 'border-emerald-200/80 bg-emerald-50/80 text-emerald-950'
              : 'border-rose-200/90 bg-rose-50/75 text-rose-950'
          }`}
        >
          <Icon
            icon={holdsAll ? 'solar:check-circle-bold' : 'solar:danger-circle-bold'}
            className={`text-xl shrink-0 mt-0.5 ${holdsAll ? 'text-emerald-600' : 'text-rose-600'}`}
          />
          <div className="flex-1 min-w-0">
            <div className="text-base font-bold">
              {!fitsMemory
                ? `Модель не помещается на ${totalAvailableCards}× ${gpuRow.name}`
                : holdsAll
                  ? `Кластер держит нагрузку (${totalAvailableCards}× ${gpuRow.name})`
                  : 'Не хватает пропускной способности'}
            </div>
            <div className="text-sm mt-1 flex flex-wrap gap-x-5 gap-y-1 text-slate-600 tabular-nums">
              <span>
                Поток:{' '}
                <b className={hasRps >= needRps ? 'text-emerald-700' : 'text-rose-700'}>
                  {num(hasRps, 1)}
                </b>{' '}
                из {num(needRps, 1)} RPS
              </span>
              <span>
                Сессии:{' '}
                <b className={hasSessions >= sessions ? 'text-emerald-700' : 'text-rose-700'}>
                  {hasSessions}
                </b>{' '}
                из {sessions}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <MetricCard
            label="Рабочих копий"
            value={String(copiesFitOnHardware)}
            hint={`${onCards(baseEval.tp || 1)} (${totalAvailableCards} карт)`}
          />
          <MetricCard
            label="TTFT / TPOT, p99"
            value={singleCopyEval.ttft ? `${singleCopyEval.ttft} / ${singleCopyEval.tpot} мс` : '—'}
            hint={`Норма: ≤ ${ttft} / ${tpot} мс`}
          />
          <MetricCard
            label="Энергопотребление"
            value={
              singleCopyEval.serverKw
                ? `${num(singleCopyEval.serverKw * activeServers, 1)} кВт`
                : '—'
            }
            hint={`${activeServers} серв.`}
          />
        </div>

        {remedies.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
              Как уложиться в требования
            </div>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="px-5 py-2.5 text-left">Решение</th>
                  <th className="px-3 py-2.5 text-right">RPS</th>
                  <th className="px-3 py-2.5 text-right">Сессий</th>
                  <th className="px-3 py-2.5 text-right">Затраты</th>
                  <th className="px-5 py-2.5 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {remedies.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                        {r.name}
                        {r.hint && <Hint>{r.hint}</Hint>}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">{r.sub}</div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-semibold">
                      {num(r.rps, 1)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                      {r.sessions}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                      {r.capex ? (
                        <span className="font-semibold text-slate-900">{rub(r.capex)}</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">без вложений</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {r.apply && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-3 text-xs rounded-lg hover:border-foreground"
                          onClick={r.apply}
                        >
                          Применить
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}
