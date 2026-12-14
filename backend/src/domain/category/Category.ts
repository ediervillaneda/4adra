/**
 * Catálogo global de categorías de gasto (ADR-022): fijo, igual para todos los grupos. El `id` se
 * guarda en cada gasto, así que no se renombra ni se reutiliza.
 */
export interface Category {
  id: string;
  name: string;
  icon: string;
}

/** En el orden en que se muestran. */
export const CATEGORIES: readonly Category[] = [
  { id: 'groceries', name: 'Mercado', icon: '🛒' },
  { id: 'restaurants', name: 'Restaurantes', icon: '🍲' },
  { id: 'delivery', name: 'Domicilios', icon: '🛵' },
  { id: 'coffee', name: 'Cafés y snacks', icon: '☕' },
  { id: 'nightlife', name: 'Salidas y licores', icon: '🍺' },
  { id: 'taxi', name: 'Taxis y Uber', icon: '🚕' },
  { id: 'fuel', name: 'Combustible', icon: '⛽' },
  { id: 'parking', name: 'Peajes y parqueaderos', icon: '🅿️' },
  { id: 'vehicle', name: 'Mantenimiento vehículo', icon: '🔧' },
  { id: 'lodging', name: 'Alojamiento', icon: '🛌' },
  { id: 'tickets', name: 'Entradas', icon: '🎫' },
  { id: 'rent', name: 'Arriendo', icon: '🏠' },
  { id: 'home', name: 'Hogar y mantenimiento', icon: '🛠️' },
  { id: 'health', name: 'Salud', icon: '🏥' },
  { id: 'gifts', name: 'Regalos', icon: '🎁' },
  { id: 'other', name: 'Otros', icon: '📦' },
  { id: 'unknown', name: 'No lo recuerdo', icon: '❓' },
];

export function isCategoryId(value: unknown): value is string {
  return CATEGORIES.some((category) => category.id === value);
}
