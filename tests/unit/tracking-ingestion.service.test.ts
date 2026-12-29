jest.mock('@/lib/tracking/repository', () => ({
	upsertVisitorSession: jest.fn(),
	insertTrackingEvent: jest.fn(),
}));

jest.mock('@/lib/tracking/lead.service', () => ({
	createLeadFromTrackingEvent: jest.fn(),
}));

jest.mock('@/lib/tracking/lead.repository', () => ({
	findSessionLeadCustomerId: jest.fn(),
}));

jest.mock('@/lib/commercial/meta-capi/service', () => ({
	...jest.requireActual<object>('@/lib/commercial/meta-capi/service'),
	enqueueBrowserConversionEvent: jest.fn(),
	deliverMetaConversionEvent: jest.fn(),
}));

import {
	deliverMetaConversionEvent,
	enqueueBrowserConversionEvent,
} from '@/lib/commercial/meta-capi/service';

import { ingestTrackingEvent } from '@/lib/tracking/ingestion.service';
import { INTERNAL_TRACKING_EVENT_NAMES } from '@/lib/tracking/event-names';
import { findSessionLeadCustomerId } from '@/lib/tracking/lead.repository';
import { createLeadFromTrackingEvent } from '@/lib/tracking/lead.service';
import { insertTrackingEvent, upsertVisitorSession } from '@/lib/tracking/repository';

const mockUpsertVisitorSession = upsertVisitorSession as jest.MockedFunction<
	typeof upsertVisitorSession
>;
const mockInsertTrackingEvent = insertTrackingEvent as jest.MockedFunction<
	typeof insertTrackingEvent
>;
const mockCreateLeadFromTrackingEvent = createLeadFromTrackingEvent as jest.MockedFunction<
	typeof createLeadFromTrackingEvent
>;

const mockFindSessionLeadCustomerId = findSessionLeadCustomerId as jest.MockedFunction<
	typeof findSessionLeadCustomerId
>;

const mockEnqueueBrowserConversionEvent = enqueueBrowserConversionEvent as jest.MockedFunction<
	typeof enqueueBrowserConversionEvent
>;

const mockDeliverMetaConversionEvent = deliverMetaConversionEvent as jest.MockedFunction<
	typeof deliverMetaConversionEvent
>;

beforeEach(() => {
	jest.clearAllMocks();
	mockEnqueueBrowserConversionEvent.mockResolvedValue(null);
	mockDeliverMetaConversionEvent.mockResolvedValue('sent');
	mockFindSessionLeadCustomerId.mockResolvedValue(null);
	mockUpsertVisitorSession.mockResolvedValue(undefined);
	mockInsertTrackingEvent.mockResolvedValue({
		id: 'event-id',
		eventName: 'cta_clicked',
	});
	mockCreateLeadFromTrackingEvent.mockResolvedValue({
		id: 'lead-id',
		leadCode: 'CM-ABC123',
		status: 'new',
		sessionId: 'session-id',
	});
});

const BROWSER_USER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function makeRequest(path = '/', userAgent = BROWSER_USER_AGENT): Request {
	return new Request(`https://www.celebra-me.com${path}`, {
		headers: { cookie: '', 'user-agent': userAgent },
	});
}

describe('ingestTrackingEvent', () => {
	it('persists approved commercial events with sanitized properties', async () => {
		const result = await ingestTrackingEvent({
			request: makeRequest(),
			deployEnvironment: 'production',
			payload: {
				sessionId: '11111111-1111-4111-8111-111111111111',
				visitorId: 'visitor_123456',
				eventName: 'cta_clicked',
				routePath: '/',
				routeClass: 'commercial',
				eventProperties: {
					cta_id: 'hero_whatsapp',
					ignored: { nested: true },
				},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(result).toEqual({ accepted: true, eventId: 'event-id' });
		expect(mockUpsertVisitorSession).toHaveBeenCalledWith(
			expect.objectContaining({
				sessionId: '11111111-1111-4111-8111-111111111111',
				visitorId: 'visitor_123456',
				landingPath: '/',
				routeClass: 'commercial',
				isInternal: false,
			}),
		);
		expect(mockInsertTrackingEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: 'cta_clicked',
				eventProperties: { cta_id: 'hero_whatsapp' },
				isInternal: false,
			}),
		);
	});

	it('stores the referral code with the folio of a WhatsApp click, the only copy there is', async () => {
		await ingestTrackingEvent({
			request: makeRequest(),
			deployEnvironment: 'production',
			payload: {
				sessionId: '11111111-1111-4111-8111-111111111111',
				visitorId: 'visitor_123456',
				eventName: 'whatsapp_contact_clicked',
				routePath: '/',
				routeClass: 'commercial',
				referralCode: 'ANA24',
				eventProperties: { lead_code: 'CM-AB12CD', referral_code: 'ANA24' },
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(mockInsertTrackingEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				eventProperties: { lead_code: 'CM-AB12CD', referral_code: 'ANA24' },
			}),
		);
		expect(mockCreateLeadFromTrackingEvent).toHaveBeenCalledWith(
			expect.objectContaining({ leadCode: 'CM-AB12CD', referralCode: 'ANA24' }),
		);
	});

	it('keeps a valid consent decision time on the session snapshot and drops other formats', async () => {
		const send = (decidedAt: string) =>
			ingestTrackingEvent({
				request: makeRequest(),
				deployEnvironment: 'production',
				payload: {
					sessionId: '77777777-7777-4777-8777-777777777777',
					visitorId: 'visitor_meta_user',
					eventName: 'page_viewed',
					routePath: '/',
					routeClass: 'commercial',
					eventProperties: { page_type: 'commercial' },
					consentSnapshot: {
						necessary: true,
						analytics: true,
						marketing: true,
						decidedAt,
					},
				},
			});

		await send('2026-10-25T12:00:00.000Z');
		expect(mockUpsertVisitorSession).toHaveBeenLastCalledWith(
			expect.objectContaining({
				consentSnapshot: {
					necessary: true,
					analytics: true,
					marketing: true,
					decidedAt: '2026-10-25T12:00:00.000Z',
				},
			}),
		);
		await expect(send('2026-10-25 12:00')).rejects.toThrow();
	});

	it('persists Meta attribution on commercial sessions without copying it into event properties', async () => {
		const result = await ingestTrackingEvent({
			request: makeRequest(),
			deployEnvironment: 'production',
			payload: {
				sessionId: '77777777-7777-4777-8777-777777777777',
				visitorId: 'visitor_meta_user',
				eventName: 'page_viewed',
				routePath: '/',
				routeClass: 'commercial',
				metaAttribution: {
					fbp: 'fb.1.1710000000000.1234567890',
					fbc: 'fb.1.1710000000000.Click-123',
					fbclid: 'Click-123',
				},
				eventProperties: { page_type: 'commercial' },
				consentSnapshot: { necessary: true, analytics: true, marketing: true },
			},
		});

		expect(result).toEqual({ accepted: true, eventId: 'event-id' });
		expect(mockUpsertVisitorSession).toHaveBeenCalledWith(
			expect.objectContaining({
				sessionId: '77777777-7777-4777-8777-777777777777',
				metaAttribution: {
					fbp: 'fb.1.1710000000000.1234567890',
					fbc: 'fb.1.1710000000000.Click-123',
					fbclid: 'Click-123',
				},
			}),
		);
		expect(mockInsertTrackingEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				eventProperties: { page_type: 'commercial' },
			}),
		);
	});

	it('keeps the client IP and user agent on the session only with marketing consent', async () => {
		const payload = {
			sessionId: '88888888-8888-4888-8888-888888888888',
			visitorId: 'visitor_signals',
			eventName: 'page_viewed',
			routePath: '/',
			routeClass: 'commercial',
			eventProperties: { page_type: 'commercial' },
		};
		const request = () =>
			new Request('https://www.celebra-me.com/', {
				headers: {
					cookie: '',
					'user-agent': BROWSER_USER_AGENT,
					'x-forwarded-for': '203.0.113.7, 10.0.0.1',
				},
			});

		await ingestTrackingEvent({
			request: request(),
			deployEnvironment: 'production',
			payload: {
				...payload,
				consentSnapshot: { necessary: true, analytics: true, marketing: true },
			},
		});
		expect(mockUpsertVisitorSession).toHaveBeenLastCalledWith(
			expect.objectContaining({
				clientSignals: { ipAddress: '203.0.113.7', userAgent: BROWSER_USER_AGENT },
			}),
		);

		await ingestTrackingEvent({
			request: request(),
			deployEnvironment: 'production',
			payload: {
				...payload,
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});
		expect(mockUpsertVisitorSession).toHaveBeenLastCalledWith(
			expect.objectContaining({ clientSignals: undefined }),
		);
	});

	describe('Meta server events', () => {
		const clickEventId = '99999999-9999-4999-8999-999999999999';
		const clickPayload = (marketing: boolean, eventName = 'whatsapp_contact_clicked') => ({
			eventId: clickEventId,
			sessionId: '88888888-8888-4888-8888-888888888888',
			visitorId: 'visitor_click',
			eventName,
			routePath: '/demos/xv',
			routeClass: 'demo',
			eventProperties: { event_id: clickEventId, source_area: 'hero' },
			consentSnapshot: { necessary: true, analytics: true, marketing },
		});

		beforeEach(() => {
			mockInsertTrackingEvent.mockResolvedValue({
				id: clickEventId,
				eventName: 'whatsapp_contact_clicked',
			});
		});

		it('queues a WhatsApp click as Contact with the Pixel eventID', async () => {
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true),
			});
			expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledWith({
				trigger: 'whatsapp_contact_clicked',
				eventId: clickEventId,
				sessionId: '88888888-8888-4888-8888-888888888888',
				eventSourcePath: '/demos/xv',
			});
		});

		it('adds the customer of a consented lead from the same session', async () => {
			mockFindSessionLeadCustomerId.mockResolvedValue('customer-1');
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true, 'page_viewed'),
			});
			expect(mockFindSessionLeadCustomerId).toHaveBeenCalledWith(
				'88888888-8888-4888-8888-888888888888',
			);
			expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledWith({
				trigger: 'page_viewed',
				eventId: clickEventId,
				sessionId: '88888888-8888-4888-8888-888888888888',
				eventSourcePath: '/demos/xv',
				customerId: 'customer-1',
			});
		});

		it('still queues the event when the customer lookup fails', async () => {
			jest.spyOn(console, 'error').mockImplementation(() => undefined);
			mockFindSessionLeadCustomerId.mockRejectedValue(new Error('lookup failed'));
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true, 'page_viewed'),
			});
			expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledWith(
				expect.not.objectContaining({ customerId: expect.anything() }),
			);
		});

		it('looks up no customer without marketing consent', async () => {
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(false, 'page_viewed'),
			});
			expect(mockFindSessionLeadCustomerId).not.toHaveBeenCalled();
			expect(mockEnqueueBrowserConversionEvent).not.toHaveBeenCalled();
		});

		it('queues a form submission as Lead', async () => {
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true, 'form_submitted'),
			});
			expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledWith(
				expect.objectContaining({ trigger: 'form_submitted', eventId: clickEventId }),
			);
		});

		it.each(['page_viewed', 'demo_viewed', 'package_viewed'])(
			'queues %s with the Pixel eventID for the server PageView or ViewContent',
			async (eventName) => {
				await ingestTrackingEvent({
					request: makeRequest('/demos/xv'),
					deployEnvironment: 'production',
					payload: clickPayload(true, eventName),
				});
				expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledWith({
					trigger: eventName,
					eventId: clickEventId,
					sessionId: '88888888-8888-4888-8888-888888888888',
					eventSourcePath: '/demos/xv',
				});
			},
		);

		it('queues no page view without marketing consent or on a route Meta may not see', async () => {
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(false, 'page_viewed'),
			});
			await ingestTrackingEvent({
				request: makeRequest('/xv/valentina-hernandez'),
				deployEnvironment: 'production',
				payload: {
					...clickPayload(true, 'page_viewed'),
					routePath: '/xv/valentina-hernandez',
					routeClass: 'real_invitation',
				},
			});
			expect(mockEnqueueBrowserConversionEvent).not.toHaveBeenCalled();
		});

		it('queues nothing without marketing consent, outside Production or for other events', async () => {
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(false),
			});
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'preview',
				payload: clickPayload(true),
			});
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true, 'cta_clicked'),
			});
			expect(mockEnqueueBrowserConversionEvent).not.toHaveBeenCalled();
		});

		it('delivers the new row after the response instead of waiting for the cron', async () => {
			mockEnqueueBrowserConversionEvent.mockResolvedValueOnce('outbox-id');
			const waitUntil = jest.fn();
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true),
				after: { waitUntil },
			});
			expect(mockDeliverMetaConversionEvent).toHaveBeenCalledWith('outbox-id');
			expect(waitUntil).toHaveBeenCalledTimes(1);
		});

		it('leaves delivery to the cron for a duplicate eventID or without a request context', async () => {
			const waitUntil = jest.fn();
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true),
				after: { waitUntil },
			});
			mockEnqueueBrowserConversionEvent.mockResolvedValueOnce('outbox-id');
			await ingestTrackingEvent({
				request: makeRequest('/demos/xv'),
				deployEnvironment: 'production',
				payload: clickPayload(true),
			});
			expect(mockDeliverMetaConversionEvent).not.toHaveBeenCalled();
			expect(waitUntil).not.toHaveBeenCalled();
		});

		it('delivers a replayed eventID only once', async () => {
			// The second insert hits on_conflict=event_id: return=representation is empty → null.
			mockEnqueueBrowserConversionEvent
				.mockResolvedValueOnce('outbox-id')
				.mockResolvedValueOnce(null);
			const waitUntil = jest.fn();
			for (let i = 0; i < 2; i += 1) {
				await ingestTrackingEvent({
					request: makeRequest('/demos/xv'),
					deployEnvironment: 'production',
					payload: clickPayload(true),
					after: { waitUntil },
				});
			}
			expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledTimes(2);
			expect(mockDeliverMetaConversionEvent).toHaveBeenCalledTimes(1);
			expect(waitUntil).toHaveBeenCalledTimes(1);
		});

		it('keeps the event accepted and the row queued for the cron when delivery fails', async () => {
			mockEnqueueBrowserConversionEvent.mockResolvedValueOnce('outbox-id');
			mockDeliverMetaConversionEvent.mockRejectedValueOnce(new Error('claim failed'));
			const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
			const waitUntil = jest.fn();
			await expect(
				ingestTrackingEvent({
					request: makeRequest('/demos/xv'),
					deployEnvironment: 'production',
					payload: clickPayload(true),
					after: { waitUntil },
				}),
			).resolves.toEqual({ accepted: true, eventId: clickEventId });

			await expect(waitUntil.mock.calls[0]?.[0]).resolves.toBeUndefined();
			expect(consoleError).toHaveBeenCalledWith(
				'[tracking:capi:outbox-id] Background task failed after the response:',
				expect.anything(),
			);
			// Nothing else touches the outbox: the row stays pending (or failed with a retry time),
			// which is what the cron claims next.
			expect(mockEnqueueBrowserConversionEvent).toHaveBeenCalledTimes(1);
			expect(mockDeliverMetaConversionEvent).toHaveBeenCalledTimes(1);
		});

		it('keeps the event accepted when queueing fails', async () => {
			mockEnqueueBrowserConversionEvent.mockRejectedValueOnce(new Error('insert failed'));
			const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
			await expect(
				ingestTrackingEvent({
					request: makeRequest('/demos/xv'),
					deployEnvironment: 'production',
					payload: clickPayload(true),
				}),
			).resolves.toEqual({ accepted: true, eventId: clickEventId });
			expect(consoleError).toHaveBeenCalledWith(
				'[tracking] Failed to queue the Meta server event:',
				expect.objectContaining({ code: 'Error' }),
			);
		});
	});

	it('ignores events on excluded real invitation routes', async () => {
		const result = await ingestTrackingEvent({
			request: makeRequest(),
			deployEnvironment: 'production',
			payload: {
				sessionId: '11111111-1111-4111-8111-111111111111',
				visitorId: 'visitor_123456',
				eventName: 'page_viewed',
				routePath: '/xv/valentina-hernandez',
				routeClass: 'real_invitation',
				eventProperties: {},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(result).toEqual({ accepted: false, reason: 'route_not_allowed' });
		expect(mockUpsertVisitorSession).not.toHaveBeenCalled();
		expect(mockInsertTrackingEvent).not.toHaveBeenCalled();
		expect(mockCreateLeadFromTrackingEvent).not.toHaveBeenCalled();
	});

	it('rejects PII-like event properties', async () => {
		await expect(
			ingestTrackingEvent({
				request: makeRequest(),
				deployEnvironment: 'production',
				payload: {
					sessionId: '11111111-1111-4111-8111-111111111111',
					visitorId: 'visitor_123456',
					eventName: 'cta_clicked',
					routePath: '/',
					routeClass: 'commercial',
					eventProperties: { email: 'client@example.com' },
					consentSnapshot: { necessary: true, analytics: true, marketing: false },
				},
			}),
		).rejects.toThrow('Tracking event contains unsafe properties.');
		expect(mockInsertTrackingEvent).not.toHaveBeenCalled();
		expect(mockCreateLeadFromTrackingEvent).not.toHaveBeenCalled();
	});

	it.each(INTERNAL_TRACKING_EVENT_NAMES)(
		'rejects the server-owned %s event before persistence',
		async (eventName) => {
			await expect(
				ingestTrackingEvent({
					request: makeRequest(),
					deployEnvironment: 'production',
					payload: {
						sessionId: '11111111-1111-4111-8111-111111111111',
						visitorId: 'visitor_123456',
						eventName,
						routePath: '/',
						routeClass: 'commercial',
						eventProperties: {},
						consentSnapshot: { necessary: true, analytics: true, marketing: false },
					},
				}),
			).rejects.toThrow('Tracking event payload is invalid.');

			expect(mockUpsertVisitorSession).not.toHaveBeenCalled();
			expect(mockInsertTrackingEvent).not.toHaveBeenCalled();
		},
	);

	describe('automated traffic', () => {
		const commercialPayload = {
			sessionId: '11111111-1111-4111-8111-111111111111',
			visitorId: 'visitor_123456',
			eventName: 'page_viewed',
			routePath: '/',
			routeClass: 'commercial',
			eventProperties: {},
			consentSnapshot: { necessary: true, analytics: true, marketing: true },
		};

		it.each([
			[
				'Googlebot',
				'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
			],
			['an empty user agent', ''],
			['the WhatsApp link-preview fetcher', 'WhatsApp/2.23.20.0'],
		])('drops %s before any write', async (_label, userAgent) => {
			const result = await ingestTrackingEvent({
				request: makeRequest('/', userAgent),
				deployEnvironment: 'production',
				payload: commercialPayload,
			});

			expect(result).toEqual({ accepted: false, reason: 'automated_traffic' });
			expect(mockUpsertVisitorSession).not.toHaveBeenCalled();
			expect(mockInsertTrackingEvent).not.toHaveBeenCalled();
			expect(mockCreateLeadFromTrackingEvent).not.toHaveBeenCalled();
		});

		it('accepts a regular iPhone browser', async () => {
			const result = await ingestTrackingEvent({
				request: makeRequest(
					'/',
					'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
				),
				deployEnvironment: 'production',
				payload: commercialPayload,
			});

			expect(result).toEqual({ accepted: true, eventId: 'event-id' });
			expect(mockUpsertVisitorSession).toHaveBeenCalledTimes(1);
			expect(mockInsertTrackingEvent).toHaveBeenCalledTimes(1);
		});
	});

	describe('WhatsApp lead auto-creation', () => {
		it('auto-creates a lead when whatsapp_contact_clicked carries a lead_code', async () => {
			mockInsertTrackingEvent.mockResolvedValue({
				id: 'whatsapp-event-id',
				eventName: 'whatsapp_contact_clicked',
			});

			const result = await ingestTrackingEvent({
				request: makeRequest(),
				deployEnvironment: 'production',
				payload: {
					sessionId: '44444444-4444-4444-8444-444444444444',
					visitorId: 'visitor_wa_user',
					eventName: 'whatsapp_contact_clicked',
					routePath: '/',
					routeClass: 'commercial',
					eventProperties: {
						cta_id: 'contact_whatsapp',
						lead_code: 'CM-WHATSAPP01',
					},
					source: 'facebook',
					medium: 'paid',
					campaign: 'summer_campaign',
					consentSnapshot: { necessary: true, analytics: true, marketing: false },
				},
			});

			expect(result).toEqual({ accepted: true, eventId: 'whatsapp-event-id' });
			expect(mockCreateLeadFromTrackingEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					leadCode: 'CM-WHATSAPP01',
					sessionId: '44444444-4444-4444-8444-444444444444',
					sourceEventId: 'whatsapp-event-id',
					channel: 'whatsapp',
					visitorId: 'visitor_wa_user',
					utmSource: 'facebook',
					utmMedium: 'paid',
					utmCampaign: 'summer_campaign',
				}),
			);
		});

		it.each([
			['accepts ads', { necessary: true, analytics: true, marketing: true }, true],
			['rejects ads', { necessary: true, analytics: true, marketing: false }, false],
			['gives no ads answer', { necessary: true, analytics: true }, false],
		])(
			'stores the real answer of a visitor who %s',
			async (_case, consentSnapshot, expected) => {
				mockInsertTrackingEvent.mockResolvedValue({
					id: 'whatsapp-event-id',
					eventName: 'whatsapp_contact_clicked',
				});

				await ingestTrackingEvent({
					request: makeRequest(),
					deployEnvironment: 'production',
					payload: {
						sessionId: '44444444-4444-4444-8444-444444444444',
						visitorId: 'visitor_wa_user',
						eventName: 'whatsapp_contact_clicked',
						routePath: '/',
						routeClass: 'commercial',
						eventProperties: { lead_code: 'CM-WHATSAPP01' },
						consentSnapshot,
					},
				});

				expect(mockCreateLeadFromTrackingEvent).toHaveBeenCalledWith(
					expect.objectContaining({ consentMarketing: expected }),
				);
			},
		);

		it('does not auto-create a lead for non-WhatsApp events even with lead_code', async () => {
			await ingestTrackingEvent({
				request: makeRequest(),
				deployEnvironment: 'production',
				payload: {
					sessionId: '55555555-5555-4555-8555-555555555555',
					visitorId: 'visitor_cta_user',
					eventName: 'cta_clicked',
					routePath: '/',
					routeClass: 'commercial',
					eventProperties: {
						cta_id: 'hero_email',
						lead_code: 'CM-EMAIL01',
					},
					consentSnapshot: { necessary: true, analytics: true, marketing: false },
				},
			});

			expect(mockCreateLeadFromTrackingEvent).not.toHaveBeenCalled();
		});

		it('does not auto-create a lead when whatsapp_contact_clicked has no lead_code', async () => {
			mockInsertTrackingEvent.mockResolvedValue({
				id: 'wa-event-no-code',
				eventName: 'whatsapp_contact_clicked',
			});

			await ingestTrackingEvent({
				request: makeRequest(),
				deployEnvironment: 'production',
				payload: {
					sessionId: '66666666-6666-4666-8666-666666666666',
					visitorId: 'visitor_wa_no_code',
					eventName: 'whatsapp_contact_clicked',
					routePath: '/',
					routeClass: 'commercial',
					eventProperties: {
						cta_id: 'contact_whatsapp',
					},
					consentSnapshot: { necessary: true, analytics: true, marketing: false },
				},
			});

			expect(mockCreateLeadFromTrackingEvent).not.toHaveBeenCalled();
		});

		it('copies sanitized Meta attribution into auto-created WhatsApp leads', async () => {
			mockInsertTrackingEvent.mockResolvedValue({
				id: 'whatsapp-event-id',
				eventName: 'whatsapp_contact_clicked',
			});

			await ingestTrackingEvent({
				request: makeRequest(),
				deployEnvironment: 'production',
				payload: {
					sessionId: '99999999-9999-4999-8999-999999999999',
					visitorId: 'visitor_wa_meta_user',
					eventName: 'whatsapp_contact_clicked',
					routePath: '/',
					routeClass: 'commercial',
					metaAttribution: {
						fbp: 'fb.1.1710000000000.1234567890',
						fbc: 'fb.1.1710000000000.Click-123',
						fbclid: 'Click-123',
					},
					eventProperties: {
						cta_id: 'contact_whatsapp',
						lead_code: 'CM-WHMETA1',
					},
					consentSnapshot: { necessary: true, analytics: true, marketing: true },
				},
			});

			expect(mockCreateLeadFromTrackingEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					leadCode: 'CM-WHMETA1',
					metaAttribution: {
						fbp: 'fb.1.1710000000000.1234567890',
						fbc: 'fb.1.1710000000000.Click-123',
						fbclid: 'Click-123',
					},
				}),
			);
		});
	});
});

/* ================================================================
 * Attribution referrer [T3, T4b]
 *
 * - [T3] The landing_path/referrer sent to upsertVisitorSession comes from
 *        the payload (client-sent document.referrer), not from the HTTP
 *        request Referer header on the API call.
 * - [T4b] request.headers.get("referer") is NOT used as the referrer.
 * ================================================================ */

describe('Attribution referrer from payload, not request Referer header [T3, T4b]', () => {
	function makeRequestWithReferer(referer: string, path = '/'): Request {
		return new Request(`https://www.celebra-me.com${path}`, {
			headers: { cookie: '', referer, 'user-agent': BROWSER_USER_AGENT },
		});
	}

	beforeEach(() => {
		jest.clearAllMocks();
		mockUpsertVisitorSession.mockResolvedValue(undefined);
		mockInsertTrackingEvent.mockResolvedValue({
			id: 'event-id',
			eventName: 'page_viewed',
		});
	});

	it('[T3] referrer from payload is passed to upsertVisitorSession', async () => {
		await ingestTrackingEvent({
			request: makeRequestWithReferer(
				'https://api-call-self-ref.celebra-me.com/api/tracking/events',
			),
			deployEnvironment: 'production',
			payload: {
				sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
				visitorId: 'visitor_ref_test',
				eventName: 'page_viewed',
				routePath: '/',
				routeClass: 'commercial',
				// Browser-captured document.referrer: the real external source.
				referrer: 'https://www.facebook.com/',
				eventProperties: {},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(mockUpsertVisitorSession).toHaveBeenCalledWith(
			expect.objectContaining({
				referrer: 'https://www.facebook.com/',
			}),
		);
	});

	it('[T4b] request HTTP Referer header is NOT used as the referrer', async () => {
		await ingestTrackingEvent({
			// The HTTP Referer on the POST is typically the page itself, not the external source.
			request: makeRequestWithReferer('https://www.celebra-me.com/'),
			deployEnvironment: 'production',
			payload: {
				sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
				visitorId: 'visitor_noref_test',
				eventName: 'page_viewed',
				routePath: '/',
				routeClass: 'commercial',
				// No referrer in payload (second+ event in session).
				eventProperties: {},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		// The session upsert should receive undefined for referrer,
		// NOT the HTTP Referer header value 'https://www.celebra-me.com/'.
		expect(mockUpsertVisitorSession).toHaveBeenCalledWith(
			expect.objectContaining({
				referrer: undefined,
			}),
		);
	});

	it('[T3b] utmContent and utmTerm from payload are forwarded to upsertVisitorSession', async () => {
		await ingestTrackingEvent({
			request: makeRequestWithReferer(''),
			deployEnvironment: 'production',
			payload: {
				sessionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
				visitorId: 'visitor_utm_ext',
				eventName: 'page_viewed',
				routePath: '/',
				routeClass: 'commercial',
				utmContent: 'banner-hero',
				utmTerm: 'invitacion digital',
				eventProperties: {},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(mockUpsertVisitorSession).toHaveBeenCalledWith(
			expect.objectContaining({
				utmContent: 'banner-hero',
				utmTerm: 'invitacion digital',
			}),
		);
	});
	it('shortens attribution text that an ad macro made too long instead of losing the event', async () => {
		const result = await ingestTrackingEvent({
			request: makeRequestWithReferer(''),
			deployEnvironment: 'production',
			payload: {
				sessionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
				visitorId: 'visitor_utm_long',
				eventName: 'page_viewed',
				routePath: '/',
				routeClass: 'commercial',
				source: 's'.repeat(121),
				medium: ' paid ',
				// The emoji straddles the limit: it is kept whole, never as half a surrogate pair.
				campaign: `${'c'.repeat(179)}🎉tail`,
				utmContent: 'x'.repeat(400),
				utmTerm: 't'.repeat(181),
				referrer: `https://l.facebook.com/?u=${'r'.repeat(600)}`,
				eventProperties: {},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(result.accepted).toBe(true);
		const session = mockUpsertVisitorSession.mock.calls[0]?.[0];
		expect(session).toMatchObject({
			utmSource: 's'.repeat(120),
			utmMedium: 'paid',
			utmCampaign: `${'c'.repeat(179)}🎉`,
			utmContent: 'x'.repeat(180),
			utmTerm: 't'.repeat(180),
		});
		expect(session?.referrer).toHaveLength(500);
	});
	it('stores the event without the UTMs whose ad macro was never expanded', async () => {
		const result = await ingestTrackingEvent({
			request: makeRequestWithReferer(''),
			deployEnvironment: 'production',
			payload: {
				sessionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
				visitorId: 'visitor_utm_macro',
				eventName: 'page_viewed',
				routePath: '/',
				routeClass: 'commercial',
				source: 'facebook',
				campaign: 'xv_{{campaign.name}}',
				utmContent: '{{ad.id}}',
				eventProperties: {},
				consentSnapshot: { necessary: true, analytics: true, marketing: false },
			},
		});

		expect(result.accepted).toBe(true);
		const session = mockUpsertVisitorSession.mock.calls[0]?.[0];
		expect(session?.utmSource).toBe('facebook');
		expect(session?.utmCampaign).toBeFalsy();
		expect(session?.utmContent).toBeFalsy();
		expect(JSON.stringify(mockInsertTrackingEvent.mock.calls)).not.toContain('{{');
	});
	it('stores an envelope opening without queueing a Meta event', async () => {
		const result = await ingestTrackingEvent({
			request: makeRequestWithReferer(''),
			deployEnvironment: 'production',
			payload: {
				sessionId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
				visitorId: 'visitor_envelope',
				eventName: 'envelope_opened',
				routePath: '/xv/demo-xv-celestial-blue',
				routeClass: 'demo',
				eventProperties: { demo_slug: 'demo-xv-celestial-blue', is_demo: true },
				consentSnapshot: { necessary: true, analytics: true, marketing: true },
			},
		});

		expect(result.accepted).toBe(true);
		expect(mockInsertTrackingEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: 'envelope_opened',
				eventProperties: { demo_slug: 'demo-xv-celestial-blue', is_demo: true },
			}),
		);
		expect(mockEnqueueBrowserConversionEvent).not.toHaveBeenCalled();
	});
	const openingPayload = {
		sessionId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
		visitorId: 'visitor_envelope',
		eventName: 'envelope_opened',
		routePath: '/xv/demo-xv-celestial-blue',
		routeClass: 'demo',
		eventProperties: { demo_slug: 'demo-xv-celestial-blue' },
		consentSnapshot: { necessary: true, analytics: true, marketing: true },
	};
	const requestWith = (headers: Record<string, string>) =>
		new Request('https://www.celebra-me.com/api/tracking/events', {
			headers: { 'user-agent': BROWSER_USER_AGENT, ...headers },
		});

	it.each([
		['our own device', requestWith({ cookie: 'cm_ignore_tracking=true' }), {}],
		['a bot', requestWith({ 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), {}],
		[
			'a headless browser',
			requestWith({ 'user-agent': 'Mozilla/5.0 HeadlessChrome/140.0' }),
			{},
		],
		[
			'a visitor without consent',
			requestWith({}),
			{ consentSnapshot: { necessary: true, analytics: false, marketing: false } },
		],
		['a real invitation', requestWith({}), { routePath: '/xv/ana-sofia' }],
		['a personal guest link', requestWith({}), { routePath: '/i/abc123' }],
	])('stores no envelope opening from %s', async (_case, request, overrides) => {
		const result = await ingestTrackingEvent({
			request,
			deployEnvironment: 'production',
			payload: { ...openingPayload, ...overrides },
		});

		expect(result.accepted).toBe(false);
		expect(mockInsertTrackingEvent).not.toHaveBeenCalled();
		expect(mockUpsertVisitorSession).not.toHaveBeenCalled();
		expect(mockEnqueueBrowserConversionEvent).not.toHaveBeenCalled();
	});
});
