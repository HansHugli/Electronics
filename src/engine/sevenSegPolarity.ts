/**
 * Polarity rules for the 7-segment display (display7seg).
 *
 * A real 10-pin display comes in two kinds with the same pinout:
 * - common cathode (e.g. 5161AS): both COM pins are the shared cathode, and a
 *   segment lights when its pin is driven higher than COM;
 * - common anode (e.g. 5161BS): both COM pins are the shared anode, and a
 *   segment lights when its pin is pulled lower than COM.
 *
 * The kind is the component's `common` property. A missing or unknown value
 * means common cathode, so circuits saved before the property existed load
 * and behave as before. These are plain functions with no engine state.
 */

export type SevenSegCommon = 'cathode' | 'anode';

/** Name of the property that chooses the kind. */
export const SEVEN_SEG_COMMON_PROP = 'common';

/** Segment pin ids, in a..g, dp order. */
export const SEVEN_SEG_SEGMENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'] as const;
export type SevenSegSegment = (typeof SEVEN_SEG_SEGMENTS)[number];

/**
 * The two COM pin ids (pins 3 and 8). They are joined inside the part; pin 8
 * keeps the id 'vcc' only so old saved circuits still load.
 */
export const SEVEN_SEG_COM_PINS = ['gnd', 'vcc'] as const;

type HasProperties = { properties?: Record<string, number | string> } | null | undefined;

/** Which kind of display this is. Anything but 'anode' (any case) is cathode. */
export function sevenSegCommon(comp: HasProperties): SevenSegCommon {
  const v = comp?.properties?.[SEVEN_SEG_COMMON_PROP];
  if (typeof v === 'string' && v.trim().toLowerCase() === 'anode') return 'anode';
  return 'cathode';
}

export function isCommonAnode(comp: HasProperties): boolean {
  return sevenSegCommon(comp) === 'anode';
}

export function isSevenSegSegment(id: string): id is SevenSegSegment {
  return (SEVEN_SEG_SEGMENTS as readonly string[]).includes(id);
}

/**
 * For one segment, the pin ids of its LED junction's anode and cathode.
 * The COM side is always reported as 'gnd', the node the engine uses for COM.
 * Returns null for an id that is not a segment.
 */
export function segmentJunctionPins(
  comp: HasProperties,
  segment: string,
): { anode: string; cathode: string } | null {
  if (!isSevenSegSegment(segment)) return null;
  return isCommonAnode(comp)
    ? { anode: 'gnd', cathode: segment }
    : { anode: segment, cathode: 'gnd' };
}
