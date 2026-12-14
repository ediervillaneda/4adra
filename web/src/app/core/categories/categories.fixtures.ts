import { signal } from '@angular/core';
import { Category } from '../../shared/api';

export const CATEGORIES: Category[] = [
  { id: 'groceries', name: 'Mercado', icon: '🛒' },
  { id: 'taxi', name: 'Taxis y Uber', icon: '🚕' },
];

export const FAKE_CATEGORIES = {
  categories: signal(CATEGORIES),
  load: () => Promise.resolve(),
};
