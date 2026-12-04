// Матрица совместимости видеокарты: с поиском и пагинацией (для растущего каталога моделей),
// чистыми закруглениями и без информационного шума.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Hint } from './Hint';
import { ModelLogo } from './ModelLogo';
import { GpuVendorLogo } from './VendorLogo';
import { PaginationBar } from './PaginationBar';
import { evaluateGpuForModel } from '../engine';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';
import { cards, num } from '../format';

const head = 'text-xs font-semibold text-muted-foreground py-2.5 px-3';

export function GpuCapabilitiesSheet({ gpu, onClose }) {
  const { catalogData, runCalculation, setTestsGpuPreFilter } = useMockup();

  // Метка «протестирована / стенд»: каждый номер ведёт в карточку теста, стрелка — ко всем тестам этой карты
  const openTest = (id) => {
    onClose();
    go(`tests/${id}`);
  };
  const openAllTests = () => {
    setTestsGpuPreFilter(gpu.name);
    onClose();
    go('tests');
  };
  const testedChip = (tone, label) => (
    <span
      className={`inline-flex items-center gap-1 rounded-md pl-2 pr-1 py-0.5 text-[11px] font-medium border ${
        tone === 'green'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
          : 'bg-sky-50 text-sky-700 border-sky-200/80'
      }`}
    >
      {label} ·
      {(gpu.testIds || []).map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => openTest(id)}
          title={`Открыть тест № ${id}`}
          className="px-1 rounded hover:bg-white underline underline-offset-2 decoration-dotted"
        >
          № {id}
        </button>
      ))}
      <button
        type="button"
        onClick={openAllTests}
        title="Все тесты этой карты"
        aria-label="Все тесты этой карты"
        className="size-5 rounded grid place-items-center hover:bg-white"
      >
        <Icon icon="solar:arrow-right-linear" className="text-xs" />
      </button>
    </span>
  );
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  if (!gpu) return null;

  const evaluations = catalogData.models
    .filter((m) => !query.trim() || m.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map((m) => ({
      modelRow: m,
      eval: evaluateGpuForModel(gpu, m),
    }))
    .sort((a, b) => Number(Boolean(b.eval.best)) - Number(Boolean(a.eval.best)));

  const safePage = Math.min(page, Math.max(1, Math.ceil(evaluations.length / pageSize)));
  const pagedEvaluations = evaluations.slice((safePage - 1) * pageSize, safePage * pageSize);

  const pickAndCalculate = (modelRow, precision) => {
    runCalculation({
      model: modelRow.name,
      weights: precision.toLowerCase(),
      gpu: gpu.name,
    });
    onClose();
    go('result');
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[880px] max-h-[88vh] overflow-y-auto gap-4 p-6 rounded-2xl"
      >
        <DialogHeader className="gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5 pr-6">
            <GpuVendorLogo vendorOrName={`${gpu.vendor || ''} ${gpu.name}`} size={28} />
            <DialogTitle className="text-lg font-bold flex items-center gap-1.5">
              {gpu.name} · {gpu.memory} ГБ
              <Hint>
                Минимальное число карт (TP) на 1 копию модели при 16 сессиях, контексте 2 500
                токенов и доле памяти vLLM 90%.
              </Hint>
            </DialogTitle>
            {gpu.tested === 'verified' && testedChip('green', 'протестирована')}
            {gpu.tested === 'sim' && testedChip('sky', 'стенд')}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular">
              <span>
                Форм-фактор: <b className="text-foreground font-medium">{gpu.form ?? '—'}</b>
              </span>
              <span>
                TDP:{' '}
                <b className="text-foreground font-medium">{gpu.tdp ? `${gpu.tdp} Вт` : '—'}</b>
              </span>
              <span>
                FP8: <b className="text-foreground font-medium">{gpu.fp8 ?? 'нет'}</b>
              </span>
              <span>
                Цена:{' '}
                <b className="text-foreground font-medium">
                  {gpu.price ? `${gpu.price} млн ₽` : 'нет данных'}
                </b>
              </span>
            </div>

            <div className="relative w-56">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Поиск модели…"
                className="pl-9 h-8 text-xs rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </div>
          </div>
        </DialogHeader>

        <div className="border border-border rounded-xl overflow-hidden bg-background">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                <TableHead className={head}>Модель</TableHead>
                <TableHead className={head}>BF16</TableHead>
                <TableHead className={head}>FP8</TableHead>
                <TableHead className={`${head} text-right`}>1 узел</TableHead>
                <TableHead className="w-28 px-3" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedEvaluations.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-xs text-muted-foreground">
                    Модели по запросу не найдены
                  </TableCell>
                </TableRow>
              )}
              {pagedEvaluations.map(({ modelRow, eval: ev }) => (
                <TableRow key={modelRow.name} className="hover:bg-slate-50/70">
                  <TableCell className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ModelLogo name={modelRow.name} size={26} />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">{modelRow.name}</div>
                        <div className="text-[11px] text-muted-foreground tabular">
                          {modelRow.n}B парам.
                        </div>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="px-3 py-2.5 tabular">
                    {ev.bf16.fits ? (
                      <div className="leading-tight">
                        <span className="font-semibold text-sm text-foreground">
                          {cards(ev.bf16.tp)}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {num(ev.bf16.needGb, 0)} / {num(ev.bf16.availGb, 0)} ГБ
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="px-3 py-2.5 tabular">
                    {ev.fp8.fits ? (
                      <div className="leading-tight">
                        <span className="font-semibold text-sm text-foreground">
                          {cards(ev.fp8.tp)}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {num(ev.fp8.needGb, 0)} / {num(ev.fp8.availGb, 0)} ГБ
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="px-3 py-2.5 text-right tabular text-sm">
                    {ev.best ? (
                      <span className="font-semibold text-foreground">
                        ≈ {num(ev.best.rps, 1)} RPS
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="px-3 py-2.5 text-right">
                    {ev.best && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs rounded-lg font-medium hover:border-foreground"
                        onClick={() => pickAndCalculate(modelRow, ev.best.precision)}
                      >
                        В расчёт
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <PaginationBar
          page={safePage}
          pageSize={pageSize}
          total={evaluations.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizes={[6, 10, 20]}
        />
      </DialogContent>
    </Dialog>
  );
}
