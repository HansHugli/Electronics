/**
 * Common-anode and common-cathode 7-segment displays on the real simulator.
 *
 * Reference: 5161AS (common cathode) and 5161BS (common anode) datasheets.
 * Same 10-pin pinout, pins 3 and 8 are COM; red segments VF ~1.8-2.0 V typical
 * (2.2 V max) at 20 mA, 30 mA max continuous. A segment is one LED junction:
 * common cathode lights when its pin is higher than COM, common anode when its
 * pin is pulled lower than COM.
 */
import { describe, it, expect } from 'vitest';
import { Circuit } from '../helpers/circuit';
import { ledVoltageAt, LED_MODEL, CircuitSimulator } from '../../src/engine/CircuitSimulator';
import { LED_FORWARD_VOLTAGE } from '../../src/data/components';
import { createCounterDemoCircuit } from '../../src/engine/simulation';
import type { ComponentWarning } from '../../src/types';

const VCC = 5;
const R = 220;
const VF = LED_FORWARD_VOLTAGE.red;
const SEGS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];

type Kind = 'anode' | 'cathode';

/**
 * Wire a display so segment b lights for its kind: COM to the rail that is the
 * shared end (pos for anode, neg for cathode), b through R to the other rail,
 * and a straight to COM's rail (so it must stay dark).
 */
function build(kind: Kind, opts: { comPin?: 'gnd' | 'vcc'; wiredAs?: Kind; props?: Record<string, string> } = {}): Circuit {
  const c = new Circuit();
  c.add('power', 'v1', { voltage: VCC });
  c.add('display7seg', 'd', { color: 'red', common: kind, ...(opts.props ?? {}) });
  c.add('resistor', 'r1', { resistance: R });
  const wiredAs = opts.wiredAs ?? kind;
  const comRail = wiredAs === 'anode' ? 'v1:pos' : 'v1:neg';
  const otherRail = wiredAs === 'anode' ? 'v1:neg' : 'v1:pos';
  c.wire(`d:${opts.comPin ?? 'gnd'}`, comRail);
  c.wire('d:b', 'r1:a');
  c.wire('r1:b', otherRail);
  c.wire('d:a', comRail);
  return c;
}

function segCurrent(c: Circuit, seg: string): number {
  return c.s('d', `bright_${seg}`) * LED_MODEL.iRef;
}

describe.each<Kind>(['anode', 'cathode'])('7-segment display, common %s', (kind) => {
  it('a segment driven through a resistor lights, one held at COM\'s rail does not', () => {
    const c = build(kind);
    c.run(5);
    expect(c.s('d', 'seg_b')).toBe(1);
    expect(c.s('d', 'seg_a')).toBe(0);
    for (const s of SEGS.filter((x) => x !== 'b')) expect(c.s('d', `seg_${s}`)).toBe(0);
  });

  it('the lit segment draws (VCC - Vf)/R within 5 % and matches the LED model', () => {
    const c = build(kind);
    c.run(5);
    const i = segCurrent(c, 'b');
    const expected = (VCC - VF) / R;
    expect(Math.abs(i - expected) / expected).toBeLessThan(0.05);
    // The resistor carries the same current.
    expect(Math.abs(Math.abs(c.s('r1', 'current')) - i)).toBeLessThan(1e-6);
    // Self-consistent with the LED curve: I·R + V_led(I) = VCC.
    expect(Math.abs(i * R + ledVoltageAt(i, VF) - VCC)).toBeLessThan(1e-3);
    // Well inside the datasheet's 30 mA maximum, so no overcurrent warning.
    expect(i).toBeLessThan(LED_MODEL.maxSafeCurrent);
  });

  it('works the same with COM wired through pin 8 instead of pin 3', () => {
    const c3 = build(kind);
    const c8 = build(kind, { comPin: 'vcc' });
    c3.run(5); c8.run(5);
    expect(c8.s('d', 'seg_b')).toBe(1);
    expect(c8.s('d', 'seg_a')).toBe(0);
    expect(Math.abs(segCurrent(c8, 'b') - segCurrent(c3, 'b'))).toBeLessThan(1e-9);
  });
});

describe('7-segment display: both kinds behave as the same LED', () => {
  it('a lit segment draws the same current for common anode and common cathode', () => {
    const ca = build('anode');
    const cc = build('cathode');
    ca.run(5); cc.run(5);
    expect(Math.abs(segCurrent(ca, 'b') - segCurrent(cc, 'b'))).toBeLessThan(1e-6);
    expect(Math.abs(ca.s('r1', 'current')) - Math.abs(cc.s('r1', 'current'))).toBeCloseTo(0, 6);
  });

  it('a common-anode display wired like a common-cathode one lights nothing', () => {
    const c = build('anode', { wiredAs: 'cathode' });
    c.run(5);
    for (const s of SEGS) expect(c.s('d', `seg_${s}`)).toBe(0);
    expect(Math.abs(c.s('r1', 'current'))).toBeLessThan(1e-6);
  });

  it('a common-cathode display wired like a common-anode one lights nothing', () => {
    const c = build('cathode', { wiredAs: 'anode' });
    c.run(5);
    for (const s of SEGS) expect(c.s('d', `seg_${s}`)).toBe(0);
    expect(Math.abs(c.s('r1', 'current'))).toBeLessThan(1e-6);
  });

  it('a saved display with no common property behaves exactly like common cathode', () => {
    const old = build('cathode');
    delete old.get('d').properties.common;
    expect('common' in old.get('d').properties).toBe(false);
    const cc = build('cathode');
    old.run(5); cc.run(5);
    // The property is still absent when the engine has read it.
    expect('common' in old.get('d').properties).toBe(false);
    const a = old.last.get('d')!;
    const b = cc.last.get('d')!;
    for (const s of SEGS) {
      expect(a[`seg_${s}`]).toBe(b[`seg_${s}`]);
      expect(a[`bright_${s}`]).toBe(b[`bright_${s}`]);
    }
    expect(a.brightness).toBe(b.brightness);
  });

  it('switching the kind mid-run follows the new wiring rule at once (and reports it)', () => {
    const c = build('cathode');
    c.run(3);
    expect(c.s('d', 'seg_b')).toBe(1);
    c.get('d').properties.common = 'anode';
    c.run(3);
    // Still wired as common cathode, so as common anode nothing lights.
    for (const s of SEGS) expect(c.s('d', `seg_${s}`)).toBe(0);
    expect(warningOf(c)?.code).toBe('led_reversed');
  });
});

function warningOf(c: Circuit): ComponentWarning | undefined {
  return (c.last.get('d') as { warning?: ComponentWarning } | undefined)?.warning;
}

/** Segment b through R to the rail that lights it; COM left unwired. */
function buildNoCom(kind: Kind): Circuit {
  const c = new Circuit();
  c.add('power', 'v1', { voltage: VCC });
  c.add('display7seg', 'd', { color: 'red', common: kind });
  c.add('resistor', 'r1', { resistance: R });
  c.wire('d:b', 'r1:a');
  c.wire('r1:b', kind === 'anode' ? 'v1:neg' : 'v1:pos');
  return c;
}

/** Segment b straight to the lighting rail, COM to the other: far too much current. */
function buildNoResistor(kind: Kind): Circuit {
  const c = new Circuit();
  c.add('power', 'v1', { voltage: VCC });
  c.add('display7seg', 'd', { color: 'red', common: kind });
  c.wire('d:gnd', kind === 'anode' ? 'v1:pos' : 'v1:neg');
  c.wire('d:b', kind === 'anode' ? 'v1:neg' : 'v1:pos');
  return c;
}

describe('7-segment display warnings on the real simulator', () => {
  it.each<Kind>(['anode', 'cathode'])('common %s wired correctly shows no warning', (kind) => {
    const c = build(kind);
    c.run(5);
    expect(warningOf(c)).toBeUndefined();
  });

  it('a common-anode display wired like a common-cathode one is reported, naming common anode', () => {
    const c = build('anode', { wiredAs: 'cathode' });
    c.run(5);
    const w = warningOf(c);
    expect(w?.code).toBe('led_reversed');
    expect(w?.message).toContain('common-anode');
    expect(w?.message).toContain('Move COM to +');
  });

  it('a common-cathode display wired like a common-anode one is reported, naming common cathode', () => {
    const c = build('cathode', { wiredAs: 'anode' });
    c.run(5);
    const w = warningOf(c);
    expect(w?.code).toBe('led_reversed');
    expect(w?.message).toContain('common-cathode');
    expect(w?.message).toContain('Move COM to −');
  });

  it.each<[Kind, string]>([['anode', '+'], ['cathode', '−']])('common %s with COM unwired says COM goes to %s', (kind, sign) => {
    const c = buildNoCom(kind);
    c.run(5);
    const w = warningOf(c);
    expect(w?.code).toBe('no_ground');
    expect(w?.message).toContain(`goes to ${sign}`);
    expect(w?.message).toContain(kind === 'anode' ? 'common-anode' : 'common-cathode');
  });

  it.each<Kind>(['anode', 'cathode'])('common %s with a segment straight across 5 V reports overcurrent', (kind) => {
    const c = buildNoResistor(kind);
    c.run(5);
    const w = warningOf(c);
    expect(w?.code).toBe('led_overcurrent');
    expect(w?.message).toMatch(/^Segment b is drawing \d+ mA/);
    if (kind === 'anode') expect(w?.message).not.toContain('CD4026');
    else expect(w?.message).toContain('CD4026');
  });

  it('the counter demo (common cathode, COM to −) shows no display warning', () => {
    const d = createCounterDemoCircuit();
    const sim = new CircuitSimulator();
    let comps = d.components;
    let t = 0;
    for (let k = 0; k < 30; k++) {
      t += 100;
      const states = sim.tick(comps, d.wires, t, 0.1);
      comps = comps.map((c) => { const s = states.get(c.id); return s ? { ...c, state: s } : c; });
      expect(states.get('display1')?.warning).toBeUndefined();
    }
  });
});
