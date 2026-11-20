import { useLocation, useNavigate } from 'react-router';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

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

export default function ResultPage() {
  const { state } = useLocation();
  const navigate = useNavigate();

  const res = state?.result;
  const formData = state?.formData || {};

  const calculationId = res?.calculationId ?? res?.id;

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

  const candidates = res.candidates ?? (selected ? [selected] : []);
  const rejectedCandidates = res.rejectedCandidates ?? [];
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

  const modelName = selected?.modelName || 'Результат подбора';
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
            <span className="font-bold">
              {isSuccess ? 'Помещается.' : 'Подходящая конфигурация не найдена.'}
            </span>
            {isSuccess && (
              <>
                {' '}
                Выбранный вариант — {number(servers, 0)} сервер(ов), {number(selected.gpuCount, 0)}{' '}
                GPU {gpuName}.
              </>
            )}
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
            <h2 className="text-lg font-bold text-slate-900">Сравнение GPU-конфигураций</h2>
            <span className="text-sm text-slate-500">
              Подходит: {candidates.length} из {candidates.length + rejectedCandidates.length}
            </span>
          </div>

          {candidates.length > 0 ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-50 text-sm font-semibold text-slate-600">
                    <th scope="col" className="px-4 py-4 text-left">
                      GPU и платформа
                    </th>
                    <th scope="col" className="px-3 py-4">
                      Количество карт
                    </th>
                    <th scope="col" className="px-3 py-4">
                      Серверы
                    </th>
                    <th scope="col" className="px-3 py-4">
                      CAPEX, ₽
                    </th>
                    <th scope="col" className="px-3 py-4">
                      TCO, ₽
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((candidate) => {
                    const isSelected =
                      selected &&
                      candidate.gpuId === selected.gpuId &&
                      candidate.platformId === selected.platformId &&
                      candidate.tp === selected.tp;

                    return (
                      <tr
                        key={`${candidate.gpuId}-${candidate.platformId}-${candidate.tp}`}
                        className={`border-b border-slate-100 ${isSelected ? 'bg-green-50' : 'bg-white'}`}
                      >
                        <th scope="row" className="px-4 py-4 text-left text-sm">
                          <div className="font-semibold text-slate-900">{candidate.gpuName}</div>
                          {candidate.platformName && (
                            <div className="font-normal text-slate-600">
                              {candidate.platformName}
                            </div>
                          )}
                          {isSelected && (
                            <div className="text-xs font-medium text-green-700">
                              Выбранная конфигурация
                            </div>
                          )}
                        </th>
                        <TableCell>{number(candidate.gpuCount, 0)}</TableCell>
                        <TableCell>{number(candidate.servers, 0)}</TableCell>
                        <TableCell>{money(candidate.capexRub)}</TableCell>
                        <TableCell>{money(candidate.totalTcoRub)}</TableCell>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-2xl border border-slate-200 p-5 text-sm text-slate-500">
              Подходящих конфигураций нет.
            </p>
          )}
        </section>

        <details className="group overflow-hidden rounded-2xl border border-slate-200">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-5 font-bold text-slate-900">
            <Icon
              icon="solar:alt-arrow-right-linear"
              className="transition-transform group-open:rotate-90"
            />
            Отсеяно: {rejectedCandidates.length}
          </summary>

          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {rejectedCandidates.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">Отсеянных вариантов нет.</p>
            ) : (
              rejectedCandidates.map((candidate, index) => (
                <div key={`${candidate.gpuId}-${candidate.platformId}-${index}`} className="p-5">
                  <div className="font-semibold text-slate-900">{candidate.gpuName}</div>
                  {candidate.platformName && (
                    <div className="text-sm text-slate-600">{candidate.platformName}</div>
                  )}
                  <p className="mt-1 text-sm text-slate-600">{candidate.reason || 'Не подходит'}</p>
                  {candidate.code && (
                    <p className="mt-1 text-xs text-slate-400">Код: {candidate.code}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </details>
      </div>
    </div>
  );
}
