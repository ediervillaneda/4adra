import { InvalidSplitException } from './errors';

/** Hasta tres cifras enteras y dos decimales: "60", "33.34". */
const PERCENTAGE_PATTERN = /^(\d{1,3})(?:\.(\d{1,2}))?$/;

/** Porcentaje de un reparto, mayor que cero, guardado en centésimas (nunca float). */
export class Percentage {
  /** 100 % en centésimas. */
  static readonly WHOLE = 10_000n;

  private constructor(readonly hundredths: bigint) {}

  static parse(text: string): Percentage {
    const match = PERCENTAGE_PATTERN.exec(text);
    const hundredths = match ? BigInt(match[1] + (match[2] ?? '').padEnd(2, '0')) : 0n;
    if (hundredths <= 0n || hundredths > Percentage.WHOLE) {
      throw new InvalidSplitException();
    }
    return new Percentage(hundredths);
  }

  /** Decimal sin ceros de más: "60", "33.5". */
  toString(): string {
    const whole = (this.hundredths / 100n).toString();
    const hundredthsDigits = (this.hundredths % 100n).toString().padStart(2, '0');
    const fraction = hundredthsDigits === '00' ? '' : hundredthsDigits.replace(/0$/, '');
    return fraction === '' ? whole : `${whole}.${fraction}`;
  }
}
