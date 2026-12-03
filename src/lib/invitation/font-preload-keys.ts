// Pure helper (no Vite imports) so unit tests can load it.
const FONT_USE = /@use\s+['"](@fontsource[^'"]+\.css)['"]/g;
const LOCAL_FONT_USE = /@use\s+['"](?:\.\.\/)+(?:styles\/)?fonts\/([a-z0-9-]+)['"]/g;

/** Registry keys of the upright faces a stylesheet source loads, in source order. */
export function collectFontKeys(scssSource: string): string[] {
	const keys: string[] = [];
	for (const match of scssSource.matchAll(FONT_USE)) keys.push(match[1]);
	for (const match of scssSource.matchAll(LOCAL_FONT_USE)) keys.push(`local:${match[1]}`);
	return keys;
}
