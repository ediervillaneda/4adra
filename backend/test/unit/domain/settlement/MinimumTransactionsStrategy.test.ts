import { describe, expect, it } from 'vitest';
import { Money } from '../../../../src/domain/money/Money';
import { MinimumTransactionsStrategy } from '../../../../src/domain/settlement/MinimumTransactionsStrategy';
import { UserId } from '../../../../src/domain/user/UserId';

function suggest(entries: [string, string][], currency = 'COP'): string[][] {
  const zero = Money.zero(currency);
  const balances = entries.map(([id, amount]) => ({
    userId: UserId.fromString(id),
    balance: amount.startsWith('-')
      ? zero.minus(Money.parse(amount.slice(1), currency))
      : Money.parse(amount, currency),
  }));
  const strategy = new MinimumTransactionsStrategy();
  const result = strategy.suggest(currency, Object.freeze(balances));
  expect(balances.map(({ balance }) => balance.toString())).toEqual(
    entries.map(([, amount]) => amount),
  );
  return result.map(({ fromUser, toUser, amount }) => [
    fromUser.toString(),
    toUser.toString(),
    amount.toString(),
  ]);
}

describe('MinimumTransactionsStrategy', () => {
  it('shouldTakeTheLargestDebtFirstInTheAnaJuanPedroExample', () => {
    expect(
      suggest([
        ['ana', '300'],
        ['juan', '-100'],
        ['pedro', '-200'],
      ]),
    ).toEqual([
      ['pedro', 'ana', '200'],
      ['juan', 'ana', '100'],
    ]);
  });

  it('shouldBreakTiesByUserIdOnBothSidesWithExactDecimals', () => {
    expect(
      suggest(
        [
          ['zoe', '-20.01'],
          ['bea', '20.01'],
          ['mar', '-20.01'],
          ['ana', '20.01'],
        ],
        'USD',
      ),
    ).toEqual([
      ['mar', 'ana', '20.01'],
      ['zoe', 'bea', '20.01'],
    ]);
  });

  it('shouldReprioritizeRemaindersOnBothSidesAndSkipZero', () => {
    expect(
      suggest([
        ['ana', '10'],
        ['bea', '9'],
        ['cal', '2'],
        ['dan', '-13'],
        ['eva', '-8'],
        ['fer', '0'],
      ]),
    ).toEqual([
      ['dan', 'ana', '10'],
      ['eva', 'bea', '8'],
      ['dan', 'cal', '2'],
      ['dan', 'bea', '1'],
    ]);
  });

  it('shouldKeepTakingTheLargestCreditWithSeveralCreditors', () => {
    expect(
      suggest([
        ['ana', '40'],
        ['bea', '10'],
        ['cal', '30'],
        ['dan', '20'],
        ['eva', '-100'],
      ]),
    ).toEqual([
      ['eva', 'ana', '40'],
      ['eva', 'cal', '30'],
      ['eva', 'dan', '20'],
      ['eva', 'bea', '10'],
    ]);
  });

  it('shouldPlaceTheLastPositionAheadOfSmallerCreditsWhenRemovingTheFirst', () => {
    expect(
      suggest([
        ['ana', '70'],
        ['bea', '60'],
        ['cal', '50'],
        ['dan', '10'],
        ['eva', '20'],
        ['fer', '30'],
        ['gus', '-240'],
      ]),
    ).toEqual([
      ['gus', 'ana', '70'],
      ['gus', 'bea', '60'],
      ['gus', 'cal', '50'],
      ['gus', 'fer', '30'],
      ['gus', 'eva', '20'],
      ['gus', 'dan', '10'],
    ]);
  });

  it('shouldReturnNoTransfersForAnEmptyOrSettledGroup', () => {
    expect(suggest([])).toEqual([]);
    expect(suggest([['ana', '0']])).toEqual([]);
  });
});
