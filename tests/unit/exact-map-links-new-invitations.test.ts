import { VENUE_URL_FIELDS } from '../../src/lib/intake/constants.ts';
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

/** Short links the map apps create when a place is shared. */
const SHARED_PLACE_LINKS = [
	/^https:\/\/maps\.app\.goo\.gl\/\w+/,
	/^https:\/\/goo\.gl\/maps\/\w+/,
	/^https:\/\/maps\.apple\/p\/[\w-]+/,
	/^https:\/\/(www\.)?waze\.com\/ul\/h\w+/,
];
const GOOGLE_HOSTS = /^(maps\.)?google\.com(\.mx)?$/;
const COORDINATES = /^(loc:)?-?\d+\.\d+,\s*-?\d+\.\d+$/;
const COORDINATE_PARAMS = ['ll', 'q', 'query', 'coordinate'];

/**
 * Only the forms that name one confirmed place pass. Anything else, including every free-text
 * search or directions link, lets the map provider choose the destination.
 */
function isExactPlaceLink(value: string): boolean {
	if (SHARED_PLACE_LINKS.some((pattern) => pattern.test(value))) return true;
	if (!URL.canParse(value)) return false;
	const { hostname, pathname, searchParams } = new URL(value);
	const host = hostname.replace(/^www\./, '');
	const isGoogle = GOOGLE_HOSTS.test(host);
	if (!isGoogle && host !== 'maps.apple.com' && host !== 'waze.com') return false;

	const hasCoordinates = COORDINATE_PARAMS.some((name) =>
		COORDINATES.test(searchParams.get(name)?.trim() ?? ''),
	);
	if (hasCoordinates) return true;
	if (!isGoogle) return false;
	if (searchParams.has('query_place_id')) return true;
	if (pathname.startsWith('/maps/place/')) return /\/@-?\d|!3d-?\d/.test(pathname);
	return COORDINATES.test(decodeURIComponent(pathname.replace('/maps/search/', '')));
}

const MAP_LINK_FIELDS: readonly string[] = VENUE_URL_FIELDS;

/** Every non-empty value stored under a venue map field, at any depth. */
function collectMapLinks(value: unknown): string[] {
	if (value === null || typeof value !== 'object') return [];
	return Object.entries(value).flatMap(([key, child]) => {
		if (MAP_LINK_FIELDS.includes(key) && typeof child === 'string' && child) return [child];
		return collectMapLinks(child);
	});
}

const withLooseLinks = CLIENT_INVITATION_DEFINITIONS.filter((definition) =>
	collectMapLinks(definition.buildPublishedContent({} as UploadedAssetMap)).some(
		(link) => !isExactPlaceLink(link),
	),
).map((definition) => definition.slug);

describe('map links in new invitations', () => {
	it.each([
		'https://www.google.com/maps/search/?api=1&query=Salon+Los+Mochis',
		'https://www.google.com.mx/maps/search/?api=1&query=Salon+Los+Mochis',
		'https://www.google.com/maps/search/Salon+Los+Mochis',
		'https://www.google.com/maps/dir/?api=1&destination=Salon+Los+Mochis',
		'https://www.google.com/maps/place/Salon+Los+Mochis',
		'https://maps.google.com/?q=Salon,+Los+Mochis',
		'https://maps.google.com/maps?daddr=Salon+Los+Mochis',
		'https://www.google.com/search?q=Salon+Los+Mochis',
		'https://maps.apple.com/?q=Salon+Los+Mochis',
		'https://maps.apple.com/?address=Salon+Los+Mochis',
		'https://waze.com/ul?q=Salon%20Los%20Mochis&navigate=yes',
		'https://www.waze.com/live-map/directions?q=Salon',
		'Salon Los Mochis',
	])('rejects %s', (url) => {
		expect(isExactPlaceLink(url)).toBe(false);
	});

	it.each([
		'https://maps.app.goo.gl/RQiCjaHesYdyziFa8',
		'https://www.google.com/maps/place/Salon/@25.7,-109.0,17z',
		'https://www.google.com/maps/search/?api=1&query=25.7472,-109.0300',
		'https://www.google.com/maps/search/25.7472,-109.0300',
		'https://www.google.com/maps/search/?api=1&query=Salon&query_place_id=ChIJExW7BgkluoYR',
		'https://maps.google.com/?q=loc:25.7472,-109.0300',
		'https://maps.apple.com/?ll=25.7472,-109.0300&q=Salon',
		'https://waze.com/ul?ll=25.7472,-109.0300&navigate=yes',
	])('accepts %s', (url) => {
		expect(isExactPlaceLink(url)).toBe(true);
	});

	it('ships every invitation with exact place links, except the ones sold before the rule', () => {
		// A new slug here needs the place link shared from the map app (maps.app.goo.gl/…).
		expect(withLooseLinks.filter((slug) => !SOLD_WITH_MAP_SEARCH.includes(slug))).toEqual([]);
	});

	it('drops an invitation from the list once its links are exact or it leaves the repository', () => {
		expect(SOLD_WITH_MAP_SEARCH.filter((slug) => !withLooseLinks.includes(slug))).toEqual([]);
	});
});
