import { createHash } from 'node:crypto';
import {
	normalizeWhatsAppMediaMimeType,
	readWhatsAppCloudConfig,
	WHATSAPP_GRAPH_API_VERSION,
	WHATSAPP_MAX_TEXT_LENGTH,
	WhatsAppCloudClient,
	WhatsAppCloudError,
} from '@/lib/whatsapp/cloud-client';

const SECRET_TOKEN = 'EAAG-super-secret-whatsapp-token-12345';
const PHONE_NUMBER_ID = '106540352242922';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', ...headers },
	});
}

function sha256(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex');
}

describe('WhatsAppCloudClient', () => {
	it('reads runtime configuration from environment variables', () => {
		const prevToken = process.env.WHATSAPP_ACCESS_TOKEN;
		const prevPhone = process.env.WHATSAPP_PHONE_NUMBER_ID;
		try {
			process.env.WHATSAPP_ACCESS_TOKEN = ` ${SECRET_TOKEN} `;
			process.env.WHATSAPP_PHONE_NUMBER_ID = ` ${PHONE_NUMBER_ID} `;
			expect(readWhatsAppCloudConfig()).toEqual({
				accessToken: SECRET_TOKEN,
				phoneNumberId: PHONE_NUMBER_ID,
			});
		} finally {
			if (prevToken === undefined) delete process.env.WHATSAPP_ACCESS_TOKEN;
			else process.env.WHATSAPP_ACCESS_TOKEN = prevToken;
			if (prevPhone === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID;
			else process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhone;
		}
	});

	it('normalizes MIME types by stripping codec parameters', () => {
		expect(normalizeWhatsAppMediaMimeType('audio/ogg; codecs=opus')).toBe('audio/ogg');
		expect(normalizeWhatsAppMediaMimeType(' IMAGE/JPEG ')).toBe('image/jpeg');
		expect(normalizeWhatsAppMediaMimeType('')).toBeUndefined();
		expect(normalizeWhatsAppMediaMimeType(null)).toBeUndefined();
	});

	it.each([
		{ accessToken: '', phoneNumberId: PHONE_NUMBER_ID },
		{ accessToken: 'has space', phoneNumberId: PHONE_NUMBER_ID },
		{ accessToken: SECRET_TOKEN, phoneNumberId: 'not-numeric' },
		{ accessToken: SECRET_TOKEN, phoneNumberId: PHONE_NUMBER_ID, timeoutMs: 0 },
		{ accessToken: SECRET_TOKEN, phoneNumberId: PHONE_NUMBER_ID, maxMediaBytes: 0 },
	])('rejects invalid client configuration: %o', (options) => {
		expect(() => new WhatsAppCloudClient(options)).toThrow(WhatsAppCloudError);
		try {
			new WhatsAppCloudClient(options);
		} catch (error) {
			expect(error).toMatchObject({ kind: 'configuration' });
		}
	});

	it('sends a free-form text message and returns the wamid', async () => {
		const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async () =>
			jsonResponse({
				messaging_product: 'whatsapp',
				messages: [{ id: 'wamid.HBgNNTI1NTAwMDAwMTAx' }],
			}),
		);
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
		});

		await expect(
			client.sendTextMessage({ to: '+525500000101', body: '  Hola Ana  ' }),
		).resolves.toEqual({ wamid: 'wamid.HBgNNTI1NTAwMDAwMTAx' });

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(url).toBe(
			`https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/${PHONE_NUMBER_ID}/messages`,
		);
		expect(init).toMatchObject({
			method: 'POST',
			redirect: 'manual',
			cache: 'no-store',
			headers: {
				Authorization: `Bearer ${SECRET_TOKEN}`,
				'Content-Type': 'application/json',
			},
		});
		expect(JSON.parse(String(init?.body))).toEqual({
			messaging_product: 'whatsapp',
			recipient_type: 'individual',
			to: '525500000101',
			type: 'text',
			text: { preview_url: false, body: 'Hola Ana' },
		});
	});

	it('addresses a person without a phone with `recipient` instead of `to`', async () => {
		const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async () =>
			jsonResponse({ messages: [{ id: 'wamid.out' }] }),
		);
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
		});
		await client.sendTextMessage({ to: 'US.13491208655302741918', body: 'Hola' });
		const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
		expect(body).toMatchObject({
			recipient_type: 'individual',
			recipient: 'US.13491208655302741918',
		});
		expect(body).not.toHaveProperty('to');
	});

	it('explains a refusal with the message of Meta before the generic error type', async () => {
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: async () =>
				jsonResponse(
					{
						error: {
							message: '(#131047) Re-engagement message',
							type: 'OAuthException',
							code: 131047,
						},
					},
					400,
				),
		});
		await expect(
			client.sendTextMessage({ to: '525500000101', body: 'Hola' }),
		).rejects.toMatchObject({ code: 131047, errorTitle: '(#131047) Re-engagement message' });
	});

	it('rejects invalid send inputs before touching the network', async () => {
		const fetchMock = jest.fn();
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
		});

		await expect(
			client.sendTextMessage({ to: '525500000101', body: '   ' }),
		).rejects.toMatchObject({
			kind: 'request',
		});
		await expect(
			client.sendTextMessage({
				to: '525500000101',
				body: 'a'.repeat(WHATSAPP_MAX_TEXT_LENGTH + 1),
			}),
		).rejects.toMatchObject({ kind: 'request' });
		await expect(client.sendTextMessage({ to: 'bad id', body: 'Hola' })).rejects.toMatchObject({
			kind: 'request',
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('never retries POST sends on 5xx and excludes secrets from Meta errors', async () => {
		const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async () =>
			jsonResponse(
				{
					error: {
						message: `Token ${SECRET_TOKEN} failed`,
						type: 'OAuthException',
						code: 131031,
						error_subcode: 2388001,
						error_user_title: 'Account locked',
					},
				},
				500,
			),
		);
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
		});

		await expect(
			client.sendTextMessage({ to: '525500000101', body: 'Hola' }),
		).rejects.toMatchObject({
			kind: 'response',
			status: 500,
			code: 131031,
			subcode: 2388001,
			errorTitle: 'Account locked',
		});
		// No retry on POST to avoid duplicate delivery.
		expect(fetchMock).toHaveBeenCalledTimes(1);

		// Also verify a token echoed in error_user_title is stripped.
		fetchMock.mockResolvedValueOnce(
			jsonResponse(
				{
					error: {
						code: 190,
						error_user_title: `Invalid token ${SECRET_TOKEN}`,
						type: 'OAuthException',
					},
				},
				401,
			),
		);
		try {
			await client.sendTextMessage({ to: '525500000101', body: 'Hola' });
			fail('expected error');
		} catch (error) {
			expect(error).toBeInstanceOf(WhatsAppCloudError);
			const cloudError = error as WhatsAppCloudError;
			expect(cloudError.message).not.toContain(SECRET_TOKEN);
			expect(cloudError.errorTitle).toBe('OAuthException');
			expect(cloudError.errorTitle).not.toContain(SECRET_TOKEN);
		}
	});

	it('classifies rate limits and timeouts cleanly', async () => {
		const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async () =>
			jsonResponse({ error: { code: 130429, error_user_title: 'Rate limit hit' } }, 429, {
				'Retry-After': '15',
			}),
		);
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
			timeoutMs: 25,
		});

		await expect(
			client.sendTextMessage({ to: '525500000101', body: 'Hola' }),
		).rejects.toMatchObject({
			kind: 'rate_limit',
			status: 429,
			code: 130429,
			retryAfterMs: 15_000,
		});

		fetchMock.mockImplementationOnce(
			(_url, init) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				}),
		);
		await expect(
			client.sendTextMessage({ to: '525500000101', body: 'Hola' }),
		).rejects.toMatchObject({ kind: 'timeout' });
	});

	it('downloads an inbound photo or voice note and verifies its SHA-256 digest', async () => {
		const audioBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]);
		const digest = sha256(audioBytes);
		const fetchMock = jest
			.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
			.mockResolvedValueOnce(
				jsonResponse({
					url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=media-1',
					mime_type: 'audio/ogg; codecs=opus',
					sha256: digest,
					file_size: audioBytes.byteLength,
				}),
			)
			.mockResolvedValueOnce(
				new Response(audioBytes, {
					status: 200,
					headers: {
						'Content-Type': 'audio/ogg',
						'Content-Length': String(audioBytes.byteLength),
					},
				}),
			);

		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
		});

		const downloaded = await client.downloadMedia('media-1');
		expect(downloaded).toEqual({
			bytes: audioBytes,
			mimeType: 'audio/ogg',
			size: audioBytes.byteLength,
			sha256: digest,
		});
		expect(fetchMock.mock.calls[0]![0]).toBe(
			`https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/media-1?phone_number_id=${PHONE_NUMBER_ID}`,
		);
		expect(fetchMock.mock.calls[1]![1]).toMatchObject({
			headers: { Authorization: `Bearer ${SECRET_TOKEN}` },
			redirect: 'manual',
		});
	});

	it('refuses untrusted media URLs, unsupported MIME types, oversized files and bad digests', async () => {
		const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
		const client = new WhatsAppCloudClient({
			accessToken: SECRET_TOKEN,
			phoneNumberId: PHONE_NUMBER_ID,
			fetchImpl: fetchMock,
			maxMediaBytes: 4,
		});

		// Untrusted host (SSRF protection)
		fetchMock.mockResolvedValueOnce(
			jsonResponse({ url: 'https://evil.example/file.jpg', mime_type: 'image/jpeg' }),
		);
		await expect(client.downloadMedia('media-ssrf')).rejects.toMatchObject({
			kind: 'response',
		});

		// Unsupported MIME type
		fetchMock.mockResolvedValueOnce(
			jsonResponse({
				url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=2',
				mime_type: 'application/pdf',
			}),
		);
		await expect(client.downloadMedia('media-pdf')).rejects.toMatchObject({
			kind: 'unsupported_media',
		});

		// Oversized declared file_size
		fetchMock.mockResolvedValueOnce(
			jsonResponse({
				url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=3',
				mime_type: 'image/jpeg',
				file_size: 100,
			}),
		);
		await expect(client.downloadMedia('media-big')).rejects.toMatchObject({
			kind: 'media_too_large',
		});

		// Oversized actual body despite missing file_size
		fetchMock
			.mockResolvedValueOnce(
				jsonResponse({
					url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=4',
					mime_type: 'image/png',
				}),
			)
			.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4, 5]), { status: 200 }));
		await expect(client.downloadMedia('media-big-body')).rejects.toMatchObject({
			kind: 'media_too_large',
		});

		// SHA-256 mismatch
		fetchMock
			.mockResolvedValueOnce(
				jsonResponse({
					url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=5',
					mime_type: 'image/webp',
					sha256: '0'.repeat(64),
				}),
			)
			.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
		await expect(client.downloadMedia('media-bad-hash')).rejects.toMatchObject({
			kind: 'response',
		});
	});
});
