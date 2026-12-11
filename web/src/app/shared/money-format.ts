/** Formato de montos y fechas de gastos para mostrar. Nunca se hacen cuentas aquí: el backend calcula. */

const LOCALE = 'es-CO';
const DECIMALS_BY_CURRENCY: Readonly<Record<string, number>> = { COP: 0 };

/** "150000" COP → "$ 150.000"; "33.34" USD → "US$ 33,34". Formatea el texto decimal tal cual, sin float. */
export function formatMoney(amount: string, currency: string): string {
  const decimals = DECIMALS_BY_CURRENCY[currency] ?? 2;
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    // Intl.NumberFormat v3 (ES2023) acepta el decimal como texto y lo formatea exacto; los tipos
    // de TypeScript todavía solo declaran number | bigint.
  }).format(amount as unknown as number);
}

/** Con el código de la moneda, para totales: "COP$ 415.000", "USD$ 33,34", "EUR€ 33,34". */
export function formatMoneyWithCode(amount: string, currency: string): string {
  const symbol = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  })
    .formatToParts(0)
    .find((part) => part.type === 'currency')?.value;
  const decimals = DECIMALS_BY_CURRENCY[currency] ?? 2;
  const number = new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount as unknown as number);
  // El quetzal (Q) va sin símbolo: "GTQQ" se lee mal.
  return `${currency}${symbol === '$' || symbol === '€' ? symbol : ''} ${number}`;
}

/** El día del gasto (guardado a las 00:00 Z) en UTC, para que no cambie con la zona horaria: "17 nov 2026". */
export function formatExpenseDate(isoDate: string): string {
  return formatCalendarDate(isoDate, 'UTC');
}

/** La fecha del gasto y, si la tiene, su hora "de pared": "25 oct 2026, 16:30". */
export function formatExpenseDateTime(isoDate: string, time: string | null | undefined): string {
  const date = formatExpenseDate(isoDate);
  return time ? `${date}, ${time}` : date;
}

/** El mes de un día de gasto, en UTC: "Octubre 2026". */
export function formatMonthYear(isoDate: string): string {
  const parts = new Intl.DateTimeFormat(LOCALE, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(new Date(isoDate));
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${year}`;
}

export function formatPaymentDate(isoDate: string): string {
  return formatCalendarDate(isoDate);
}

function formatCalendarDate(isoDate: string, timeZone?: string): string {
  // Por partes: cada motor arma distinto el texto completo ("17 de nov de 2026", "17 nov. 2026").
  const parts = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).formatToParts(new Date(isoDate));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((candidate) => candidate.type === type)?.value.replace('.', '') ?? '';
  return `${part('day')} ${part('month')} ${part('year')}`;
}
