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
import { ledVoltageAt, LED_MODEL } from '../../src/engine/CircuitSimulator';
import { LED_FORWARD_VOLTAGE } from '../../src/data/components';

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

  it('switching the kind mid-run follows the new wiring rule at once', () => {
    const c = build('cathode');
    c.run(3);
    expect(c.s('d', 'seg_b')).toBe(1);
    c.get('d').properties.common = 'anode';
    c.run(3);
    // Still wired as common cathode, so as common anode nothing lights.
    for (const s of SEGS) expect(c.s('d', `seg_${s}`)).toBe(0);
  });
});
