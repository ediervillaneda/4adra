import { Handler } from 'hono';
import { CATEGORIES } from '../../domain/category/Category';
import { AppEnv } from './AppEnv';
import { successEnvelope } from './responseEnvelope';

/** Catálogo fijo (ADR-022): sin caso de uso, no hay nada que consultar ni autorizar por grupo. */
export const getCategoriesHandler: Handler<AppEnv> = (c) =>
  c.json(
    successEnvelope(
      CATEGORIES.map((category, order) => ({ ...category, order })),
      c.get('requestId'),
    ),
    200,
  );
