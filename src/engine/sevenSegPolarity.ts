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

/** The values the `common` property may take. */
export const SEVEN_SEG_COMMON_VALUES = ['cathode', 'anode'] as const;

/**
 * Strict parse of a requested kind (for tool input): 'cathode' or 'anode',
 * trimmed and in any case. Anything else, including non-strings and an empty
 * string, gives null. Loading saved circuits uses the lenient sevenSegCommon.
 */
export function parseSevenSegCommon(value: unknown): SevenSegCommon | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return (SEVEN_SEG_COMMON_VALUES as readonly string[]).includes(v) ? (v as SevenSegCommon) : null;
}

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

export function isSevenSegComPin(pinId: string): boolean {
  return (SEVEN_SEG_COM_PINS as readonly string[]).includes(pinId);
}

/** Short marking for the body and PCB silkscreen: 'CC' or 'CA'. */
export function sevenSegKindMark(comp: HasProperties): 'CC' | 'CA' {
  return isCommonAnode(comp) ? 'CA' : 'CC';
}

/** Plain-words name of the kind, e.g. for the BOM. */
export function sevenSegKindName(comp: HasProperties): string {
  return isCommonAnode(comp) ? 'common anode' : 'common cathode';
}

/**
 * Label for a COM pin, saying which rail it goes to: 'COM−' (to ground) on a
 * common-cathode display, 'COM+' (to the supply) on a common-anode one.
 */
export function sevenSegComLabel(comp: HasProperties): string {
  return isCommonAnode(comp) ? 'COM+' : 'COM−';
}

/** Label for any display pin: the kind-aware COM label, or the given default. */
export function sevenSegPinLabel(comp: HasProperties, pinId: string, defaultLabel: string): string {
  return isSevenSegComPin(pinId) ? sevenSegComLabel(comp) : defaultLabel;
}

/**
 * Pin type for drawing: the COM pins are 'ground' on a common-cathode display
 * and 'power' on a common-anode one. Other pins keep the given default type.
 */
export function sevenSegPinType<T extends string>(
  comp: HasProperties,
  pinId: string,
  defaultType: T,
): T | 'ground' | 'power' {
  if (!isSevenSegComPin(pinId)) return defaultType;
  return isCommonAnode(comp) ? 'power' : 'ground';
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
