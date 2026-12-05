// Экран управления пользователями (доступен роли ADMIN):
// - Лаконичный выбор роли буквально из двух кнопок (User / Admin) и в таблице, и при создании
// - Спокойные семантические цвета статусов, чистая пагинация и свёрнутая матрица прав
import { Fragment, useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Hint } from '../components/Hint';
import { Panel } from '../components/Panel';
import { PaginationBar } from '../components/PaginationBar';
import { useMockup } from '../store/MockupContext';
import { permissionMatrixGroups, ROLES } from '../data/permissions';

const head = 'text-xs font-semibold text-muted-foreground py-3 px-3';

export default function UsersScreen() {
  const { users, setUsers, currentUser, can, pushNotification, logAction } = useMockup();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [adding, setAdding] = useState(false);
  const [newRole, setNewRole] = useState(ROLES.USER);
  const [confirmDelete, setConfirmDelete] = useState(null);

  if (!can('users.view')) {
    return (
      <Panel className="max-w-lg mx-auto my-12 text-center">
        <Icon icon="solar:danger-circle-bold" className="text-3xl text-red-600 mx-auto mb-2" />
        <h2 className="text-lg font-bold">Раздел доступен администратору</h2>
      </Panel>
    );
  }

  const filtered = users.filter((u) => {
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q);
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchQuery && matchRole;
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const changeRole = (user, nextRole) => {
    if (user.role === nextRole) return;
    setUsers((list) => list.map((u) => (u.id === user.id ? { ...u, role: nextRole } : u)));
    logAction('Пользователи', `Назначил роль ${nextRole}`, user.name);
    pushNotification({
      title: `Роль изменена: ${user.name}`,
      body: nextRole === ROLES.ADMIN ? 'Назначена роль Admin' : 'Назначена роль User',
      kind: 'info',
    });
  };

  const toggleBlock = (user) => {
    const nextStatus = user.status === 'blocked' ? 'active' : 'blocked';
    setUsers((list) => list.map((u) => (u.id === user.id ? { ...u, status: nextStatus } : u)));
    logAction(
      'Пользователи',
      nextStatus === 'blocked' ? 'Заблокировал' : 'Разблокировал',
      user.name,
      user.email
    );
    pushNotification({
      title: nextStatus === 'blocked' ? 'Пользователь заблокирован' : 'Доступ открыт',
      body: `${user.name} (${user.email})`,
      kind: nextStatus === 'blocked' ? 'warn' : 'success',
    });
  };

  const deleteUser = (user) => {
    setUsers((list) => list.filter((u) => u.id !== user.id));
    logAction('Пользователи', 'Удалил пользователя', user.name, user.email);
    setConfirmDelete(null);
    pushNotification({
      title: 'Пользователь удалён',
      body: `${user.name} (${user.email})`,
      kind: 'info',
    });
  };

  const handleCreateUser = (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    const email = String(fd.get('email') || '').trim();
    const department = String(fd.get('department') || '').trim() || 'Инженерный блок';
    if (!name || !email) return;

    const newId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
    setUsers((prev) => [
      {
        id: newId,
        name,
        email,
        password: newRole === ROLES.ADMIN ? 'admin' : 'user',
        department,
        role: newRole,
        status: 'active',
        lastLogin: 'не входил',
      },
      ...prev,
    ]);
    setAdding(false);
    logAction('Пользователи', 'Добавил пользователя', name, `${email} · ${newRole}`);
    setNewRole(ROLES.USER);
    pushNotification({
      title: 'Пользователь добавлен',
      body: `${name} · ${newRole === ROLES.ADMIN ? 'Admin' : 'User'}`,
      kind: 'success',
    });
  };

  return (
    <div className="mockup-fade-up flex flex-col gap-5">
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            Пользователи
            <span className="text-sm font-normal text-muted-foreground tabular">
              {users.length}
            </span>
          </span>
        }
        actions={
          <Button
            size="sm"
            className="rounded-lg"
            onClick={() => {
              setNewRole(ROLES.USER);
              setAdding(true);
            }}
          >
            <Icon icon="solar:add-circle-linear" />
            Добавить
          </Button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="relative w-full sm:w-72">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              placeholder="Поиск по имени, почте или отделу…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="pl-9 h-9 rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
            />
          </div>
          <div className="inline-flex items-center gap-1 bg-muted p-[3px] rounded-lg">
            {[
              ['ALL', 'Все'],
              [ROLES.USER, 'User'],
              [ROLES.ADMIN, 'Admin'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setRoleFilter(id);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  roleFilter === id
                    ? 'bg-background shadow-xs text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="border border-border rounded-xl overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-b border-border">
                <TableHead className={head}>Сотрудник</TableHead>
                <TableHead className={head}>Отдел</TableHead>
                <TableHead className={head}>Роль</TableHead>
                <TableHead className={head}>Статус</TableHead>
                <TableHead className={head}>Вход</TableHead>
                <TableHead className={`${head} text-right`}>Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <TableRow key={u.id} className={u.status === 'blocked' ? 'opacity-65' : ''}>
                    <TableCell className="px-3 py-2.5">
                      <div className="font-semibold text-sm">
                        {u.name}{' '}
                        {isSelf && (
                          <span className="text-xs font-normal text-muted-foreground">(вы)</span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-sm text-muted-foreground">
                      {u.department}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      {/* Две компактные кнопки выбора роли вместо выпадающего списка */}
                      <div className="inline-grid grid-cols-2 gap-0.5 bg-muted p-0.5 rounded-lg">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => changeRole(u, ROLES.USER)}
                          className={`h-6 px-2.5 rounded-md text-xs font-medium transition-colors disabled:cursor-default ${
                            u.role === ROLES.USER
                              ? 'bg-background text-foreground font-semibold shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          User
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => changeRole(u, ROLES.ADMIN)}
                          className={`h-6 px-2.5 rounded-md text-xs font-medium transition-colors disabled:cursor-default ${
                            u.role === ROLES.ADMIN
                              ? 'bg-background text-foreground font-semibold shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Admin
                        </button>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      {u.status === 'active' ? (
                        <Badge className="rounded-md px-2 py-0.5 text-[11px] font-medium border bg-emerald-50 text-emerald-700 border-emerald-200/80 shadow-none">
                          активен
                        </Badge>
                      ) : (
                        <Badge className="rounded-md px-2 py-0.5 text-[11px] font-medium border bg-red-50 text-red-700 border-red-200/80 shadow-none">
                          заблокирован
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-xs text-muted-foreground tabular">
                      {u.lastLogin}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-grid grid-cols-[118px_32px] items-center justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 w-[118px] px-2.5 text-xs rounded-lg"
                          disabled={isSelf}
                          onClick={() => toggleBlock(u)}
                        >
                          {u.status === 'blocked' ? 'Разблокировать' : 'Блокировать'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="size-8 rounded-lg"
                          disabled={isSelf}
                          aria-label={`Удалить ${u.name}`}
                          onClick={() => setConfirmDelete(u)}
                        >
                          <Icon icon="solar:trash-bin-trash-linear" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <PaginationBar
          page={safePage}
          pageSize={pageSize}
          total={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </Panel>

      <details className="group border border-border rounded-xl bg-background p-4">
        <summary className="cursor-pointer list-none flex items-center justify-between gap-3 font-semibold text-sm">
          <span className="inline-flex items-center gap-2">
            <Icon
              icon="solar:alt-arrow-right-linear"
              className="transition-transform group-open:rotate-90"
            />
            Матрица прав доступа
          </span>
          <span className="text-xs font-normal text-muted-foreground">User / Admin</span>
        </summary>
        <div className="mt-3 border border-border rounded-xl overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-b border-border">
                <TableHead className={head}>Действие</TableHead>
                <TableHead className={`${head} text-center w-24`}>User</TableHead>
                <TableHead className={`${head} text-center w-24`}>Admin</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {permissionMatrixGroups.map((grp) => (
                <Fragment key={grp.group}>
                  <TableRow className="bg-muted/25 hover:bg-muted/25">
                    <TableCell
                      colSpan={3}
                      className="px-3 py-1.5 text-[11px] font-semibold uppercase text-muted-foreground"
                    >
                      {grp.group}
                    </TableCell>
                  </TableRow>
                  {grp.rows.map((r) => (
                    <TableRow key={r.action}>
                      <TableCell className="px-3 py-2 text-sm">{r.action}</TableCell>
                      <TableCell className="px-3 py-2 text-center">
                        {r.user ? (
                          <Icon
                            icon="solar:check-circle-bold"
                            className="inline text-emerald-600 text-base"
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-center">
                        {r.admin ? (
                          <Icon
                            icon="solar:check-circle-bold"
                            className="inline text-emerald-600 text-base"
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>

      {/* Диалог добавления нового сотрудника — роль выбирается буквально двумя кнопками */}
      {adding && (
        <Dialog open onOpenChange={(o) => !o && setAdding(false)}>
          <DialogContent
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="sm:max-w-[540px] rounded-2xl"
          >
            <DialogHeader>
              <DialogTitle>Новый пользователь</DialogTitle>
            </DialogHeader>
            <form
              id="create-user-form"
              onSubmit={handleCreateUser}
              className="flex flex-col gap-3.5"
            >
              <Field>
                <FieldLabel htmlFor="u-name">Имя и фамилия</FieldLabel>
                <Input
                  id="u-name"
                  name="name"
                  required
                  placeholder="Иван Петров"
                  className="rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="u-email">Email</FieldLabel>
                <Input
                  id="u-email"
                  name="email"
                  type="email"
                  required
                  placeholder="i.petrov@t1-configurator.ru"
                  className="rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="u-dept">Отдел</FieldLabel>
                <Input
                  id="u-dept"
                  name="department"
                  placeholder="Пресейл ИИ-решений"
                  className="rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
              <Field>
                <FieldLabel className="inline-flex items-center gap-1">
                  Роль
                  <Hint>
                    User: расчёты, тесты, сравнение и добавление статей TCO. Admin: полное
                    управление каталогом, API, формулами и пользователями.
                  </Hint>
                </FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewRole(ROLES.USER)}
                    className={`h-10 rounded-lg border text-sm font-semibold transition-colors ${
                      newRole === ROLES.USER
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border bg-background text-foreground hover:border-foreground/40'
                    }`}
                  >
                    User
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewRole(ROLES.ADMIN)}
                    className={`h-10 rounded-lg border text-sm font-semibold transition-colors ${
                      newRole === ROLES.ADMIN
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border bg-background text-foreground hover:border-foreground/40'
                    }`}
                  >
                    Admin
                  </button>
                </div>
              </Field>
            </form>
            <DialogFooter>
              <Button variant="outline" className="rounded-lg" onClick={() => setAdding(false)}>
                Отмена
              </Button>
              <Button type="submit" form="create-user-form" className="rounded-lg">
                Добавить
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {confirmDelete && (
        <Dialog open onOpenChange={(o) => !o && setConfirmDelete(null)}>
          <DialogContent
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="sm:max-w-sm rounded-2xl"
          >
            <DialogHeader>
              <DialogTitle>Удалить пользователя?</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Учётная запись <b>{confirmDelete.name}</b> ({confirmDelete.email}) будет удалена.
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                className="rounded-lg"
                onClick={() => setConfirmDelete(null)}
              >
                Отмена
              </Button>
              <Button
                variant="destructive"
                className="rounded-lg"
                onClick={() => deleteUser(confirmDelete)}
              >
                Удалить
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
