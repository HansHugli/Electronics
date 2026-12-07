import { describe, expect, it } from 'vitest';
import type { ComponentDefinition, PlacedComponent, Wire } from '../types';
import { componentKindFields, gridOf, positionForGrid, propertyChangeMessage, renderCircuitContext, renderComponentCatalog } from './circuitContext';

const grid = { GRID_W: 24, GRID_H: 17, BOARD_X_OFFSET: 96 };
const timer: ComponentDefinition = {
  type: 'timer', label: '555', category: 'active', width: 2, height: 4, color: '#333',
  pins: [{ id: 'gnd', label: 'GND', side: 'left', offset: 0.125, type: 'ground' }, { id: 'vcc', label: 'VCC', side: 'right', offset: 0.125, type: 'power' }],
  properties: { x: { label: 'X', default: 1 } },
};
const defs = { timer };

describe('grid round-trip', () => {
  it('gridOf inverts positionForGrid', () => {
    for (const [col, row] of [[6, 0], [22, 30], [3, 49]]) {
      const position = positionForGrid(timer, col, row, grid);
      const comp: PlacedComponent = { id: 'c', type: 'timer', position, rotation: 0, properties: {}, state: {} };
      expect(gridOf(comp, timer, grid)).toEqual({ col, row });
    }
  });
});

describe('renderCircuitContext (U5)', () => {
  const comps = (n: number): PlacedComponent[] =>
    Array.from({ length: n }, (_, i) => ({ id: `comp_${i}`, type: 'timer', position: positionForGrid(timer, 6, i % 40, grid), rotation: 0, properties: { x: i }, state: { v: 1 } }));
  const wires = (n: number): Wire[] =>
    Array.from({ length: n }, (_, i) => ({ id: `wire_${i}`, from: { componentId: `comp_${i % 5}`, pinId: 'gnd' }, to: { componentId: 'board', pinId: `3,${i % 50}` }, waypoints: [], color: '#fff' }));

  it('is compact JSON with grid positions and no live state', () => {
    const s = renderCircuitContext(comps(2), wires(1), 'comp_1', defs, grid);
    const j = JSON.parse(s);
    expect(j.components[0]).toEqual({ id: 'comp_0', type: 'timer', col: 6, row: 0, properties: { x: 0 } });
    expect(j.wires[0]).toEqual({ id: 'wire_0', from: 'comp_0.gnd', to: 'board.3,0' });
    expect(s).not.toMatch(/"state"/);
  });

  it('summarises when large and never exceeds the cap', () => {
    const s = renderCircuitContext(comps(60), wires(400), null, defs, grid, 6000);
    expect(s.length).toBeLessThanOrEqual(6000);
    expect(JSON.parse(s).note).toMatch(/list_components/);
    const tiny = renderCircuitContext(comps(300), wires(900), null, defs, grid, 2000);
    expect(tiny.length).toBeLessThanOrEqual(2000);
    expect(JSON.parse(tiny).componentsByType.timer).toBe(300);
  });
});

describe('7-segment display kind in the context (W1-M5)', () => {
  const display: ComponentDefinition = {
    type: 'display7seg', label: '7-Seg', category: 'output', width: 1, height: 2, color: '#222',
    pins: [{ id: 'a', label: 'a', side: 'left', offset: 0.5, type: 'input' }],
    properties: { common: { label: 'Common', default: 'cathode' } },
  };
  const d = { timer, display7seg: display };
  const place = (id: string, properties: Record<string, number | string>): PlacedComponent => ({
    id, type: 'display7seg', position: positionForGrid(display, 3, 5, grid), rotation: 0, properties, state: {},
  });

  it('states common anode, common cathode, and cathode when the property is missing', () => {
    const s = renderCircuitContext([place('d1', { common: 'anode' }), place('d2', { common: 'cathode' }), place('d3', {})], [], null, d, grid);
    const j = JSON.parse(s);
    expect(j.components[0].common).toBe('anode');
    expect(j.components[1].common).toBe('cathode');
    expect(j.components[2]).toEqual({ id: 'd3', type: 'display7seg', col: 3, row: 5, common: 'cathode' });
    expect(s).toContain('"common":"anode"');
  });

  it('keeps the kind in the medium summary', () => {
    const many = Array.from({ length: 30 }, (_, i) => place(`d${i}`, { common: 'anode' }));
    const w: Wire[] = Array.from({ length: 200 }, (_, i) => ({ id: `wire_${i}`, from: { componentId: 'd0', pinId: 'a' }, to: { componentId: 'board', pinId: `3,${i % 50}` }, waypoints: [], color: '#fff' }));
    const j = JSON.parse(renderCircuitContext(many, w, null, d, grid, 4000));
    expect(j.note).toMatch(/Summary/);
    expect(j.components[0].common).toBe('anode');
  });

  it('componentKindFields gives nothing for other types', () => {
    expect(componentKindFields({ type: 'timer', properties: { common: 'anode' } })).toEqual({});
    expect(componentKindFields({ type: 'display7seg', properties: {} })).toEqual({ common: 'cathode' });
  });

  it('propertyChangeMessage names the new kind and how to wire COM', () => {
    expect(propertyChangeMessage({ id: 'd1', type: 'display7seg', properties: { common: 'anode' } }, { common: 'anode' })).toMatch(/common-anode.*COM to \+/);
    expect(propertyChangeMessage({ id: 'd1', type: 'display7seg', properties: { common: 'cathode' } }, { common: 'cathode' })).toMatch(/common-cathode.*COM to −/);
    expect(propertyChangeMessage({ id: 'r1', type: 'resistor', properties: { resistance: 470 } }, { resistance: 470 })).toBe('Set resistance=470 on resistor (r1).');
  });
});

describe('renderComponentCatalog (W6)', () => {
  it('lists pins and properties, sorted for a stable prompt', () => {
    const relay: ComponentDefinition = { ...timer, type: 'a_relay', label: 'Relay', properties: undefined };
    const out = renderComponentCatalog({ timer, a_relay: relay });
    expect(out.split('\n')[0]).toMatch(/^- a_relay: Relay \[gnd, vcc\]$/);
    expect(out).toMatch(/- timer: 555 \[gnd, vcc\] \{x=1\}/);
  });
});
