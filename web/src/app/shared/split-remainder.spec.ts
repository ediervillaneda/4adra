import { describe, it, expect } from 'vitest';
import { splitRemainder } from './split-remainder';

describe('splitRemainder', () => {
  it('shouldKeepCentsExactWithADotOrAComma', () => {
    expect(splitRemainder('0.30', ['0,10', '0.2'], 'USD')).toEqual({
      kind: 'complete',
      amount: '0.00',
    });
    expect(splitRemainder('10', ['3.33', 'abc', '3.333'], 'USD')).toEqual({
      kind: 'missing',
      amount: '6.67',
    });
  });

  it('shouldSayNothingUntilTheTotalIsAValidAmount', () => {
    for (const total of ['', '0', 'abc', '10.5']) {
      expect(splitRemainder(total, ['1'], 'COP'), total).toBeNull();
    }
  });

  it('shouldNotCallItCompleteWhileSomeoneHasNoAmountAboveZero', () => {
    for (const second of ['', '0', 'abc']) {
      expect(splitRemainder('90000', ['90000', second], 'COP'), second).toEqual({
        kind: 'incomplete',
        amount: '0',
      });
    }
  });
});
