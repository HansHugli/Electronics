// KiCad netlist and BOM export: the 7-segment display's symbol, pin numbers
// and COM net for both kinds, plus a regression check for other parts.
import { describe, it, expect } from 'vitest';
import type { PlacedComponent, Wire } from '../../src/types';
import {
  generateKiCadNetlist,
  generateBOM,
  kicadSymbolFor,
  exportPinName,
  pinNetRole,
  SEVEN_SEG_SYMBOLS,
} from '../../src/engine/pcbExport';

function comp(id: string, type: string, properties: Record<string, number | string> = {}): PlacedComponent {
  return { id, type, position: { x: 0, y: 0 }, rotation: 0, properties, state: {} };
}

let wireN = 0;
function wire(a: string, b: string): Wire {
  const [ac, ap] = a.split('.');
  const [bc, bp] = b.split('.');
  return { id: `w${++wireN}`, from: { componentId: ac, pinId: ap }, to: { componentId: bc, pinId: bp }, waypoints: [], color: '#fff' };
}

/** The nets section of a netlist, as lines without the leading indent. */
function netsSection(netlist: string): string[] {
  const lines = netlist.split('\n');
  const start = lines.indexOf('  (nets');
  return lines.slice(start, lines.length - 1).map((l) => l.trim());
}

/** Net name -> node strings, parsed from the netlist. */
function parseNets(netlist: string): Map<string, string[]> {
  const nets = new Map<string, string[]>();
  let cur: string[] | null = null;
  for (const line of netsSection(netlist)) {
    const m = line.match(/^\(net \(code \d+\) \(name "([^"]+)"\)/);
    if (m) { cur = []; nets.set(m[1], cur); continue; }
    const n = line.match(/^\(node \(ref (\S+)\) \(pin (\S+)\)\)$/);
    if (n && cur) cur.push(`${n[1]}:${n[2]}`);
  }
  return nets;
}

function displayCircuit(properties: Record<string, number | string>) {
  const components = [comp('ds1', 'display7seg', { color: 'red', ...properties }), comp('r1', 'resistor'), comp('r2', 'resistor')];
  // Only pin 3 (COM) is wired; pin 8 is joined to it inside the part.
  const wires = [wire('ds1.gnd', 'r1.a'), wire('ds1.a', 'r2.a')];
  return { components, wires };
}

describe('7-segment display export: common cathode', () => {
  for (const [name, props] of [['missing property', {}], ['explicit cathode', { common: 'cathode' }]] as const) {
    it(`${name}: symbol, COM in GND as pins 3 and 8, segment a as pin 7`, () => {
      const { components, wires } = displayCircuit(props);
      const net = generateKiCadNetlist(components, wires);
      expect(net).toContain('(libsource (lib "Display_Character") (part "KCSC02-105"))');
      expect(net).not.toContain('7SEG-CA');
      const nets = parseNets(net);
      expect(nets.get('GND')).toEqual(['DS1:3', 'DS1:8', 'R1:a']);
      expect(nets.has('VCC')).toBe(false);
      expect(nets.get('Net1')).toEqual(['DS1:7', 'R2:a']);
      // Display pins are never written by their internal ids.
      expect(net).not.toMatch(/\(ref DS1\) \(pin (gnd|vcc|a)\)/);
    });
  }

  it('BOM names the kind', () => {
    const { components } = displayCircuit({});
    expect(generateBOM(components).split('\n')[1])
      .toBe('DS1,7-Segment Display,7-Segment Display (common cathode),Display_7Segment:7SegmentLED_LTS6760_LTS6780');
  });
});

describe('7-segment display export: common anode', () => {
  for (const value of ['anode', 'ANODE']) {
    it(`${value}: symbol, COM in VCC as pins 3 and 8`, () => {
      const { components, wires } = displayCircuit({ common: value });
      const net = generateKiCadNetlist(components, wires);
      expect(net).toContain('(libsource (lib "Display_Character") (part "KCSA02-105"))');
      const nets = parseNets(net);
      expect(nets.get('VCC')).toEqual(['DS1:3', 'DS1:8', 'R1:a']);
      // Net 0 GND is still printed, with no nodes.
      expect(nets.get('GND')).toEqual([]);
      expect(nets.get('Net1')).toEqual(['DS1:7', 'R2:a']);
    });
  }

  it('BOM names the kind', () => {
    const { components } = displayCircuit({ common: 'anode' });
    expect(generateBOM(components)).toContain('DS1,7-Segment Display,7-Segment Display (common anode),');
  });
});

describe('export helpers', () => {
  const cc = comp('ds1', 'display7seg');
  const ca = comp('ds2', 'display7seg', { common: 'anode' });

  it('picks the symbol per kind and keeps the table for other parts', () => {
    expect(kicadSymbolFor(cc)).toBe(SEVEN_SEG_SYMBOLS.cathode);
    expect(kicadSymbolFor(ca)).toBe(SEVEN_SEG_SYMBOLS.anode);
    expect(kicadSymbolFor(comp('r1', 'resistor'))).toBe('Device:R');
    expect(kicadSymbolFor(comp('u1', 'gate_and'))).toBe('74xx:74HC08');
  });

  it('writes display pins by DIP number', () => {
    const want: Record<string, string> = { e: '1', d: '2', gnd: '3', c: '4', dp: '5', b: '6', a: '7', vcc: '8', f: '9', g: '10' };
    for (const [id, n] of Object.entries(want)) {
      expect(exportPinName(cc, id)).toBe(n);
      expect(exportPinName(ca, id)).toBe(n);
    }
    expect(exportPinName(comp('r1', 'resistor'), 'a')).toBe('a');
    expect(exportPinName(comp('u1', 'gate_and'), 'vcc')).toBe('vcc');
  });

  it('gives COM pins the role of their kind', () => {
    expect(pinNetRole(cc, 'gnd')).toBe('gnd');
    expect(pinNetRole(cc, 'vcc')).toBe('gnd');
    expect(pinNetRole(ca, 'gnd')).toBe('vcc');
    expect(pinNetRole(ca, 'vcc')).toBe('vcc');
    expect(pinNetRole(cc, 'a')).toBeNull();
    expect(pinNetRole(ca, 'dp')).toBeNull();
  });

  it('keeps the id rule for other parts', () => {
    const u = comp('u1', 'gate_and');
    expect(pinNetRole(u, 'gnd')).toBe('gnd');
    expect(pinNetRole(u, 'vcc')).toBe('vcc');
    expect(pinNetRole(comp('o1', 'opamp'), 'v_neg')).toBe('gnd');
    expect(pinNetRole(comp('o1', 'opamp'), 'v_pos')).toBe('vcc');
    expect(pinNetRole(u, '1a')).toBeNull();
  });
});

describe('export regression: circuit without a display', () => {
  it('names nets as before, lists GND nodes, and suffixes a second VCC net', () => {
    const components = [
      comp('r1', 'resistor', { resistance: 220 }),
      comp('d1', 'led', { color: 'red' }),
      comp('u1', 'gate_and'),
      comp('u2', 'gate_and'),
      comp('r2', 'resistor'),
      comp('r3', 'resistor'),
    ];
    const wires = [
      wire('r1.b', 'd1.anode'),
      wire('d1.cathode', 'u1.gnd'),
      wire('u1.vcc', 'r2.a'),
      wire('u2.vcc', 'r3.a'),
    ];
    const net = generateKiCadNetlist(components, wires);
    expect(netsSection(net)).toEqual([
      '(nets',
      '(net (code 0) (name "GND")',
      '(node (ref D1) (pin cathode))',
      '(node (ref U1) (pin gnd))',
      ')',
      '(net (code 1) (name "Net1")',
      '(node (ref R1) (pin b))',
      '(node (ref D1) (pin anode))',
      ')',
      '(net (code 2) (name "VCC")',
      '(node (ref U1) (pin vcc))',
      '(node (ref R2) (pin a))',
      ')',
      // Before, this second VCC net overwrote the first one.
      '(net (code 3) (name "VCC_2")',
      '(node (ref U2) (pin vcc))',
      '(node (ref R3) (pin a))',
      ')',
      ')',
    ]);
    // Components section is unchanged for these parts.
    expect(net).toContain('(libsource (lib "Device") (part "R"))');
    expect(net).toContain('(value "220Ω")');
    expect(net).toContain('(libsource (lib "74xx") (part "74HC08"))');
  });

  it('prints an empty GND net 0 when nothing is grounded', () => {
    const net = generateKiCadNetlist([comp('r1', 'resistor'), comp('r2', 'resistor')], [wire('r1.b', 'r2.a')]);
    expect(netsSection(net)).toEqual([
      '(nets',
      '(net (code 0) (name "GND"))',
      '(net (code 1) (name "Net1")',
      '(node (ref R1) (pin b))',
      '(node (ref R2) (pin a))',
      ')',
      ')',
    ]);
  });
});
