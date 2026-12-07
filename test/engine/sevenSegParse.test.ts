// Strict parse of the requested display kind, used by the AI tool validation.
import { describe, it, expect } from 'vitest';
import { parseSevenSegCommon, SEVEN_SEG_COMMON_VALUES } from '../../src/engine/sevenSegPolarity';
import { COMPONENT_DEFINITIONS } from '../../src/data/components';

describe('parseSevenSegCommon', () => {
  it.each([
    ['cathode', 'cathode'],
    ['anode', 'anode'],
    [' Anode ', 'anode'],
    ['CATHODE', 'cathode'],
  ])('%j -> %s', (input, expected) => {
    expect(parseSevenSegCommon(input)).toBe(expected);
  });

  it.each([['banana'], [''], ['  '], [5], [null], [undefined], [true], [{}], ['common anode']])('%j -> null', (input) => {
    expect(parseSevenSegCommon(input)).toBeNull();
  });

  it('the allowed values match the component definition default', () => {
    expect(SEVEN_SEG_COMMON_VALUES).toEqual(['cathode', 'anode']);
    expect(COMPONENT_DEFINITIONS.display7seg.properties?.common?.default).toBe('cathode');
  });
});
