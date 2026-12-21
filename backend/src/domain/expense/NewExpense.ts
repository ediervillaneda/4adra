import { isCategoryId } from '../category/Category';
import { ValidationException, ValidationIssue } from '../errors/ValidationException';
import { CurrencyMismatchException } from '../money/errors';
import { InvalidSplitException } from './errors';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { SplitShare } from './EqualSplitStrategy';
import { CustomSplitStrategy } from './CustomSplitStrategy';
import { ExactAmountSplitStrategy } from './ExactAmountSplitStrategy';
import { Percentage } from './Percentage';
import { PercentageSplitStrategy } from './PercentageSplitStrategy';
import { SharesSplitStrategy } from './SharesSplitStrategy';

/** Datos validados para registrar un gasto (docs/api/Expenses.md). */
export interface NewExpense {
  title: string;
  description: string | null;
  /** Id del catálogo, o `null` si el gasto no tiene categoría. */
  categoryId: string | null;
  paidBy: UserId;
  amount: Money;
  expenseDate: Date;
  /** Hora "de pared" del gasto (HH:MM, 24 h, sin zona horaria); solo se muestra y ordena. */
  expenseTime: string | null;
  participants: UserId[];
  /** Solo en un reparto EXACT_AMOUNT: la parte de cada participante, ya validada. */
  exactShares?: SplitShare[];
  /** Solo en un reparto PERCENTAGE: la parte de cada participante con su porcentaje. */
  percentageShares?: SplitShare[];
  /** Solo en un reparto SHARES: el importe y las partes de cada participante. */
  weightedShares?: SplitShare[];
  /** Solo en un reparto CUSTOM: la parte de cada participante (fija o por porcentaje del saldo). */
  customShares?: SplitShare[];
}

const TITLE_MAX_LENGTH = 120;
const DESCRIPTION_MAX_LENGTH = 500;
/** Tasa 1 escrita como decimal ("1", "1.000000"). */
const RATE_ONE = /^1(?:\.0+)?$/;
/** El día del gasto a las 00:00 Z (con o sin milisegundos). */
const TIME_OF_DAY = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY_AT_MIDNIGHT_UTC = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/;

/**
 * Valida una carga no confiable contra la moneda base del grupo y devuelve el gasto normalizado.
 * Que pagador y participantes sean miembros activos lo revisa el caso de uso.
 */
export function validateNewExpense(input: unknown, groupCurrency: string): NewExpense {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ValidationException([{ field: 'body', reason: 'must_be_object' }]);
  }
  const body = input as Record<string, unknown>;
  const issues: ValidationIssue[] = [];

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 1 || title.length > TITLE_MAX_LENGTH) {
    issues.push({ field: 'title', reason: 'length_1_to_120' });
  }
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > DESCRIPTION_MAX_LENGTH) {
    issues.push({ field: 'description', reason: 'max_length_500' });
  }
  const paidBy = typeof body.paidBy === 'string' && body.paidBy.trim() !== '' ? body.paidBy : null;
  if (paidBy === null) {
    issues.push({ field: 'paidBy', reason: 'required' });
  }
  const expenseDate = parseDayAtMidnightUtc(body.expenseDate);
  if (expenseDate === null) {
    issues.push({ field: 'expenseDate', reason: 'must_be_day_at_midnight_utc' });
  }
  const expenseTime = parseExpenseTime(body.expenseTime);
  if (expenseTime === undefined) {
    issues.push({ field: 'expenseTime', reason: 'must_be_hh_mm' });
  }
  const categoryId = body.categoryId ?? null;
  if (categoryId !== null && !isCategoryId(categoryId)) {
    issues.push({ field: 'categoryId', reason: 'unknown_category' });
  }
  if (issues.length > 0 || paidBy === null || expenseDate === null || expenseTime === undefined) {
    throw new ValidationException(issues);
  }

  if (body.currency !== groupCurrency || !isRateOneOrAbsent(body.exchangeRate)) {
    throw new CurrencyMismatchException();
  }

  const split = parseSplit(body.split);
  const amount = Money.parsePositive(
    typeof body.amount === 'string' ? body.amount : '',
    groupCurrency,
  );
  return {
    title,
    description: description === '' ? null : description,
    categoryId: categoryId as string | null,
    paidBy: UserId.fromString(paidBy),
    amount,
    expenseDate,
    expenseTime,
    participants: split.participants,
    ...(split.type === 'EXACT_AMOUNT' ? { exactShares: parseExactShares(split, amount) } : {}),
    ...(split.type === 'PERCENTAGE'
      ? { percentageShares: parsePercentageShares(split, amount) }
      : {}),
    ...(split.type === 'SHARES' ? { weightedShares: parseWeightedShares(split, amount) } : {}),
    ...(split.type === 'CUSTOM' ? { customShares: parseCustomShares(split, amount) } : {}),
  };
}

/** Ausente o `null` es "sin hora"; `undefined` en el resultado significa formato inválido. */
function parseExpenseTime(value: unknown): string | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }
  return typeof value === 'string' && TIME_OF_DAY.test(value) ? value : undefined;
}

function parseDayAtMidnightUtc(value: unknown): Date | null {
  const match = typeof value === 'string' ? DAY_AT_MIDNIGHT_UTC.exec(value) : null;
  if (!match) {
    return null;
  }
  const date = new Date(value as string);
  // Rechaza días que no existen (2026-02-30), que Date corre al mes siguiente.
  return date.toISOString().slice(0, 10) === match[1] ? date : null;
}

function isRateOneOrAbsent(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && RATE_ONE.test(value));
}

interface ParsedSplit {
  type: 'EQUAL' | 'EXACT_AMOUNT' | 'PERCENTAGE' | 'SHARES' | 'CUSTOM';
  participants: UserId[];
  /** Los participantes tal como llegaron, en el mismo orden que `participants`. */
  entries: Record<string, unknown>[];
}

/** Tipo admitido y participantes: al menos uno, cada uno con `userId` y sin repetir. */
function parseSplit(value: unknown): ParsedSplit {
  const split =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const { type } = split;
  if (
    (type !== 'EQUAL' &&
      type !== 'EXACT_AMOUNT' &&
      type !== 'PERCENTAGE' &&
      type !== 'SHARES' &&
      type !== 'CUSTOM') ||
    !Array.isArray(split.participants) ||
    split.participants.length === 0
  ) {
    throw new InvalidSplitException();
  }
  const entries = (split.participants as unknown[]).map(
    (participant) => (participant ?? {}) as Record<string, unknown>,
  );
  const participants = entries.map(({ userId }) => {
    if (typeof userId !== 'string' || userId.trim() === '') {
      throw new InvalidSplitException();
    }
    return UserId.fromString(userId);
  });
  if (new Set(participants.map((userId) => userId.toString())).size !== participants.length) {
    throw new InvalidSplitException();
  }
  return { type, participants, entries };
}

/** Un monto positivo por participante, con los decimales de la moneda, que totalicen el gasto. */
function parseExactShares({ participants, entries }: ParsedSplit, amount: Money): SplitShare[] {
  const shares = participants.map((userId, index) => {
    const text = entries[index]?.amount;
    try {
      return {
        userId,
        amount: Money.parsePositive(typeof text === 'string' ? text : '', amount.currency),
      };
    } catch {
      // Un monto de participante mal escrito es un reparto inválido, no un monto del gasto. La
      // moneda ya se validó con el monto total.
      throw new InvalidSplitException();
    }
  });
  return new ExactAmountSplitStrategy().split(amount, shares);
}

/** Un porcentaje positivo por participante, de hasta dos decimales, que sumen 100. */
function parsePercentageShares(
  { participants, entries }: ParsedSplit,
  amount: Money,
): SplitShare[] {
  return new PercentageSplitStrategy().split(
    amount,
    participants.map((userId, index) => {
      const text = entries[index]?.percentage;
      return { userId, percentage: Percentage.parse(typeof text === 'string' ? text : '') };
    }),
  );
}

/** Un importe fijo o un porcentaje por participante; el cálculo lo hace CustomSplitStrategy. */
function parseCustomShares({ participants, entries }: ParsedSplit, amount: Money): SplitShare[] {
  return new CustomSplitStrategy().split(
    amount,
    participants.map((userId, index) => {
      const fixed = entries[index]?.amount;
      const percentage = entries[index]?.percentage;
      // Exactamente uno de los dos: un importe fijo o un porcentaje.
      if ((typeof fixed === 'string') === (typeof percentage === 'string')) {
        throw new InvalidSplitException();
      }
      return {
        userId,
        amount: typeof fixed === 'string' ? Money.parsePositive(fixed, amount.currency) : null,
        percentage: typeof percentage === 'string' ? Percentage.parse(percentage) : null,
      };
    }),
  );
}

/** Un número entero seguro y positivo de partes por participante. */
function parseWeightedShares({ participants, entries }: ParsedSplit, amount: Money): SplitShare[] {
  return new SharesSplitStrategy().split(
    amount,
    participants.map((userId, index) => {
      const shares = entries[index]?.shares;
      if (typeof shares !== 'number' || !Number.isSafeInteger(shares) || shares <= 0) {
        throw new InvalidSplitException();
      }
      return { userId, shares };
    }),
  );
}
