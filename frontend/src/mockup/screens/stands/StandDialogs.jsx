// Модальные окна раздела «Стенды»:
// - Логи агента (чистая таблица событий)
// - Образы тестирования на стенде
// - Подключение Docker Registry
// - Добавление образа движка
// - Шпаргалка по ошибкам агента
// - Подтверждение удаления стенда
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';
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
import { Choice } from '../../components/Fields';
import { PaginationBar } from '../../components/PaginationBar';
import { EngineLogo, GpuVendorLogo } from '../../components/VendorLogo';
import { AGENT_DIAGNOSTICS } from '../../data/stands';
import { ExternalRegistryForm } from './ExternalRegistryForm';
import { CopyButton, FormattedLogBody, ImageKindTag } from './shared';
import { ARCH_OPTIONS, parseLogEntry } from './utils';

export function StandLogsDialog({ stand, onClose }) {
  return (
    <Dialog open={Boolean(stand)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[820px] max-h-[90vh] overflow-y-auto w-full"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Icon icon="solar:code-square-linear" className="text-slate-700 shrink-0" />
            <span className="truncate">Логи агента: {stand?.name}</span>
          </DialogTitle>
        </DialogHeader>
        {stand && (
          <div className="flex flex-col gap-3 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">Хост</div>
                <div className="font-mono font-medium text-slate-800 truncate">{stand.host}</div>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">API</div>
                <div className="font-mono font-medium text-slate-800 truncate">{stand.apiUrl}</div>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">Токен</div>
                <div className="font-mono font-medium text-slate-800 truncate">
                  {stand.tokenPreview}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">AGENT_ID</div>
                <div className="font-mono font-medium text-slate-800 truncate">
                  {stand.agentId || `agent-${stand.id}`}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  События ({(stand.logs || []).length})
                </span>
                <CopyButton text={(stand.logs || []).join('\n')} label="Копировать" />
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {(stand.logs || []).map((line, idx) => {
                  const entry = parseLogEntry(line);
                  return (
                    <div
                      key={idx}
                      className="px-3.5 py-2.5 flex items-baseline gap-3 text-xs leading-relaxed hover:bg-slate-50/70 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 shrink-0 w-[68px]">
                        <span
                          className={`size-1.5 rounded-full shrink-0 ${
                            entry.tone === 'ok'
                              ? 'bg-emerald-500'
                              : entry.tone === 'warn'
                                ? 'bg-amber-500'
                                : 'bg-sky-500'
                          }`}
                        />
                        <span className="tabular-nums text-[11px] text-slate-400">
                          {entry.time}
                        </span>
                      </span>
                      <div className="text-slate-700 min-w-0 flex-1 break-words">
                        <FormattedLogBody text={entry.body} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Закрыть
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function sizeToMb(size = '') {
  const m = /([\d.,]+)\s*(ГБ|МБ)/i.exec(size);
  if (!m) return 0;
  const n = Number(m[1].replace(',', '.'));
  return /ГБ/i.test(m[2]) ? n * 1024 : n;
}

function formatMb(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1).replace('.', ',')} ГБ` : `${Math.round(mb)} МБ`;
}

export function StandImagesDialog({
  stand,
  deployableImages,
  selectedImages,
  setSelectedImages,
  onAttachExternalImage,
  onSave,
  onClose,
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [showCustomReg, setShowCustomReg] = useState(false);
  const [customReg, setCustomReg] = useState({
    domain: '',
    username: '',
    password: '',
    imageName: 'vllm-openai',
    imageTag: 'v0.11.2',
    kind: 'gpu',
  });

  const pageSize = showCustomReg ? 3 : 5;
  const q = query.trim().toLowerCase();
  const filtered = q
    ? deployableImages.filter(
        (img) =>
          img.name.toLowerCase().includes(q) ||
          img.tag.toLowerCase().includes(q) ||
          (img.arch || '').toLowerCase().includes(q)
      )
    : deployableImages;
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const shown = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleImg = (fullImg) => {
    setSelectedImages((prev) =>
      prev.includes(fullImg) ? prev.filter((x) => x !== fullImg) : [...prev, fullImg]
    );
  };

  // Что изменится на стенде после «Сохранить»: что докачается, что удалится
  const installed = new Set(
    (stand?.engines || []).map((e) => e.fullImage).concat(stand?.engineImage || [])
  );
  const toPull = deployableImages.filter(
    (i) => selectedImages.includes(i.fullImage) && !installed.has(i.fullImage)
  );
  const toRemove = deployableImages.filter(
    (i) => installed.has(i.fullImage) && !selectedImages.includes(i.fullImage)
  );
  const pullMb = toPull.reduce((sum, i) => sum + sizeToMb(i.size), 0);
  const hasChanges = toPull.length > 0 || toRemove.length > 0;

  return (
    <Dialog open={Boolean(stand)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[740px] max-h-[90vh] overflow-y-auto w-full gap-4"
      >
        <DialogHeader>
          <DialogTitle className="text-base">Образы стенда: {stand?.name}</DialogTitle>
        </DialogHeader>
        {stand && (
          <div className="flex flex-col gap-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Icon
                  icon="solar:magnifier-linear"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
                />
                <Input
                  placeholder="Поиск образа по названию, тегу или GPU…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9 h-9 text-xs rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs rounded-lg gap-1.5 bg-white"
                onClick={() => setShowCustomReg((v) => !v)}
              >
                <Icon
                  icon={showCustomReg ? 'solar:minus-circle-linear' : 'solar:add-circle-linear'}
                  className="text-sm"
                />
                Внешний Registry
              </Button>
            </div>

            {showCustomReg && (
              <ExternalRegistryForm
                form={customReg}
                onChange={setCustomReg}
                submitLabel="Подключить и выбрать"
                onClose={() => setShowCustomReg(false)}
                onSubmit={() => {
                  const added = onAttachExternalImage(customReg, stand.hardware);
                  if (added) {
                    setSelectedImages((prev) =>
                      prev.includes(added.fullImage) ? prev : [...prev, added.fullImage]
                    );
                    setCustomReg({
                      domain: '',
                      username: '',
                      password: '',
                      imageName: 'vllm-openai',
                      imageTag: 'v0.11.2',
                      kind: 'gpu',
                    });
                    setShowCustomReg(false);
                  }
                }}
              />
            )}

            <div className="flex flex-col gap-1.5">
              {shown.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">Образы не найдены</div>
              ) : (
                shown.map((img) => {
                  const checked = selectedImages.includes(img.fullImage);
                  const onStand = installed.has(img.fullImage);
                  const rowState = checked
                    ? onStand
                      ? { label: 'на стенде', cls: 'bg-slate-100 text-slate-600' }
                      : { label: `докачается · ${img.size || '?'}`, cls: 'bg-sky-100 text-sky-800' }
                    : onStand
                      ? { label: 'будет удалён', cls: 'bg-rose-50 text-rose-700' }
                      : null;
                  return (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => toggleImg(img.fullImage)}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        checked
                          ? 'border-sky-300 bg-sky-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <EngineLogo name={img.name} arch={img.arch} kind={img.kind} size={26} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="font-semibold text-xs text-slate-900 truncate">
                              {img.name}:{img.tag}
                            </span>
                            {img.public ||
                            ['reg-ghcr', 'reg-dockerhub'].includes(img.registryId) ? (
                              <span className="text-[10px] px-1.5 rounded bg-emerald-50 text-emerald-700 shrink-0">
                                публичный
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 rounded bg-slate-100 text-slate-500 shrink-0">
                                {img.registryId === 'reg-t1'
                                  ? 'Т1 · закрытый'
                                  : img.registryDomain?.split('/')[0]}
                              </span>
                            )}
                          </span>
                          <span className="block text-[11px] text-slate-500 truncate mt-0.5">
                            {img.arch}
                          </span>
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {rowState ? (
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap ${rowState.cls}`}
                          >
                            {rowState.label}
                          </span>
                        ) : (
                          <>
                            <ImageKindTag kind={img.kind} />
                            <span className="text-[11px] text-slate-400 tabular-nums w-12 text-right">
                              {img.size}
                            </span>
                          </>
                        )}
                        {checked && (
                          <Icon
                            icon="solar:check-circle-linear"
                            className="text-base text-sky-600"
                          />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {filtered.length > pageSize && (
              <PaginationBar
                page={safePage}
                pageSize={pageSize}
                total={filtered.length}
                onPageChange={setPage}
              />
            )}

            {/* Итог изменений */}
            <div
              className={`rounded-xl border p-3.5 text-sm flex flex-col gap-1.5 ${
                hasChanges ? 'border-sky-200 bg-sky-50/60' : 'border-slate-200 bg-slate-50'
              }`}
            >
              {!hasChanges ? (
                <span className="text-slate-500">
                  Изменений нет – на стенде уже стоят выбранные образы.
                </span>
              ) : (
                <>
                  {toPull.length > 0 && (
                    <span className="flex items-start gap-2 text-slate-800">
                      <Icon
                        icon="solar:download-minimalistic-linear"
                        className="text-base text-sky-600 shrink-0 mt-0.5"
                      />
                      <span>
                        Докачается {toPull.length}{' '}
                        {toPull.length === 1 ? 'образ' : toPull.length < 5 ? 'образа' : 'образов'}
                        {pullMb > 0 && <b className="tabular-nums"> · ~{formatMb(pullMb)}</b>}:{' '}
                        <span className="font-mono text-xs">
                          {toPull.map((i) => `${i.name}:${i.tag}`).join(', ')}
                        </span>
                      </span>
                    </span>
                  )}
                  {toRemove.length > 0 && (
                    <span className="flex items-start gap-2 text-slate-800">
                      <Icon
                        icon="solar:trash-bin-trash-linear"
                        className="text-base text-rose-600 shrink-0 mt-0.5"
                      />
                      <span>
                        Остановится и удалится:{' '}
                        <span className="font-mono text-xs">
                          {toRemove.map((i) => `${i.name}:${i.tag}`).join(', ')}
                        </span>
                      </span>
                    </span>
                  )}
                  {toPull.length > 0 && (
                    <span className="text-xs text-slate-500 pl-6">
                      Пока образ качается, стенд продолжит принимать заявки на уже установленных
                      движках.
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button
            className="bg-slate-900 text-white hover:bg-slate-800"
            disabled={!hasChanges || selectedImages.length === 0}
            onClick={onSave}
          >
            {selectedImages.length === 0
              ? 'Выберите хотя бы один образ'
              : toPull.length > 0
                ? `Сохранить и докачать${pullMb > 0 ? ` ~${formatMb(pullMb)}` : ''}`
                : 'Сохранить'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AddRegistryDialog({ open, onOpenChange, form, setForm, onSubmit }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[540px] w-full"
      >
        <DialogHeader>
          <DialogTitle className="text-base">Подключить Docker Registry</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Field>
            <FieldLabel>Название</FieldLabel>
            <Input
              placeholder="Корпоративный Harbor / GitLab Registry"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
            />
          </Field>
          <Field>
            <FieldLabel>Домен Registry *</FieldLabel>
            <Input
              required
              placeholder="registry.company.ru:5050/ai"
              value={form.domain}
              onChange={(e) => setForm((f) => ({ ...f, domain: e.target.value }))}
              className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Пользователь</FieldLabel>
              <Input
                placeholder="deploy-token"
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
            <Field>
              <FieldLabel>Пароль / Токен</FieldLabel>
              <Input
                type="password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
          </div>
          <DialogFooter className="mt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" className="bg-slate-900 text-white hover:bg-slate-800">
              Подключить
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddImageDialog({ open, onOpenChange, registries, form, setForm, onSubmit }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[600px] w-full"
      >
        <DialogHeader>
          <DialogTitle className="text-base">Добавить образ движка</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Field>
            <FieldLabel>Реестр (Registry)</FieldLabel>
            <Select
              value={form.registryId}
              onValueChange={(v) => setForm((f) => ({ ...f, registryId: v }))}
            >
              <SelectTrigger className="w-full min-w-0 h-10 rounded-lg bg-white">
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
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
            <Field>
              <FieldLabel>Тег</FieldLabel>
              <Input
                placeholder="v0.11.2"
                value={form.tag}
                onChange={(e) => setForm((f) => ({ ...f, tag: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Тип</FieldLabel>
              <Select value={form.kind} onValueChange={(v) => setForm((f) => ({ ...f, kind: v }))}>
                <SelectTrigger className="w-full h-10 rounded-lg bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gpu">GPU движок</SelectItem>
                  <SelectItem value="sim">CPU симулятор</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Choice
              id="add-img-arch"
              label="Совместимость"
              options={ARCH_OPTIONS}
              value={form.arch}
              placeholder="Поиск платформы / GPU…"
              renderPrefix={(val) => <GpuVendorLogo vendorOrName={val} size={20} />}
              onChange={(v) => setForm((f) => ({ ...f, arch: v }))}
            />
          </div>
          <Field>
            <FieldLabel>Описание</FieldLabel>
            <Input
              placeholder="Краткое описание"
              value={form.summary}
              onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
              className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
            />
          </Field>
          <DialogFooter className="mt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" className="bg-slate-900 text-white hover:bg-slate-800">
              Добавить
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DiagnosticsDialog({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[860px] w-full"
      >
        <DialogHeader>
          <DialogTitle className="text-lg">Диагностика агента стенда</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 max-h-[70vh] overflow-y-auto pr-1">
          {AGENT_DIAGNOSTICS.map((d) => (
            <div key={d.symptom} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start gap-2.5">
                <Icon
                  icon="solar:danger-triangle-linear"
                  className="text-xl text-rose-600 shrink-0 mt-0.5"
                />
                <code className="font-mono text-[15px] font-semibold text-rose-700 break-words">
                  {d.symptom}
                </code>
              </div>
              <dl className="mt-3 grid grid-cols-[130px_1fr] gap-x-4 gap-y-2 text-[15px] leading-relaxed">
                <dt className="text-slate-500">Причина</dt>
                <dd className="text-slate-700">{d.cause}</dd>
                <dt className="text-slate-500">Что сделать</dt>
                <dd className="text-slate-900 font-medium">{d.fix}</dd>
              </dl>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Закрыть
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteStandDialog({ stand, onConfirm, onClose }) {
  return (
    <Dialog open={Boolean(stand)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm w-full">
        <DialogHeader>
          <DialogTitle className="text-base">Удалить стенд?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-slate-500">
          Стенд <b className="text-slate-900">{stand?.name}</b> ({stand?.host}) перестанет принимать
          новые заявки.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Удалить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
