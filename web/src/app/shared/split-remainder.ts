/**
 * Ayuda visual mientras se escriben los montos exactos (docs/UISpecification.md): cuánto falta o
 * sobra para llegar al total. Cuenta en unidades mínimas con `bigint`, nunca con float. No valida
 * el gasto: eso lo hace el backend.
 */
export interface SplitRemainder {
  /** `incomplete`: la suma cuadra, pero alguien no tiene un monto mayor que cero. */
  kind: 'missing' | 'over' | 'complete' | 'incomplete';
  /** Decimal sin signo, para `formatMoney`. */
  amount: string;
}

/** `null` mientras el total no sea un monto escrito correctamente. */
export function splitRemainder(
  total: string,
  parts: readonly string[],
  currency: string,
): SplitRemainder | null {
  const decimals = currency === 'COP' ? 0 : 2;
  const units = (text: string): bigint | null => {
    const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim());
    const fraction = match?.[2] ?? '';
    return match && fraction.length <= decimals
      ? BigInt(match[1] + fraction.padEnd(decimals, '0'))
      : null;
  };
  const goal = units(total);
  if (goal === null || goal === 0n) {
    return null;
  }
  // Un monto vacío o mal escrito todavía no cuenta.
  const difference = parts.reduce((rest, part) => rest - (units(part) ?? 0n), goal);
  const digits = (difference < 0n ? -difference : difference)
    .toString()
    .padStart(decimals + 1, '0');
  const amount =
    decimals === 0 ? digits : `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
  if (difference !== 0n) {
    return { kind: difference > 0n ? 'missing' : 'over', amount };
  }
  const everyoneHasAmount = parts.every((part) => (units(part) ?? 0n) > 0n);
  return { kind: everyoneHasAmount ? 'complete' : 'incomplete', amount };
}

/** Lo mismo para porcentajes: cuánto falta o sobra para 100, con hasta dos decimales. */
export function percentRemainder(parts: readonly string[]): SplitRemainder | null {
  // Cualquier moneda con dos decimales sirve para contar centésimas.
  const remainder = splitRemainder('100', parts, 'USD');
  // "40.00" → "40", "0.50" → "0.5".
  return remainder && { ...remainder, amount: withoutTrailingZeros(remainder.amount) };
}

/** "40.00" → "40", "0.50" → "0.5". Recibe siempre un monto con decimales (USD, dos cifras). */
function withoutTrailingZeros(amount: string): string {
  let end = amount.length;
  while (amount[end - 1] === '0') {
    end -= 1;
  }
  return amount.slice(0, end).replace(/\.$/, '');
}
