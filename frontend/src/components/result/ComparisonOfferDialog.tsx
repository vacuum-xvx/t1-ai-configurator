import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export type OfferVariant = 'A' | 'B';

export interface OfferForm {
  customer: string;
  variant: OfferVariant;
  validDays: number;
  vat: number;
  includeAlternative: boolean;
  /** Ссылка на сравнение и QR-код для печатного экземпляра. */
  includeLink: boolean;
  comment: string;
  issuedAt: Date;
}

type OfferFields = Omit<OfferForm, 'vat'> & { vatInput: string };

const validityOptions = [14, 30, 60];
const vatOptions = [0, 10, 20, 22];
const optionClassName =
  'h-7 rounded-md text-xs font-medium whitespace-nowrap text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm';

/** Высота документа на листе A4 с полями 12 мм: 273 мм минус запас на округление браузера. */
const PRINT_HEIGHT_MM = 264;

/**
 * КП всегда ровно на одну страницу: меряем документ в ширину листа и, если он выше листа,
 * равномерно уменьшаем через --offer-scale. Подвал в печати прижат к низу листа.
 */
function fitOfferToPage() {
  const report = document.querySelector<HTMLElement>('body > .comparison-report');
  const offer = report?.querySelector<HTMLElement>('.comparison-offer-document');
  if (!report || !offer) return;
  report.classList.add('comparison-report-measure');
  const pxPerMm = 96 / 25.4;
  const heightMm = offer.getBoundingClientRect().height / pxPerMm;
  report.classList.remove('comparison-report-measure');
  const scale = heightMm > PRINT_HEIGHT_MM ? PRINT_HEIGHT_MM / heightMm : 1;
  offer.style.setProperty('--offer-scale', scale.toFixed(4));
}

export default function ComparisonOfferDialog({
  variants,
  error,
  ready,
  onRetry,
  onClose,
  renderDocument,
  onIncludeLink,
  hasShareLink,
}: {
  variants: Record<OfferVariant, string>;
  /** Сравнение сохранено – можно дать ссылку; вызывается, когда пользователь включил галочку. */
  onIncludeLink?: () => void;
  /** Публичная ссылка уже существует – тогда галочка включена сразу без повторной публикации. */
  hasShareLink?: boolean;
  error?: string;
  ready: boolean;
  onRetry: () => void;
  onClose: () => void;
  renderDocument: (form: OfferForm) => ReactNode;
}) {
  const [fields, setFields] = useState<OfferFields>(() => ({
    customer: '',
    variant: 'A',
    validDays: 30,
    vatInput: '22',
    includeAlternative: true,
    includeLink: Boolean(hasShareLink),
    comment: '',
    issuedAt: new Date(),
  }));
  const { vatInput, ...offer } = fields;
  const form: OfferForm = { ...offer, vat: Math.min(50, Math.max(0, Number(vatInput) || 0)) };
  const documentPreview = ready ? renderDocument(form) : null;

  // Печать из меню браузера (Ctrl+P) тоже ровно на один лист, не только кнопкой «Скачать PDF»
  useEffect(() => {
    window.addEventListener('beforeprint', fitOfferToPage);
    return () => window.removeEventListener('beforeprint', fitOfferToPage);
  }, []);

  const wantsLink = fields.includeLink;
  useEffect(() => {
    if (wantsLink) onIncludeLink?.();
  }, [wantsLink, onIncludeLink]);

  function update(patch: Partial<OfferFields>) {
    setFields((previous) => ({ ...previous, ...patch }));
  }

  function download() {
    fitOfferToPage();
    const title = document.title;
    document.title = [
      'КП',
      form.customer.trim() || variants[form.variant],
      form.issuedAt.toLocaleDateString('ru-RU'),
    ].join(' ');
    try {
      window.print();
    } finally {
      document.title = title;
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="xl" className="gap-0 overflow-hidden p-0">
        <div className="grid max-h-[85dvh] min-h-0 overflow-y-auto md:grid-cols-[300px_minmax(0,1fr)] md:overflow-hidden">
          <div className="flex flex-col gap-4 border-border p-5 md:overflow-y-auto md:border-r">
            <DialogTitle className="pr-8">Коммерческое предложение</DialogTitle>
            <DialogDescription className="sr-only">
              Проверьте предложение. В окне печати выберите принтер или «Сохранить как PDF».
            </DialogDescription>

            <label className="grid gap-1.5 text-sm">
              <span className="text-muted-foreground">Заказчик</span>
              <Input
                className="h-9"
                placeholder="ООО «Компания»"
                value={form.customer}
                onChange={(event) => update({ customer: event.target.value })}
              />
            </label>

            <label className="grid min-w-0 gap-1.5 text-sm">
              <span className="text-muted-foreground">Вариант</span>
              <select
                className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm"
                value={form.variant}
                onChange={(event) => update({ variant: event.target.value === 'B' ? 'B' : 'A' })}
              >
                <option value="A">A: {variants.A}</option>
                <option value="B">B: {variants.B}</option>
              </select>
            </label>

            <div className="grid gap-1.5 text-sm">
              <span className="text-muted-foreground">Действует</span>
              <div
                role="group"
                aria-label="Срок действия"
                className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
              >
                {validityOptions.map((days) => (
                  <button
                    key={days}
                    type="button"
                    className={optionClassName}
                    aria-pressed={form.validDays === days}
                    onClick={() => update({ validDays: days })}
                  >
                    {days} дней
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={form.includeAlternative}
                onCheckedChange={(checked) => update({ includeAlternative: checked === true })}
              />
              Показать 2 альтернативы
            </label>

            {onIncludeLink && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={form.includeLink}
                  onCheckedChange={(checked) => update({ includeLink: checked === true })}
                />
                <span>
                  Ссылка на сравнение
                  <span className="block text-xs text-muted-foreground">
                    Заказчик откроет сравнение без входа по ссылке в PDF или по QR-коду на бумаге.
                  </span>
                </span>
              </label>
            )}

            <div className="grid gap-1.5 text-sm">
              <span className="text-muted-foreground">НДС</span>
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Готовые ставки НДС"
                  className="grid flex-1 grid-cols-4 gap-1 rounded-lg bg-muted p-1"
                >
                  {vatOptions.map((vat) => (
                    <button
                      key={vat}
                      type="button"
                      className={optionClassName}
                      aria-pressed={form.vat === vat}
                      onClick={() => update({ vatInput: String(vat) })}
                    >
                      {vat === 0 ? 'Без' : vat + ' %'}
                    </button>
                  ))}
                </div>
                <Input
                  className="h-9 w-[72px] tabular-nums"
                  type="number"
                  aria-label="Ставка НДС, %"
                  min={0}
                  max={50}
                  step={0.5}
                  value={vatInput}
                  onChange={(event) => update({ vatInput: event.target.value })}
                  onBlur={() => {
                    if (vatInput) update({ vatInput: String(form.vat) });
                  }}
                />
              </div>
            </div>

            <label className="grid gap-1.5 text-sm">
              <span className="text-muted-foreground">Комментарий</span>
              <textarea
                className="resize-y rounded-lg border border-input bg-background px-2.5 py-2 text-sm focus-visible:outline-ring"
                placeholder="Сроки поставки, условия…"
                rows={3}
                value={form.comment}
                onChange={(event) => update({ comment: event.target.value })}
              />
            </label>

            <Button className="mt-auto h-10" type="button" disabled={!ready} onClick={download}>
              <Download aria-hidden="true" /> Печать или PDF
            </Button>
          </div>

          <div className="min-w-0 bg-muted p-4 md:overflow-y-auto md:p-5">
            <div className="mx-auto max-w-[640px] rounded-md bg-white p-4 shadow-sm sm:p-8">
              {ready ? (
                documentPreview
              ) : error ? (
                <div className="grid justify-items-start gap-3">
                  <p role="alert" className="text-destructive-text">
                    {error}
                  </p>
                  <Button type="button" variant="outline" onClick={onRetry}>
                    Повторить загрузку
                  </Button>
                </div>
              ) : (
                <p role="status">Загружаем данные для предложения…</p>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
      {documentPreview &&
        createPortal(
          <div className="comparison-report">{renderDocument(form)}</div>,
          document.body
        )}
    </Dialog>
  );
}
