import { describe, it, expect } from 'vitest';
import { Email } from '../../../../src/domain/user/Email';

describe('Email', () => {
  it('shouldCreateFromValidAddress', () => {
    const email = Email.fromString('ana@example.com');
    expect(email.toString()).toBe('ana@example.com');
  });

  it('shouldNormalizeToLowerCaseAndTrim', () => {
    const email = Email.fromString('  Ana@Example.COM  ');
    expect(email.toString()).toBe('ana@example.com');
  });

  it('shouldRejectAddressWithoutAtSign', () => {
    expect(() => Email.fromString('ana.example.com')).toThrow('Email inválido: ana.example.com');
  });

  it('shouldRejectAddressWithoutDomain', () => {
    expect(() => Email.fromString('ana@')).toThrow('Email inválido: ana@');
  });

  it('shouldAcceptAndRejectTheSameAddressesAsTheOriginalPattern', () => {
    const original = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const samples = [
      'a@b.c',
      'a@b.',
      'a@.b',
      'a@..',
      'a@...',
      'a@b..c',
      'a@b',
      'a@',
      '@b.c',
      'a@@b.c',
      'a@b@c.d',
      'a b@c.d',
      'a@b .c',
      'a@b.c.d',
      'a@.b.',
      'a.b@c.d',
      'a@b.cc',
      'ab@cd.ef',
      'a@.c.',
      'a@a.a',
      'a@a..',
      'a@..a',
      'a@x.y\t',
      '',
    ];
    for (const sample of samples) {
      const accepted = ((): boolean => {
        try {
          Email.fromString(sample);
          return true;
        } catch {
          return false;
        }
      })();

      expect(accepted, sample).toBe(original.test(sample.trim().toLowerCase()));
    }
  });
});
