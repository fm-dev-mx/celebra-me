/**
 * Cloudflare Web Analytics beacon (manual embed).
 *
 * The beacon is cookieless and stores nothing on the visitor's device, so it is
 * not gated by the consent banner. GA4 and the first-party tracking keep their
 * own consent and route policies.
 *
 * Only real Production visits count: the server renders the config on the Production runtime
 * alone, and the browser drops opted-out devices, automated browsers and capture runs.
 */

import { hasIgnoreCookie } from '@/lib/tracking/internal-exclusion';
import { isAutomatedUserAgent } from '@/lib/rsvp/engagement/traffic-classifier';

const WEB_ANALYTICS_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

export interface WebAnalyticsBeacon {
	/** Script URL; must stay allowed by any `script-src` CSP directive. */
	src: string;
	/** JSON for the `data-cf-beacon` attribute. */
	beaconConfig: string;
}

/**
 * Returns the beacon tag inputs when a site token is configured, `null` otherwise.
 * Off outside the Production runtime, even when the environment carries a token.
 */
export function resolveWebAnalyticsBeacon(
	token: string | undefined | null,
	isProductionRuntime: boolean,
): WebAnalyticsBeacon | null {
	if (!isProductionRuntime) return null;

	const siteToken = token?.trim() ?? '';
	if (siteToken === '') return null;

	return {
		src: WEB_ANALYTICS_BEACON_SRC,
		beaconConfig: JSON.stringify({ token: siteToken }),
	};
}

export interface WebAnalyticsVisit {
	hostname: string;
	search: string;
	cookie: string;
	userAgent: string;
	webdriver: boolean;
}

const COUNTED_HOSTS = new Set(['www.celebra-me.com', 'celebra-me.com']);

/** True for a person on the public site; false for our devices, robots and screenshot runs. */
export function isCountedWebAnalyticsVisit(visit: WebAnalyticsVisit): boolean {
	return (
		COUNTED_HOSTS.has(visit.hostname) &&
		!visit.webdriver &&
		!new URLSearchParams(visit.search).has('screenshot') &&
		!hasIgnoreCookie(visit.cookie) &&
		!isAutomatedUserAgent(visit.userAgent)
	);
}

/**
 * Browser only. The check runs here, not on the server, so a cached page never carries another
 * visitor's answer.
 */
export function mountWebAnalyticsBeacon(visit: WebAnalyticsVisit): void {
	const config = document.querySelector<HTMLTemplateElement>('template[data-web-analytics-src]');
	const { webAnalyticsSrc, webAnalyticsConfig } = config?.dataset ?? {};
	if (!webAnalyticsSrc || !webAnalyticsConfig || !isCountedWebAnalyticsVisit(visit)) return;

	const script = document.createElement('script');
	script.type = 'module';
	script.src = webAnalyticsSrc;
	script.dataset.cfBeacon = webAnalyticsConfig;
	document.body.append(script);
}
