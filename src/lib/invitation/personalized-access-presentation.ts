/**
 * How the pass is composed:
 * - `classic` (default): credential card with the seal, centred name and seat count.
 * - `race-credential` (`formal-pass`): pit-lane credential — header band with a lanyard slot and a
 *   checkered flag, checkered edges, perforated stub and the seat count on a race-number plate.
 * - Keepsake styles (`keepsake-pass`): a vertical printed pass with a tear-off stub. The guest name
 *   and the access count lead; each style draws its own paper, edge and motif:
 *   `celestial` (night blue, silver tiara), `brisa` (green band, gold rings), `editorial` (black on
 *   ivory, Bodoni), `rose` (gilded edge, wax seal), `hacienda` (guilloché, branding iron, stamp),
 *   `angelical` (lace edge, embossed shell, ivory seal), `comunion` (hanging gilded card, chalice,
 *   satin ribbon) and `serenata` (the words of a letter, laid over a photographed sheet).
 */
export const KEEPSAKE_PASS_STYLES = [
	'celestial',
	'brisa',
	'editorial',
	'rose',
	'hacienda',
	'angelical',
	'comunion',
	'serenata',
] as const;

export type KeepsakePassStyle = (typeof KEEPSAKE_PASS_STYLES)[number];

export const PERSONALIZED_ACCESS_PASS_STYLES = [
	'classic',
	'race-credential',
	...KEEPSAKE_PASS_STYLES,
] as const;

export type PersonalizedAccessPassStyle = (typeof PERSONALIZED_ACCESS_PASS_STYLES)[number];

/** The variant whose markup and stylesheet implement each non-classic pass style. */
export const PASS_STYLE_VARIANT: Readonly<
	Record<Exclude<PersonalizedAccessPassStyle, 'classic'>, string>
> = {
	'race-credential': 'formal-pass',
	...(Object.fromEntries(KEEPSAKE_PASS_STYLES.map((style) => [style, 'keepsake-pass'])) as Record<
		KeepsakePassStyle,
		string
	>),
};

export function isKeepsakePassStyle(style: string | undefined): style is KeepsakePassStyle {
	return (KEEPSAKE_PASS_STYLES as readonly string[]).includes(style ?? '');
}

/**
 * Whether the pass carries the QR the door page scans (`presentationOptions.checkInQr`). Demos draw a
 * decorative code. The default stays off so passes published without it do not change; every new
 * invitation sets it (see docs/core/invitation-creation-contract.md).
 */
export function resolvePersonalizedAccessCheckInQr(
	options: { checkInQr?: boolean } | undefined,
): boolean {
	return options?.checkInQr === true;
}

export function resolvePersonalizedAccessPassStyle(
	options: { passStyle?: PersonalizedAccessPassStyle } | undefined,
): PersonalizedAccessPassStyle {
	return options?.passStyle ?? 'classic';
}
