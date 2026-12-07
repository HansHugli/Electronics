// Polarity rules for the 7-segment display: common cathode (default) or
// common anode, and which pin is each segment junction's anode and cathode.
import { describe, it, expect } from 'vitest';
import {
  sevenSegCommon,
  isCommonAnode,
  segmentJunctionPins,
  isSevenSegSegment,
  SEVEN_SEG_SEGMENTS,
  SEVEN_SEG_COM_PINS,
  SEVEN_SEG_COMMON_PROP,
  sevenSegKindMark,
  sevenSegKindName,
  sevenSegComLabel,
  sevenSegPinLabel,
  sevenSegPinType,
  isSevenSegComPin,
} from '../../src/engine/sevenSegPolarity';
import { COMPONENT_DEFINITIONS } from '../../src/data/components';

describe('sevenSegCommon: default is common cathode', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['no properties', {}],
    ['empty properties', { properties: {} }],
    ['the demo shape { color: red }', { properties: { color: 'red' } }],
  ])('%s gives cathode', (_name, comp) => {
    expect(sevenSegCommon(comp as any)).toBe('cathode');
    expect(isCommonAnode(comp as any)).toBe(false);
  });
});

describe('sevenSegCommon: explicit values', () => {
  it('cathode', () => {
    expect(sevenSegCommon({ properties: { common: 'cathode' } })).toBe('cathode');
    expect(isCommonAnode({ properties: { common: 'cathode' } })).toBe(false);
  });
  it('anode', () => {
    expect(sevenSegCommon({ properties: { common: 'anode' } })).toBe('anode');
    expect(isCommonAnode({ properties: { common: 'anode' } })).toBe(true);
  });
  it.each(['Anode', 'ANODE', ' anode ', ' Anode '])('accepts %j as anode', (v) => {
    expect(sevenSegCommon({ properties: { common: v } })).toBe('anode');
  });
  it.each(['Cathode', ' CATHODE '])('accepts %j as cathode', (v) => {
    expect(sevenSegCommon({ properties: { common: v } })).toBe('cathode');
  });
  it('uses the "common" property name', () => {
    expect(SEVEN_SEG_COMMON_PROP).toBe('common');
  });
});

describe('sevenSegCommon: unknown values fall back to cathode', () => {
  it.each(['bogus', '', 'an ode', 'anodes', 1, 0])('%j gives cathode', (v) => {
    expect(sevenSegCommon({ properties: { common: v as any } })).toBe('cathode');
    expect(isCommonAnode({ properties: { common: v as any } })).toBe(false);
  });
});

describe('segmentJunctionPins', () => {
  const cc = { properties: { color: 'red' } };
  const ccExplicit = { properties: { common: 'cathode' } };
  const ca = { properties: { common: 'anode' } };

  it('lists the eight segments and the two COM pins', () => {
    expect([...SEVEN_SEG_SEGMENTS]).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']);
    expect([...SEVEN_SEG_COM_PINS]).toEqual(['gnd', 'vcc']);
  });

  it.each(SEVEN_SEG_SEGMENTS.map((s) => [s]))('common cathode: segment %s is the anode, COM the cathode', (s) => {
    expect(segmentJunctionPins(cc, s)).toEqual({ anode: s, cathode: 'gnd' });
    expect(segmentJunctionPins(ccExplicit, s)).toEqual({ anode: s, cathode: 'gnd' });
    expect(segmentJunctionPins(null, s)).toEqual({ anode: s, cathode: 'gnd' });
  });

  it.each(SEVEN_SEG_SEGMENTS.map((s) => [s]))('common anode: COM is the anode, segment %s the cathode', (s) => {
    expect(segmentJunctionPins(ca, s)).toEqual({ anode: 'gnd', cathode: s });
  });

  it.each(['vcc', 'gnd', 'x', '', 'A'])('%j is not a segment', (id) => {
    expect(isSevenSegSegment(id)).toBe(false);
    expect(segmentJunctionPins(cc, id)).toBeNull();
    expect(segmentJunctionPins(ca, id)).toBeNull();
  });
});

describe('display7seg definition', () => {
  const def = COMPONENT_DEFINITIONS.display7seg;

  it('has a common property defaulting to cathode', () => {
    expect(def.properties?.common?.default).toBe('cathode');
    expect(sevenSegCommon({ properties: { common: def.properties!.common.default } })).toBe('cathode');
  });

  it('keeps the color default', () => {
    expect(def.properties?.color?.default).toBe('red');
  });

  it('keeps its pin ids', () => {
    expect(def.pins.map((p) => p.id)).toEqual(['e', 'd', 'gnd', 'c', 'dp', 'b', 'a', 'vcc', 'f', 'g']);
  });

  it('has a pin for every segment and both COM pins', () => {
    const ids = def.pins.map((p) => p.id);
    for (const s of SEVEN_SEG_SEGMENTS) expect(ids).toContain(s);
    for (const c of SEVEN_SEG_COM_PINS) expect(ids).toContain(c);
  });
});

describe('readout and drawing helpers', () => {
  const kinds: [string, any, 'CC' | 'CA'][] = [
    ['missing', { properties: { color: 'red' } }, 'CC'],
    ['null component', null, 'CC'],
    ['cathode', { properties: { common: 'cathode' } }, 'CC'],
    ['anode', { properties: { common: 'anode' } }, 'CA'],
    ['ANODE', { properties: { common: 'ANODE' } }, 'CA'],
  ];

  it.each(kinds)('%s: kind mark', (_n, comp, mark) => {
    expect(sevenSegKindMark(comp)).toBe(mark);
    expect(sevenSegKindName(comp)).toBe(mark === 'CA' ? 'common anode' : 'common cathode');
  });

  it.each(kinds)('%s: COM label says which rail', (_n, comp, mark) => {
    const want = mark === 'CA' ? 'COM+' : 'COM−';
    expect(sevenSegComLabel(comp)).toBe(want);
    expect(sevenSegPinLabel(comp, 'gnd', 'COM')).toBe(want);
    expect(sevenSegPinLabel(comp, 'vcc', 'COM')).toBe(want);
  });

  it.each(kinds)('%s: segment pins keep their labels and types', (_n, comp) => {
    for (const s of SEVEN_SEG_SEGMENTS) {
      expect(sevenSegPinLabel(comp, s, s.toUpperCase())).toBe(s.toUpperCase());
      expect(sevenSegPinType(comp, s, 'input')).toBe('input');
    }
  });

  it.each(kinds)('%s: COM pin type is ground for CC, power for CA', (_n, comp, mark) => {
    const want = mark === 'CA' ? 'power' : 'ground';
    expect(sevenSegPinType(comp, 'gnd', 'ground')).toBe(want);
    expect(sevenSegPinType(comp, 'vcc', 'ground')).toBe(want);
  });

  it('knows the COM pins', () => {
    expect(isSevenSegComPin('gnd')).toBe(true);
    expect(isSevenSegComPin('vcc')).toBe(true);
    expect(isSevenSegComPin('a')).toBe(false);
  });
});
