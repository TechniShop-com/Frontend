import { describe, expect, it } from 'vitest';
import { DEFAULT_COLOR, ONE_SIZE, normalizeVariant } from './variant';

describe('normalizeVariant', () => {
  const hoodie = { colors: ['Fioletowy', 'Czarny'], sizes: ['S', 'M', 'L'] };

  it('keeps a valid choice', () => {
    expect(normalizeVariant(hoodie, { color: 'Czarny', size: 'L' })).toEqual({ color: 'Czarny', size: 'L' });
  });

  it('replaces values the product does not sell with the first allowed option', () => {
    expect(normalizeVariant(hoodie, { color: 'Biała', size: 'XXL' })).toEqual({ color: 'Fioletowy', size: 'S' });
    expect(normalizeVariant(hoodie)).toEqual({ color: 'Fioletowy', size: 'S' });
  });

  it('uses neutral labels for products without colour or size lists (never a made-up "M")', () => {
    expect(normalizeVariant({ colors: [], sizes: [] }, { color: 'Biała', size: 'M' })).toEqual({
      color: DEFAULT_COLOR,
      size: ONE_SIZE,
    });
  });
});
