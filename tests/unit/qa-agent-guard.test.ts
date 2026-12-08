import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { QA_INVITATIONS } from '@/lib/invitation/qa-invitations';
import {
	QA_AGENT_HEADER,
	assertQaAgentMemorySpace,
	assertQaAgentWriteTarget,
	decideQaAgentRoute,
	isQaAgentRequestForbidden,
} from '@/lib/server/qa-agent-guard';

// The literal lives only in tests: it is the expectation the single QA marker must satisfy. If the
// marker drops this slug, every agent write to the QA invitation is rejected and these tests fail.
const QA_SLUG = 'prueba-celebra';
const CLIENT_SLUG = 'daniela-y-david';

function tagged(method = 'POST'): Request {
	return new Request('https://celebra-me.com/api/x', {
		method,
		headers: { [QA_AGENT_HEADER]: '1' },
	});
}

function untagged(method = 'POST'): Request {
	return new Request('https://celebra-me.com/api/x', { method });
}

describe('QA agent guard', () => {
	it('reads the QA invitation from the single marker', () => {
		expect(QA_INVITATIONS.map((entry) => entry.slug)).toContain(QA_SLUG);
	});

	describe('route decision', () => {
		it.each([
			['POST', '/api/invitacion/abc123/rsvp'],
			['POST', '/api/puerta/check-in'],
			['POST', '/api/puerta/undo'],
			['POST', `/api/memories/${QA_SLUG}/session`],
			['POST', `/api/memories/${QA_SLUG}/session/recovery-code`],
			['POST', `/api/memories/${QA_SLUG}/items`],
			['PATCH', `/api/memories/${QA_SLUG}/items/0d5c2e0e-1111-4c4c-8888-123456789abc`],
			['DELETE', `/api/memories/${QA_SLUG}/items/0d5c2e0e-1111-4c4c-8888-123456789abc`],
			[
				'POST',
				`/api/memories/${QA_SLUG}/items/0d5c2e0e-1111-4c4c-8888-123456789abc/thumbnail`,
			],
			['GET', `/xv/${QA_SLUG}`],
			['GET', '/puerta'],
			['GET', `/r/${QA_SLUG}`],
		])('allows %s %s', (method, path) => {
			expect(decideQaAgentRoute(method, path)).toBe('allow');
		});

		it.each([
			['GET', '/login'],
			['POST', '/api/auth/login-host'],
			['GET', '/dashboard'],
			['GET', '/dashboard/invitados'],
			['POST', '/api/dashboard/guests'],
			['PATCH', '/api/dashboard/events/abc'],
			['POST', '/api/mi-invitacion'],
			['POST', '/api/invitacion/public/xv/prueba-celebra/rsvp'],
			['POST', '/api/invitacion/abc123/events'],
			['POST', '/api/tracking/events'],
			['POST', '/api/leads/contact'],
			['POST', `/api/memories/${CLIENT_SLUG}/items`],
			['POST', `/api/memories/${CLIENT_SLUG}/session`],
		])('forbids %s %s', (method, path) => {
			expect(decideQaAgentRoute(method, path)).toBe('forbid');
		});

		it('forbids a memories write with a malformed slug instead of throwing', () => {
			expect(decideQaAgentRoute('POST', '/api/memories/%E0%A4%A/items')).toBe('forbid');
		});

		it('only fences tagged requests in the middleware', () => {
			expect(isQaAgentRequestForbidden(tagged(), '/api/dashboard/guests')).toBe(true);
			expect(isQaAgentRequestForbidden(untagged(), '/api/dashboard/guests')).toBe(false);
			expect(isQaAgentRequestForbidden(tagged(), '/api/puerta/check-in')).toBe(false);
		});
	});

	describe('write target', () => {
		it('accepts an is_test guest of the QA event', () => {
			expect(() =>
				assertQaAgentWriteTarget(tagged(), { eventSlug: QA_SLUG, guest: { isTest: true } }),
			).not.toThrow();
		});

		it('rejects a guest that is not is_test, even on the QA event', () => {
			expect(() =>
				assertQaAgentWriteTarget(tagged(), {
					eventSlug: QA_SLUG,
					guest: { isTest: false },
				}),
			).toThrow(expect.objectContaining({ status: 403, code: 'forbidden' }));
		});

		it('rejects any client event, even with an is_test guest', () => {
			expect(() =>
				assertQaAgentWriteTarget(tagged(), {
					eventSlug: CLIENT_SLUG,
					guest: { isTest: true },
				}),
			).toThrow(expect.objectContaining({ status: 403 }));
			expect(() =>
				assertQaAgentWriteTarget(tagged(), { eventSlug: null, guest: { isTest: true } }),
			).toThrow(expect.objectContaining({ status: 403 }));
		});

		it('scopes memories spaces by their event', () => {
			expect(() => assertQaAgentMemorySpace(tagged(), { eventSlug: QA_SLUG })).not.toThrow();
			expect(() => assertQaAgentMemorySpace(tagged(), { eventSlug: CLIENT_SLUG })).toThrow(
				expect.objectContaining({ status: 403 }),
			);
		});

		it('leaves untagged requests untouched', () => {
			expect(() =>
				assertQaAgentWriteTarget(untagged(), {
					eventSlug: CLIENT_SLUG,
					guest: { isTest: false },
				}),
			).not.toThrow();
		});
	});

	describe('wiring', () => {
		// Removing a call site would silently open the fence; keep each one in place.
		it.each([
			['src/middleware.ts', 'isQaAgentRequestForbidden(request, url.pathname)'],
			['src/pages/api/invitacion/[inviteId]/rsvp.ts', 'await assertQaAgentInviteWrite('],
			['src/pages/api/puerta/check-in.ts', 'await assertQaAgentDoorCheckIn('],
			['src/pages/api/puerta/undo.ts', 'await assertQaAgentDoorUndo('],
			['src/lib/memories/server/route-guards.ts', 'assertQaAgentMemorySpace(request, space)'],
			[
				'src/pages/api/memories/[slug]/session.ts',
				'assertQaAgentMemorySpace(request, space)',
			],
		])('%s calls the QA agent fence', (file, call) => {
			expect(readFileSync(join(process.cwd(), file), 'utf8')).toContain(call);
		});
	});
});
