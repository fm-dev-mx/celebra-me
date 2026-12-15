/** An ad-platform macro that was never expanded, such as Meta's `{{ad.id}}`. */
const UNRESOLVED_MACRO = /\{\{[^{}]*\}\}/;

/**
 * A UTM value, or an empty string when it still carries an unresolved macro: `{{ad.id}}` names no
 * ad, so storing it would report every ad of the platform as one.
 */
export function resolvedUtm(value: string | null | undefined): string {
	const text = value?.trim() ?? '';
	return UNRESOLVED_MACRO.test(text) ? '' : text;
}
