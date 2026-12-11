import { formatExpenseDateTime, formatMonthYear, formatMoneyWithCode } from './money-format';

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

describe('formatExpenseDateTime', () => {
  it('shouldAddTheTimeAfterTheDateWhenThereIsOne', () => {
    expect(formatExpenseDateTime('2026-10-25T00:00:00.000Z', '16:30')).toBe('25 oct 2026, 16:30');
  });

  it('shouldShowOnlyTheDateWithoutTime', () => {
    expect(formatExpenseDateTime('2026-10-25T00:00:00.000Z', null)).toBe('25 oct 2026');
    expect(formatExpenseDateTime('2026-10-25T00:00:00.000Z', undefined)).toBe('25 oct 2026');
  });
});

describe('formatMonthYear', () => {
  it('shouldShowTheMonthInUtcWithACapitalLetter', () => {
    expect(formatMonthYear('2026-10-01T00:00:00.000Z')).toBe('Octubre 2026');
    expect(formatMonthYear('2026-11-30T00:00:00.000Z')).toBe('Noviembre 2026');
  });
});
