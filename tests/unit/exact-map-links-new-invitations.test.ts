import { CLIENT_INVITATION_DEFINITIONS } from '../../scripts/provision/invitations/client-registry.generated.ts';
import type { UploadedAssetMap } from '../../scripts/provision/invitations/invitation-definition.ts';

/**
 * Invitations sold with a map button that runs a text search, before an exact place link became
 * mandatory. This list only shrinks: never add a slug to make a new definition pass.
 */
const SOLD_WITH_MAP_SEARCH = [
	'camila-beltran',
	'daniela-y-david',
	'maripau-charles',
	'valeria-hernandez',
	'yireh-ana',
];

const COORDINATES = /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/;

/** A link whose destination the map provider picks from free text, so it is not a confirmed pin. */
function isMapTextSearch(value: string): boolean {
	if (!URL.canParse(value)) return false;
	const { hostname, pathname, searchParams } = new URL(value);
	const host = hostname.replace(/^www\./, '');

	const isGoogleSearchPath = host === 'google.com' && pathname.startsWith('/maps/search');
	const isQueryLink =
		host === 'maps.google.com' ||
		host === 'maps.apple.com' ||
		(host === 'google.com' && pathname.startsWith('/maps')) ||
		(host === 'waze.com' && pathname.startsWith('/ul'));
	if (!isGoogleSearchPath && !isQueryLink) return false;
	if (searchParams.has('query_place_id')) return false;

	const query = searchParams.get('query') ?? searchParams.get('q');
	if (query !== null) return !COORDINATES.test(query.trim());
	return isGoogleSearchPath;
}

function collectStrings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (value === null || typeof value !== 'object') return [];
	return Object.values(value).flatMap(collectStrings);
}

const withMapSearch = CLIENT_INVITATION_DEFINITIONS.filter((definition) =>
	collectStrings(definition.buildPublishedContent({} as UploadedAssetMap)).some(isMapTextSearch),
).map((definition) => definition.slug);

describe('map links in new invitations', () => {
	it.each([
		'https://www.google.com/maps/search/?api=1&query=Salon+Los+Mochis',
		'https://www.google.com/maps/search/Salon+Los+Mochis',
		'https://maps.google.com/?q=Salon,+Los+Mochis',
		'https://maps.apple.com/?q=Salon+Los+Mochis',
		'https://waze.com/ul?q=Salon%20Los%20Mochis&navigate=yes',
	])('rejects the text search %s', (url) => {
		expect(isMapTextSearch(url)).toBe(true);
	});

	it.each([
		'https://maps.app.goo.gl/RQiCjaHesYdyziFa8',
		'https://www.google.com/maps/place/Salon/@25.7,-109.0,17z',
		'https://www.google.com/maps/search/?api=1&query=25.7472,-109.0300',
		'https://www.google.com/maps/search/?api=1&query=Salon&query_place_id=ChIJExW7BgkluoYR',
		'https://waze.com/ul?ll=25.7472,-109.0300&navigate=yes',
	])('accepts the exact link %s', (url) => {
		expect(isMapTextSearch(url)).toBe(false);
	});

	it('ships every invitation with exact place links, except the ones sold before the rule', () => {
		// A new slug here needs the place link shared from the map app (maps.app.goo.gl/…).
		expect(withMapSearch.filter((slug) => !SOLD_WITH_MAP_SEARCH.includes(slug))).toEqual([]);
	});

	it('drops an invitation from the list once its links are exact or it leaves the repository', () => {
		expect(SOLD_WITH_MAP_SEARCH.filter((slug) => !withMapSearch.includes(slug))).toEqual([]);
	});
});
