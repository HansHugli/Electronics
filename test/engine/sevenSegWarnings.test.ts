/**
 * The 7-segment display's "Why isn't it working?" decision, as a plain function.
 * Readings are given in the junction's forward direction (anode minus
 * cathode), which is how the engine measures both kinds.
 */
import { describe, it, expect } from 'vitest';
import {
  sevenSegWarning, sevenSegReversedMessage, sevenSegNoComMessage, sevenSegOvercurrentMessage,
  type SevenSegReading, type SevenSegSegmentReading,
} from '../../src/engine/sevenSegWarnings';
import { SEVEN_SEG_SEGMENTS, type SevenSegCommon } from '../../src/engine/sevenSegPolarity';

const MAX = 0.03;

function reading(kind: SevenSegCommon, over: Partial<Record<string, Partial<SevenSegSegmentReading>>> = {}, comConnected = true): SevenSegReading {
  return {
    kind, comConnected, maxSafeCurrent: MAX,
    segments: SEVEN_SEG_SEGMENTS.map((segment) => ({
      segment, forwardV: 0, current: 0, pinConnected: false, ...(over[segment] ?? {}),
    })),
  };
}

/** Every message a display of this kind can show. */
function allMessages(kind: SevenSegCommon): string[] {
  return [sevenSegReversedMessage(kind), sevenSegNoComMessage(kind), sevenSegOvercurrentMessage(kind, 'b', 40)];
}

describe.each<SevenSegCommon>(['anode', 'cathode'])('sevenSegWarning, common %s', (kind) => {
  const name = kind === 'anode' ? 'common-anode' : 'common-cathode';
  const comSign = kind === 'anode' ? '+' : '−';

  it('correct wiring with one segment lit through a resistor gives no warning', () => {
    const r = reading(kind, { b: { forwardV: 2.0, current: 0.0136, pinConnected: true }, a: { pinConnected: true } });
    expect(sevenSegWarning(r)).toBeNull();
  });

  it('nothing wired at all gives no warning', () => {
    expect(sevenSegWarning(reading(kind, {}, false))).toBeNull();
  });

  it('wired backwards (segment reverse-biased, both ends connected) is reported, naming the kind', () => {
    const w = sevenSegWarning(reading(kind, { b: { forwardV: -3, pinConnected: true } }));
    expect(w?.code).toBe('led_reversed');
    expect(w?.message).toContain(name);
    expect(w?.message).toContain(`COM (pins 3 and 8) goes to ${comSign}`);
  });

  it('a small reverse bias (0.5 V) is not called backwards', () => {
    expect(sevenSegWarning(reading(kind, { b: { forwardV: -0.5, pinConnected: true } }))).toBeNull();
  });

  it('a reverse reading on an unconnected segment pin is not called backwards', () => {
    expect(sevenSegWarning(reading(kind, { b: { forwardV: -3, pinConnected: false } }))).toBeNull();
  });

  it('COM not connected while a segment is wired gives no_ground with the right side of the supply', () => {
    const w = sevenSegWarning(reading(kind, { b: { pinConnected: true } }, false));
    expect(w?.code).toBe('no_ground');
    expect(w?.message).toContain(name);
    expect(w?.message).toContain(`it goes to ${comSign}`);
  });

  it('a segment above the safe current gives led_overcurrent naming the worst segment', () => {
    const w = sevenSegWarning(reading(kind, {
      b: { forwardV: 2.3, current: 0.04, pinConnected: true },
      c: { forwardV: 2.2, current: 0.035, pinConnected: true },
    }));
    expect(w?.code).toBe('led_overcurrent');
    expect(w?.message).toMatch(/^Segment b is drawing 40 mA/);
  });

  it('overcurrent wins over reversed wiring', () => {
    const w = sevenSegWarning(reading(kind, {
      b: { forwardV: 2.3, current: 0.04, pinConnected: true },
      c: { forwardV: -3, pinConnected: true },
    }));
    expect(w?.code).toBe('led_overcurrent');
  });

  it('reversed wiring wins over a missing COM check (COM is connected when reversed)', () => {
    const w = sevenSegWarning(reading(kind, { b: { forwardV: -3, pinConnected: true }, c: { pinConnected: true } }));
    expect(w?.code).toBe('led_reversed');
  });
});

describe('sevenSegWarning wording', () => {
  it('no common-anode message tells the learner to take COM to − or ground', () => {
    for (const m of allMessages('anode')) {
      expect(m).not.toMatch(/(COM|it) goes to (−|-|ground|GND)/i);
      expect(m).not.toMatch(/Move COM to (−|-|ground|GND)/i);
      expect(m).not.toMatch(/COM (pin 3 or 8|\(pins 3 and 8\))? ?(to|into) (−|-|ground|GND)/i);
    }
  });

  it('every common-anode message names common anode', () => {
    for (const m of allMessages('anode')) expect(m).toContain('common-anode');
  });

  it('no common-anode message suggests a CD4026 (its outputs are active high)', () => {
    for (const m of allMessages('anode')) expect(m).not.toContain('CD4026');
  });

  it('the common-cathode overcurrent text is unchanged from before the property existed', () => {
    expect(sevenSegOvercurrentMessage('cathode', 'b', 40)).toBe(
      'Segment b is drawing 40 mA — drive the display through a resistor (about 220 Ω per segment) or from a driver chip such as the CD4026.');
  });

  it('no common-cathode message tells the learner to take COM to +', () => {
    for (const m of allMessages('cathode')) {
      expect(m).not.toMatch(/(COM|it) goes to \+/);
      expect(m).not.toMatch(/Move COM to \+/);
    }
  });
});
