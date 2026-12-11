import { formatMoneyWithCode } from './money-format';

describe('formatMoneyWithCode', () => {
  it.each([
    ['415000', 'COP', 'COP$ 415.000'],
    ['33.34', 'USD', 'USD$ 33,34'],
    ['1500.5', 'MXN', 'MXN$ 1.500,50'],
    ['33.34', 'EUR', 'EUR€ 33,34'],
    ['33.34', 'GTQ', 'GTQ 33,34'],
  ])('shows %s %s with its currency code', (amount, currency, expected) => {
    expect(formatMoneyWithCode(amount, currency).replace(/\s+/g, ' ')).toBe(expected);
  });
});
