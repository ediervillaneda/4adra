import { Routes } from '@angular/router';
import { guestGuard, sessionGuard } from './core/auth/session.guards';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [sessionGuard],
    loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent),
  },
  {
    path: 'entrar',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'perfil',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/profile/profile.component').then((m) => m.ProfileComponent),
  },
  {
    path: 'grupos/nuevo',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/groups/create-group/create-group.component').then(
        (m) => m.CreateGroupComponent,
      ),
  },
  {
    path: 'grupos/:groupId/editar',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/groups/edit-group/edit-group.component').then((m) => m.EditGroupComponent),
  },
  {
    path: 'grupos/:groupId/invitar',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/groups/invite-member/invite-member.component').then(
        (m) => m.InviteMemberComponent,
      ),
  },
  {
    path: 'grupos/:groupId/gastos/nuevo',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/expenses/create-expense/create-expense.component').then(
        (m) => m.CreateExpenseComponent,
      ),
  },
  {
    path: 'grupos/:groupId/gastos/eliminados',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/expenses/deleted-expenses/deleted-expenses.component').then(
        (m) => m.DeletedExpensesComponent,
      ),
  },
  {
    path: 'grupos/:groupId/gastos/:expenseId/editar',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/expenses/create-expense/create-expense.component').then(
        (m) => m.CreateExpenseComponent,
      ),
  },
  {
    path: 'grupos/:groupId/gastos/:expenseId',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/expenses/expense-detail/expense-detail.component').then(
        (m) => m.ExpenseDetailComponent,
      ),
  },
  {
    path: 'grupos/:groupId',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/groups/group-detail/group-detail.component').then(
        (m) => m.GroupDetailComponent,
      ),
  },
  {
    path: 'unirse/:code',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./features/invite-links/join-group.component').then((m) => m.JoinGroupComponent),
  },
  {
    path: 'privacidad',
    loadComponent: () =>
      import('./features/privacy/privacy.component').then((m) => m.PrivacyComponent),
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
