import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api } from '@/api';

const number = (value, digits = 1) => {
  if (value == null || !Number.isFinite(Number(value))) {
    return 'Нет данных';
  }

  return Number(value).toLocaleString('ru-RU', {
    maximumFractionDigits: digits,
  });
};

const money = (value) => {
  if (value == null || !Number.isFinite(Number(value))) {
    return 'Нет данных';
  }

  return `${(Number(value) / 1_000_000).toLocaleString('ru-RU', {
    maximumFractionDigits: 1,
  })} млн`;
};

function Metric({ label, value, hint }) {
  return (
    <Card className="rounded-2xl border-0 bg-[#edf3fa] p-5 shadow-none">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-sm text-slate-500">{hint}</div>}
    </Card>
  );
}

function TableCell({ children, className = '' }) {
  return (
    <td className={`whitespace-nowrap px-3 py-4 text-center text-sm ${className}`}>
      {children ?? 'Нет данных'}
    </td>
  );
}

function CandidateDetails({ candidate }) {
  const attempts = candidate.attempts || [];

  return (
    <div className="grid grid-cols-2 gap-4 border-t border-slate-200 bg-slate-50 p-5 text-sm md:grid-cols-4">
      <div>
        <div className="text-slate-500">Вес модели</div>
        <div className="mt-1 font-semibold">{number(candidate.weightsGb)} ГБ</div>
      </div>

      <div>
        <div className="text-slate-500">KV Cache</div>
        <div className="mt-1 font-semibold">{number(candidate.kvCacheGb)} ГБ</div>
      </div>

      <div>
        <div className="text-slate-500">Требуется памяти</div>
        <div className="mt-1 font-semibold">{number(candidate.requiredMemoryGb)} ГБ</div>
      </div>

      <div>
        <div className="text-slate-500">Доступно памяти</div>
        <div className="mt-1 font-semibold">{number(candidate.availableMemoryGb)} ГБ</div>
      </div>

      <div>
        <div className="text-slate-500">Свободно памяти</div>
        <div className="mt-1 font-semibold">{number(candidate.freeMemoryGb)} ГБ</div>
      </div>

      <div>
        <div className="text-slate-500">Мощность сервера</div>
        <div className="mt-1 font-semibold">{number(candidate.serverPowerKw)} кВт</div>
      </div>

      <div>
        <div className="text-slate-500">Лимит стойки</div>
        <div className="mt-1 font-semibold">{number(candidate.rackLimitKw)} кВт</div>
      </div>

      <div>
        <div className="text-slate-500">Статус питания</div>
        <div className="mt-1 font-semibold">{candidate.rackPowerStatus || 'Нет данных'}</div>
      </div>

      {attempts.length > 0 && (
        <div className="col-span-2 md:col-span-4">
          <div className="mb-2 font-semibold text-slate-700">Проверки количества GPU</div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Количество GPU</th>
                  <th className="px-3 py-2">Результат</th>
                  <th className="px-3 py-2">Причина</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((attempt, index) => (
                  <tr key={index} className="border-t border-slate-100">
                    <td className="px-3 py-2">
                      {number(attempt.gpuCount ?? attempt.selectedGpuCount, 0)}
                    </td>
                    <td className="px-3 py-2">
                      {attempt.fits == null ? '—' : attempt.fits ? 'Подходит' : 'Не подходит'}
                    </td>
                    <td className="px-3 py-2">{attempt.message || attempt.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ResultPage() {
  const { state } = useLocation();
  const navigate = useNavigate();

  const res = state?.result;
  const formData = state?.formData || {};

  const [rerun, setRerun] = useState(null);
  const [rerunLoading, setRerunLoading] = useState(false);
  const [rerunError, setRerunError] = useState('');

  const calculationId = res?.calculationId ?? res?.id;

  useEffect(() => {
    if (!calculationId) return;

    let cancelled = false;

    const loadCandidates = async () => {
      setRerunLoading(true);
      setRerunError('');

      try {
        const data = await api.rerunCalculation(calculationId);

        if (!cancelled) {
          setRerun(data?.rerunResult || data);
        }
      } catch (error) {
        if (!cancelled) {
          setRerunError(error.message || 'Не удалось получить список конфигураций.');
        }
      } finally {
        if (!cancelled) {
          setRerunLoading(false);
        }
      }
    };

    loadCandidates();

    return () => {
      cancelled = true;
    };
  }, [calculationId]);

  if (!res) {
    return (
      <div className="mx-auto max-w-[1200px] p-6">
        <p className="mb-4">Результат расчёта не найден.</p>
        <Button onClick={() => navigate('/')}>Вернуться к подбору</Button>
      </div>
    );
  }

  const selected = res.selected;
  const result = res.result;
  const performance = result?.performance;
  const memory = result?.memory;
  const placement = result?.placement;
  const cost = result?.cost;

  const candidates = rerun?.results || [];

  const suitable = candidates.filter((candidate) => candidate.fits);
  const unsuitable = candidates.filter((candidate) => !candidate.fits);

  const selectedName = selected?.gpuName;

  const isSuccess = Boolean(selected && result);

  const targetRps = performance?.targetRps ?? formData.rps;
  const targetTtft = formData.ttft ?? formData.ttft_ms;
  const targetTpot = formData.tpot_ms;

  const workloadDescription = [
    targetRps != null ? `${number(targetRps, 2)} RPS` : null,
    formData.sessions != null ? `${formData.sessions} сессий` : null,
    formData.request != null || formData.response != null
      ? `${number(formData.request, 0)} → ${number(formData.response, 0)} токенов`
      : null,
    targetTtft != null ? `TTFT ≤ ${number(targetTtft, 0)} мс` : null,
    targetTpot != null ? `TPOT ≤ ${number(targetTpot, 0)} мс` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const modelName = selected?.modelName || rerun?.modelName || 'Результат подбора';
  const gpuName = selected?.gpuName || 'GPU не определён';

  const totalPower = placement?.totalPowerKw;
  const servers = placement?.servers;

  return (
    <div className="min-h-full bg-white">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-6 p-5 lg:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-5 flex items-center gap-2 text-sm text-slate-500">
              <button type="button" onClick={() => navigate('/')} className="hover:text-blue-600">
                Расчёты
              </button>
              <Icon icon="solar:alt-arrow-right-linear" />
              <span className="font-semibold text-slate-900">Результат подбора</span>
            </div>

            <h1 className="text-xl font-bold text-slate-900">{modelName}</h1>

            <p className="mt-1 text-sm text-slate-500">
              {workloadDescription || 'Параметры нагрузки не указаны'}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              Расчёт № {calculationId ?? '—'}
              {res.createdAt && <> · {new Date(res.createdAt).toLocaleString('ru-RU')}</>}
            </p>
          </div>

          <Button variant="outline" className="shrink-0" onClick={() => navigate('/')}>
            <Icon icon="solar:refresh-linear" className="mr-2" />
            Новый подбор
          </Button>
        </div>

        <div
          className={`flex items-center gap-3 rounded-2xl p-5 ${
            isSuccess ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'
          }`}
        >
          <Icon
            icon={isSuccess ? 'solar:check-circle-bold' : 'solar:danger-triangle-bold'}
            className="shrink-0 text-2xl"
          />

          <div className="text-lg">
            <span className="font-bold">{isSuccess ? 'Помещается.' : 'Не помещается.'}</span>{' '}
            {isSuccess
              ? `Выбранный вариант — ${number(servers, 0)} сервер(ов), ${number(selected.gpuCount, 0)} GPU ${gpuName}.`
              : 'Подходящая конфигурация не найдена.'}
          </div>
        </div>

        {isSuccess && (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Metric
                label="Достигнутая производительность"
                value={`${number(performance?.achievedRps, 1)} RPS`}
                hint={`Цель: ${number(targetRps, 2)} RPS`}
              />

              <Metric
                label="TTFT / TPOT"
                value={`${number(performance?.ttftMs, 2)} / ${number(performance?.tpotMs, 3)} мс`}
                hint={`Цели: ${number(targetTtft, 0)} / ${number(targetTpot, 0)} мс`}
              />

              <Metric
                label={`TCO за ${cost?.horizonYears ?? 5} лет`}
                value={`${money(cost?.totalTcoRub)} ₽`}
                hint={`CAPEX ${money(cost?.capexRub)} ₽`}
              />
            </div>

            <Card className="rounded-2xl border border-slate-200 p-5 shadow-none">
              <h2 className="mb-4 font-bold text-slate-900">Детали выбранной конфигурации</h2>

              <div className="grid grid-cols-2 gap-5 text-sm md:grid-cols-4">
                <div>
                  <div className="text-slate-500">Память занята</div>
                  <div className="mt-1 font-semibold">{number(memory?.totalGb)} ГБ</div>
                </div>

                <div>
                  <div className="text-slate-500">Доступно памяти</div>
                  <div className="mt-1 font-semibold">{number(memory?.availableGb)} ГБ</div>
                </div>

                <div>
                  <div className="text-slate-500">Карт на копию</div>
                  <div className="mt-1 font-semibold">{number(placement?.cardsPerCopy, 0)}</div>
                </div>

                <div>
                  <div className="text-slate-500">Мощность</div>
                  <div className="mt-1 font-semibold">{number(totalPower, 2)} кВт</div>
                </div>

                <div>
                  <div className="text-slate-500">Копий всего</div>
                  <div className="mt-1 font-semibold">{number(placement?.totalCopies, 0)}</div>
                </div>

                <div>
                  <div className="text-slate-500">Серверов в стойке</div>
                  <div className="mt-1 font-semibold">{number(placement?.serversPerRack, 0)}</div>
                </div>

                <div>
                  <div className="text-slate-500">Горизонт TCO</div>
                  <div className="mt-1 font-semibold">{number(cost?.horizonYears, 0)} лет</div>
                </div>

                <div>
                  <div className="text-slate-500">Статус скорости</div>
                  <div className="mt-1 font-semibold">
                    {performance?.speedStatus || 'Нет данных'}
                  </div>
                </div>
              </div>
            </Card>
          </>
        )}

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Сравнение GPU-конфигураций</h2>
              <p className="mt-1 text-sm text-slate-500">
                Подходящие варианты для выбранной модели и нагрузки
              </p>
            </div>

            {!rerunLoading && (
              <span className="text-sm text-slate-500">
                Подходит: {suitable.length} из {candidates.length}
              </span>
            )}
          </div>

          {rerunLoading && (
            <div className="rounded-2xl border border-slate-200 p-6 text-sm text-slate-500">
              <Icon icon="solar:refresh-linear" className="mr-2 inline animate-spin" />
              Рассчитываем остальные GPU-конфигурации...
            </div>
          )}

          {rerunError && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
              Не удалось загрузить сравнение: {rerunError}
            </div>
          )}

          {!rerunLoading && !rerunError && candidates.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full min-w-[1050px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-50 text-sm font-semibold text-slate-600">
                    <th className="px-4 py-4 text-left">GPU</th>
                    <th className="px-3 py-4">Количество карт</th>
                    <th className="px-3 py-4">Память, ГБ</th>
                    <th className="px-3 py-4">TTFT, мс</th>
                    <th className="px-3 py-4">TPOT, мс</th>
                    <th className="px-3 py-4">Токенов/с</th>
                    <th className="px-3 py-4">Мощность, кВт</th>
                    <th className="px-3 py-4">Статус</th>
                    <th className="px-3 py-4">Детали</th>
                  </tr>
                </thead>

                <tbody>
                  {suitable.map((candidate, index) => {
                    const isSelected = candidate.gpuName === selectedName;

                    return (
                      <tr
                        key={`${candidate.gpuName}-${index}`}
                        className={`border-b border-slate-100 ${
                          isSelected ? 'bg-green-50' : 'bg-white'
                        }`}
                      >
                        <td colSpan={9} className="p-0">
                          <details className="group">
                            <summary className="grid min-w-[1050px] cursor-pointer list-none grid-cols-[minmax(180px,1.5fr)_repeat(8,minmax(90px,1fr))] items-center">
                              <div className="flex items-center gap-2 px-4 py-4">
                                <Icon
                                  icon={
                                    isSelected ? 'solar:check-circle-bold' : 'solar:cpu-bolt-bold'
                                  }
                                  className={`text-lg ${
                                    isSelected ? 'text-green-600' : 'text-slate-400'
                                  }`}
                                />
                                <div>
                                  <div className="font-semibold text-slate-900">
                                    {candidate.gpuName}
                                  </div>
                                  {isSelected && (
                                    <span className="text-xs font-medium text-green-700">
                                      Выбранная конфигурация
                                    </span>
                                  )}
                                </div>
                              </div>

                              <TableCell>{number(candidate.selectedGpuCount, 0)}</TableCell>

                              <TableCell>{number(candidate.availableMemoryGb)}</TableCell>

                              <TableCell>
                                {number(
                                  candidate.ttftSeconds == null
                                    ? null
                                    : candidate.ttftSeconds * 1000,
                                  2
                                )}
                              </TableCell>

                              <TableCell>{number(candidate.tpotMs, 3)}</TableCell>

                              <TableCell>{number(candidate.outputTokensPerSecond, 0)}</TableCell>

                              <TableCell>{number(candidate.serverPowerKw, 2)}</TableCell>

                              <TableCell>
                                <span className="inline-flex rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-800">
                                  {candidate.placementVerdict || 'Подходит'}
                                </span>
                              </TableCell>

                              <TableCell>
                                <Icon
                                  icon="solar:alt-arrow-down-linear"
                                  className="mx-auto text-slate-400 transition-transform group-open:rotate-180"
                                />
                              </TableCell>
                            </summary>

                            <CandidateDetails candidate={candidate} />
                          </details>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!rerunLoading && !rerunError && candidates.length === 0 && (
            <p className="rounded-2xl border border-slate-200 p-5 text-sm text-slate-500">
              Список дополнительных конфигураций пока не получен.
            </p>
          )}

          <p className="mt-3 text-xs text-slate-500">
            TTFT отображается в миллисекундах. TPOT — в миллисекундах. Производительность в таблице
            указана в выходных токенах в секунду, а не в RPS. Стоимость для альтернативных GPU не
            рассчитывается этим запросом.
          </p>
        </section>

        <details className="group overflow-hidden rounded-2xl border border-slate-200">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-5 font-bold text-slate-900">
            <Icon
              icon="solar:alt-arrow-right-linear"
              className="transition-transform group-open:rotate-90"
            />
            Отсеяно: {unsuitable.length + (res.rejectedCandidates || []).length}
          </summary>

          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {unsuitable.length === 0 && (res.rejectedCandidates || []).length === 0 ? (
              <p className="p-5 text-sm text-slate-500">Отсеянных вариантов нет.</p>
            ) : (
              <>
                {unsuitable.map((candidate, index) => (
                  <div key={`${candidate.gpuName}-${index}`} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-slate-900">{candidate.gpuName}</div>
                        <p className="mt-1 text-sm text-slate-600">
                          {candidate.message || candidate.placementVerdict || 'Не подходит'}
                        </p>
                        {candidate.missingMemoryGb != null && (
                          <p className="mt-1 text-xs text-slate-500">
                            Не хватает памяти: {number(candidate.missingMemoryGb)} ГБ
                          </p>
                        )}
                      </div>

                      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-700">
                        {candidate.placementVerdict || 'Отклонён'}
                      </span>
                    </div>

                    <div className="mt-3">
                      <CandidateDetails candidate={candidate} />
                    </div>
                  </div>
                ))}

                {(res.rejectedCandidates || []).map((candidate, index) => (
                  <div key={`original-${candidate.gpuId}-${index}`} className="p-5">
                    <div className="font-semibold text-slate-900">{candidate.gpuName}</div>
                    <p className="mt-1 text-sm text-slate-600">
                      {candidate.reason || 'Не подходит'}
                    </p>
                    {candidate.code && (
                      <p className="mt-1 text-xs text-slate-400">Код: {candidate.code}</p>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </details>
      </div>
    </div>
  );
}
