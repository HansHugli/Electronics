import { describe, expect, it } from 'vitest';
import { CIRCUIT_TOOLS, toolsForModel } from './chatTools';

const tool = (name: string) => CIRCUIT_TOOLS.find((t) => t.name === name);

describe('chat tools: 7-segment display kind', () => {
  it('has add_component and set_component_properties', () => {
    expect(tool('add_component')).toBeDefined();
    expect(tool('set_component_properties')).toBeDefined();
  });

  it('set_component_properties requires componentId and properties and is closed', () => {
    const schema = tool('set_component_properties')!.input_schema as Record<string, unknown>;
    expect(schema.required).toEqual(['componentId', 'properties']);
    expect(schema.additionalProperties).toBe(false);
    const props = schema.properties as Record<string, { type: string }>;
    expect(props.componentId.type).toBe('string');
    expect(props.properties.type).toBe('object');
  });

  it.each(['add_component', 'set_component_properties'])('%s describes the common property and both values', (name) => {
    const text = JSON.stringify(tool(name));
    expect(text).toMatch(/"common"|\\"common\\"/);
    expect(text).toMatch(/cathode/);
    expect(text).toMatch(/anode/);
    expect(text).toMatch(/display7seg/);
  });

  it('keeps the strict flags: free-form property tools are not strict', () => {
    const tools = toolsForModel('claude-opus-5-5');
    const strict = (n: string) => (tools.find((t) => t.name === n) as { strict?: boolean }).strict === true;
    expect(strict('set_component_properties')).toBe(false);
    expect(strict('add_component')).toBe(false);
    expect(strict('create_component_type')).toBe(false);
    for (const n of ['add_wire', 'remove_component', 'remove_wire', 'clear_circuit', 'list_components', 'list_component_types', 'delete_component_type']) {
      expect(strict(n)).toBe(true);
    }
  });

  it('older models get the tools unchanged, without strict', () => {
    const tools = toolsForModel('claude-3-opus');
    expect(tools).toBe(CIRCUIT_TOOLS);
    expect(tools.some((t) => (t as { strict?: boolean }).strict)).toBe(false);
  });
});
