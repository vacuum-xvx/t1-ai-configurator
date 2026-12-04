// Переиспользуемая компактная форма подключения образа из внешнего Docker Registry
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';

export function ExternalRegistryForm({
  form,
  onChange,
  onSubmit,
  onClose,
  submitLabel = 'Подключить и добавить',
}) {
  return (
    <div className="rounded-xl bg-slate-50/80 border border-slate-200 p-3.5 flex flex-col gap-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field className="sm:col-span-2">
          <FieldLabel>Домен Registry *</FieldLabel>
          <Input
            placeholder="registry.company.ru:5050/ml"
            value={form.domain}
            onChange={(e) => onChange({ ...form, domain: e.target.value })}
            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
          />
        </Field>
        <Field>
          <FieldLabel>Логин</FieldLabel>
          <Input
            placeholder="deploy-token"
            value={form.username}
            onChange={(e) => onChange({ ...form, username: e.target.value })}
            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
          />
        </Field>
        <Field>
          <FieldLabel>Пароль / Токен</FieldLabel>
          <Input
            type="password"
            placeholder="••••••••"
            value={form.password}
            onChange={(e) => onChange({ ...form, password: e.target.value })}
            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
          />
        </Field>
        <Field>
          <FieldLabel>Образ *</FieldLabel>
          <Input
            placeholder="vllm-openai"
            value={form.imageName}
            onChange={(e) => onChange({ ...form, imageName: e.target.value })}
            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
          />
        </Field>
        <Field>
          <FieldLabel>Тег</FieldLabel>
          <Input
            placeholder="v0.11.2"
            value={form.imageTag}
            onChange={(e) => onChange({ ...form, imageTag: e.target.value })}
            className="h-9 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 text-xs rounded-lg"
          onClick={onClose}
        >
          Скрыть
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!form.domain.trim() || !form.imageName.trim()}
          className="h-8 text-xs rounded-lg bg-slate-900 text-white hover:bg-slate-800"
          onClick={onSubmit}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
