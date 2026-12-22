import { ValidationException } from '../../domain/errors/ValidationException';
import { NewExpense } from '../../domain/expense/NewExpense';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateIdempotencyKey(value: string | undefined): string {
  const key = value?.trim().toLowerCase() ?? '';
  if (!UUID_PATTERN.test(key)) {
    throw new ValidationException([{ field: 'Idempotency-Key', reason: 'must_be_uuid' }]);
  }
  return key;
}

/** Contenido normalizado del pedido, para reconocer un reintento con la misma clave. */
export function fingerprintOf(data: NewExpense): string {
  return JSON.stringify({
    title: data.title,
    description: data.description,
    // Como la hora: solo si la trae.
    categoryId: data.categoryId ?? undefined,
    paidBy: data.paidBy.toString(),
    amount: data.amount.toString(),
    currency: data.amount.currency,
    expenseDate: data.expenseDate.toISOString(),
    // Solo con hora, para no cambiar la huella de los pedidos que no la traen.
    expenseTime: data.expenseTime ?? undefined,
    participants: data.participants
      .map((userId) => userId.toString())
      .sort((left, right) => (left < right ? -1 : Number(left > right))),
    // Solo en montos exactos, para no cambiar la huella de los repartos en partes iguales.
    exactShares: data.exactShares?.map(({ userId, amount }) => [
      userId.toString(),
      amount.toString(),
    ]),
    percentages: data.percentageShares?.map(({ userId, percentage }) => [
      userId.toString(),
      percentage?.toString(),
    ]),
    shares: data.weightedShares?.map(({ userId, shares }) => [userId.toString(), shares]),
    // Importe y porcentaje de cada persona: quién tiene el fijo y quién el porcentaje cuenta.
    customShares: data.customShares?.map(({ userId, amount, percentage }) => [
      userId.toString(),
      amount.toString(),
      percentage?.toString(),
    ]),
  });
}

export function parseVersion(value: string | undefined): number {
  const version = Number(value);
  if (!/^[1-9][0-9]*$/.test(value ?? '') || !Number.isSafeInteger(version)) {
    throw new ValidationException([{ field: 'If-Match', reason: 'must_be_positive_integer' }]);
  }
  return version;
}
