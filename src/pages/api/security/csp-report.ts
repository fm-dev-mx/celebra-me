import type { APIRoute } from 'astro';
import { checkRateLimit } from '@/lib/rsvp/security/rate-limit-provider';
import { getIp } from '@/lib/server/http';
import { logSecurityEvent } from '@/lib/server/security-events';
import { readBoundedRequestText } from '@/lib/server/http';

const MAX_BODY_BYTES = 8 * 1024;

/** Loose shape of a CSP violation report (browser-sent JSON). */
interface CspReportBody {
	'csp-report'?: {
		'document-uri'?: string;
		'violated-directive'?: string;
		'effective-directive'?: string;
		'blocked-uri'?: string;
		'source-file'?: string;
		'original-policy'?: string;
		disposition?: string;
		'status-code'?: number;
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCspReport(value: unknown): value is CspReportBody {
	if (!isRecord(value)) return false;
	const report = value['csp-report'];
	return report === undefined || isRecord(report);
}

const WEB_PROTOCOLS = new Set(['http:', 'https:', 'ws:', 'wss:']);

/** Keyword or bare scheme a browser sends instead of a URL: `inline`, `eval`, `data`. */
const BLOCKED_KEYWORD = /^[a-z][a-z-]{0,31}$/;

/** Strip query strings and fragments that could contain personal data. */
function sanitizeUri(raw: unknown): string {
	if (typeof raw !== 'string') return '';
	try {
		const url = new URL(raw);
		// `data:`, extension and other non-web URLs can carry page content or install ids.
		if (!WEB_PROTOCOLS.has(url.protocol)) return url.protocol.slice(0, -1);
		return `${url.origin}${url.pathname}`;
	} catch {
		// Not a valid URL — keep a keyword or the scheme + host, otherwise use a placeholder.
		if (BLOCKED_KEYWORD.test(raw)) return raw;
		const match = /^(https?:\/\/[^/?#]+)/.exec(raw);
		return match ? match[1] : '(invalid)';
	}
}

/** Only the origin of the file that triggered the violation: our own paths name events. */
function sanitizeSource(raw: unknown): string {
	const uri = sanitizeUri(raw);
	try {
		return new URL(uri).origin;
	} catch {
		return uri;
	}
}

/** Truncate a directive string to a safe log-friendly length. */
function sanitizeDirective(raw: unknown): string {
	if (typeof raw !== 'string') return '';
	return raw.slice(0, 128);
}

export const POST: APIRoute = async ({ request }) => {
	const ip = getIp(request);

	const allowed = await checkRateLimit({
		namespace: 'tracking',
		entityId: 'csp-report',
		ip,
		maxHits: 30,
		windowSec: 60,
	});

	if (!allowed) {
		return new Response(null, { status: 429 });
	}

	let body: string;
	try {
		body = await readBoundedRequestText(request, MAX_BODY_BYTES);
	} catch {
		return new Response(null, { status: 413 });
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		return new Response(null, { status: 400 });
	}

	if (!isCspReport(parsed)) {
		return new Response(null, { status: 400 });
	}

	const report = parsed['csp-report'];
	if (report) {
		const directive = sanitizeDirective(
			report['effective-directive'] || report['violated-directive'],
		);
		const blocked = sanitizeUri(report['blocked-uri']);
		const source = sanitizeSource(report['source-file']);

		logSecurityEvent('csp_violation', { directive, blocked, source });
	}

	return new Response(null, { status: 204 });
};
