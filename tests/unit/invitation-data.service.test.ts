jest.mock('@/lib/invitation-data/repository', () => ({
	enqueueCompleteRegistration: jest.fn(),
	findInvitationDataOrder: jest.fn(),
	findInvitationDataRequestByOrderId: jest.fn(),
	findInvitationDataRequestByTokenHash: jest.fn(),
	listSubmittedInvitationData: jest.fn(),
	markInvitationDataReviewed: jest.fn(),
	saveInvitationDataAnswers: jest.fn(),
	upsertInvitationDataToken: jest.fn(),
}));

jest.mock('@/lib/commercial/meta-capi/service', () => ({
	deliverMetaConversionEvent: jest.fn(),
}));

jest.mock('@/lib/intake/storage', () => ({
	uploadToStorage: jest.fn().mockResolvedValue('ok'),
	deleteFromStorage: jest.fn().mockResolvedValue(undefined),
	getPublicUrl: jest.fn(
		(bucket: string, path: string) => `https://storage.celebra-me.com/${bucket}/${path}`,
	),
}));

import { uploadToStorage } from '@/lib/intake/storage';
import { deliverMetaConversionEvent } from '@/lib/commercial/meta-capi/service';
import {
	enqueueCompleteRegistration,
	findInvitationDataOrder,
	findInvitationDataRequestByTokenHash,
	listSubmittedInvitationData,
	markInvitationDataReviewed,
	saveInvitationDataAnswers,
	upsertInvitationDataToken,
	type InvitationDataOrder,
	type InvitationDataRequest,
} from '@/lib/invitation-data/repository';
import {
	createInvitationDataToken,
	deleteInvitationDataPhoto,
	hashInvitationDataToken,
	issueInvitationDataLink,
	isWellFormedInvitationDataToken,
	listInvitationDataInbox,
	loadInvitationDataForm,
	markInvitationDataAsReviewed,
	needsOwnerReview,
	saveInvitationDataForm,
	uploadInvitationDataPhoto,
} from '@/lib/invitation-data/service';
import { ApiError } from '@/lib/rsvp/core/errors';

const mockFindOrder = jest.mocked(findInvitationDataOrder);
const mockUpsertToken = jest.mocked(upsertInvitationDataToken);
const mockFindByToken = jest.mocked(findInvitationDataRequestByTokenHash);
const mockSave = jest.mocked(saveInvitationDataAnswers);
const mockEnqueue = jest.mocked(enqueueCompleteRegistration);
const mockDeliver = jest.mocked(deliverMetaConversionEvent);
const mockMarkReviewed = jest.mocked(markInvitationDataReviewed);
const mockListSubmitted = jest.mocked(listSubmittedInvitationData);

const NOW = new Date('2026-10-26T18:00:00.000Z');

// The fixtures expire on a fixed date, so calls without `now` must not read the real clock.
// Only `Date` is replaced; every other timer stays real.
beforeAll(() => {
	jest.useFakeTimers({
		now: NOW,
		doNotFake: [
			'hrtime',
			'nextTick',
			'performance',
			'queueMicrotask',
			'setImmediate',
			'clearImmediate',
			'setInterval',
			'clearInterval',
			'setTimeout',
			'clearTimeout',
		],
	});
});

afterAll(() => {
	jest.useRealTimers();
});
const TOKEN = 'A'.repeat(43);

const order: InvitationDataOrder = {
	id: 'order-1',
	orderNumber: 'CMO-20261026-ABC123',
	status: 'deposit_paid',
	amountPaid: 500,
	eventType: 'xv',
	customerId: 'customer-1',
	leadId: 'lead-1',
	customerName: 'Gloria Garza',
	customerPhoneE164: '+526681112233',
	lead: { eventType: 'xv', eventDate: '2026-12-12', celebrantNames: 'Andrea' },
};

function request(overrides: Partial<InvitationDataRequest> = {}): InvitationDataRequest {
	return {
		id: 'request-1',
		updatedAt: NOW.toISOString(),
		orderId: 'order-1',
		tokenIssuedAt: '2026-10-26T17:00:00.000Z',
		expiresAt: '2026-12-25T17:00:00.000Z',
		answers: {},
		status: 'sent',
		lastSavedAt: null,
		submittedAt: null,
		ownerReviewedAt: null,
		...overrides,
	};
}

function afterContext() {
	const tasks: Promise<unknown>[] = [];
	return {
		tasks,
		after: { waitUntil: (promise: Promise<unknown>) => void tasks.push(promise) },
	};
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe('invitation data tokens', () => {
	it('creates 43-character URL-safe tokens and hashes them to hex', () => {
		const token = createInvitationDataToken();
		expect(isWellFormedInvitationDataToken(token)).toBe(true);
		expect(createInvitationDataToken()).not.toBe(token);
		expect(hashInvitationDataToken(token)).toMatch(/^[a-f0-9]{64}$/u);
		expect(isWellFormedInvitationDataToken('short')).toBe(false);
		expect(isWellFormedInvitationDataToken(`${'A'.repeat(42)}/`)).toBe(false);
	});
});

describe('issueInvitationDataLink', () => {
	it('stores only the token hash and returns the link with a WhatsApp message', async () => {
		mockFindOrder.mockResolvedValue(order);
		mockUpsertToken.mockImplementation(async (input) =>
			request({ tokenIssuedAt: input.issuedAt, expiresAt: input.expiresAt }),
		);

		const link = await issueInvitationDataLink({
			orderId: 'order-1',
			origin: 'https://www.celebra-me.com',
			actorId: 'admin-1',
			now: NOW,
			token: TOKEN,
		});

		expect(mockUpsertToken).toHaveBeenCalledWith({
			orderId: 'order-1',
			tokenHash: hashInvitationDataToken(TOKEN),
			issuedAt: NOW.toISOString(),
			expiresAt: '2026-12-25T18:00:00.000Z',
			createdBy: 'admin-1',
		});
		expect(JSON.stringify(mockUpsertToken.mock.calls)).not.toContain(TOKEN);
		expect(link.url).toBe(`https://www.celebra-me.com/mi-invitacion/${TOKEN}`);
		expect(link.whatsappUrl).toMatch(/^https:\/\/wa\.me\/526681112233\?text=/u);
		expect(decodeURIComponent(link.whatsappUrl ?? '')).toContain(link.url);
		expect(decodeURIComponent(link.whatsappUrl ?? '')).toContain('¡Gracias por su anticipo!');
		expect(link.expiresAt).toBe('2026-12-25T18:00:00.000Z');
	});

	it('returns no WhatsApp link when the customer has no usable phone', async () => {
		mockFindOrder.mockResolvedValue({ ...order, customerPhoneE164: null });
		mockUpsertToken.mockResolvedValue(request());
		const link = await issueInvitationDataLink({ orderId: 'order-1', origin: 'http://x.test' });
		expect(link.whatsappUrl).toBeNull();
	});

	it('issues a link for confirmed orders without a payment and omits the anticipo thank-you', async () => {
		mockFindOrder.mockResolvedValueOnce({ ...order, status: 'confirmed', amountPaid: 0 });
		mockUpsertToken.mockResolvedValue(request());

		const link = await issueInvitationDataLink({
			orderId: 'order-1',
			origin: 'https://www.celebra-me.com',
			now: NOW,
			token: TOKEN,
		});

		expect(link.url).toBe(`https://www.celebra-me.com/mi-invitacion/${TOKEN}`);
		const decoded = decodeURIComponent(link.whatsappUrl ?? '');
		expect(decoded).toContain(link.url);
		expect(decoded).not.toMatch(/anticipo/iu);
	});

	it('refuses quoted, cancelled, lost and unknown orders', async () => {
		for (const status of ['quoted', 'cancelled', 'lost', 'draft']) {
			mockFindOrder.mockResolvedValueOnce({ ...order, status, amountPaid: 0 });
			await expect(
				issueInvitationDataLink({ orderId: 'order-1', origin: 'http://x.test' }),
			).rejects.toMatchObject({ status: 409 });
		}

		mockFindOrder.mockResolvedValueOnce(null);
		await expect(
			issueInvitationDataLink({ orderId: 'missing', origin: 'http://x.test' }),
		).rejects.toMatchObject({ status: 404 });
		expect(mockUpsertToken).not.toHaveBeenCalled();
	});
});

describe('loadInvitationDataForm', () => {
	it('prefills from the lead under the saved answers', async () => {
		mockFindByToken.mockResolvedValue({
			request: request({ answers: { celebrantNames: 'Andrea Sofía', parents: 'Gloria' } }),
			order,
		});

		const state = await loadInvitationDataForm({ token: TOKEN, now: NOW });

		expect(mockFindByToken).toHaveBeenCalledWith(hashInvitationDataToken(TOKEN));
		expect(state.answers).toEqual({
			celebrantNames: 'Andrea Sofía',
			eventDate: '2026-12-12',
			parents: 'Gloria',
		});
		expect(state.eventType).toBe('xv');
	});

	it('answers 404 for malformed or replaced tokens and 410 once expired', async () => {
		await expect(loadInvitationDataForm({ token: 'nope' })).rejects.toMatchObject({
			status: 404,
		});
		expect(mockFindByToken).not.toHaveBeenCalled();

		mockFindByToken.mockResolvedValueOnce(null);
		await expect(loadInvitationDataForm({ token: TOKEN })).rejects.toMatchObject({
			status: 404,
		});

		mockFindByToken.mockResolvedValueOnce({
			request: request({ expiresAt: '2026-10-26T17:59:59.000Z' }),
			order,
		});
		await expect(loadInvitationDataForm({ token: TOKEN, now: NOW })).rejects.toMatchObject({
			status: 410,
		});
	});
});

describe('saveInvitationDataForm', () => {
	it('autosaves a draft as in progress without notifying Meta', async () => {
		mockFindByToken.mockResolvedValue({ request: request(), order });
		mockSave.mockResolvedValue(request({ status: 'in_progress', answers: { song: 'Vals' } }));
		const { after, tasks } = afterContext();

		await saveInvitationDataForm(
			{ token: TOKEN, answers: { song: ' Vals ', parents: '' }, now: NOW },
			{ after },
		);

		expect(mockSave).toHaveBeenCalledWith({
			requestId: 'request-1',
			tokenHash: hashInvitationDataToken(TOKEN),
			answers: { song: 'Vals' },
			expectedUpdatedAt: NOW.toISOString(),
			status: 'in_progress',
			savedAt: NOW.toISOString(),
			firstSubmission: false,
			onlyIfUnsubmitted: true,
		});
		expect(tasks).toHaveLength(0);
	});

	it('rejects invalid answers and a submission without the required fields', async () => {
		mockFindByToken.mockResolvedValue({ request: request(), order });

		await expect(
			saveInvitationDataForm({ token: TOKEN, answers: { ceremonyTime: '7pm' } }),
		).rejects.toMatchObject({
			status: 400,
			details: { issues: { ceremonyTime: expect.any(String) } },
		});
		await expect(
			saveInvitationDataForm({ token: TOKEN, answers: { song: 'Vals' }, submit: true }),
		).rejects.toMatchObject({
			status: 400,
			details: {
				issues: { celebrantNames: expect.any(String), eventDate: expect.any(String) },
			},
		});
		expect(mockSave).not.toHaveBeenCalled();
	});

	it('marks the first submission and queues one CompleteRegistration after the response', async () => {
		mockFindByToken.mockResolvedValue({ request: request({ status: 'in_progress' }), order });
		mockSave.mockResolvedValue(
			request({ status: 'submitted', submittedAt: NOW.toISOString() }),
		);
		mockEnqueue.mockResolvedValue('outbox-1');
		mockDeliver.mockResolvedValue('sent');
		const { after, tasks } = afterContext();

		const state = await saveInvitationDataForm(
			{
				token: TOKEN,
				answers: { celebrantNames: 'Andrea', eventDate: '2026-12-12' },
				submit: true,
				now: NOW,
			},
			{ after },
		);
		await Promise.all(tasks);

		expect(state.status).toBe('submitted');
		expect(mockSave).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'submitted', firstSubmission: true }),
		);
		expect(mockEnqueue).toHaveBeenCalledWith({
			orderId: 'order-1',
			customerId: 'customer-1',
			leadId: 'lead-1',
		});
		expect(mockDeliver).toHaveBeenCalledWith('outbox-1');
	});

	it('keeps a received form received on later saves and re-queues Meta only on «Enviar»', async () => {
		mockFindByToken.mockResolvedValue({
			request: request({ status: 'submitted', submittedAt: '2026-10-26T17:30:00.000Z' }),
			order,
		});
		mockSave.mockResolvedValue(
			request({ status: 'submitted', submittedAt: '2026-10-26T17:30:00.000Z' }),
		);
		const { after, tasks } = afterContext();

		await saveInvitationDataForm(
			{
				token: TOKEN,
				answers: { celebrantNames: 'Andrea', eventDate: '2026-12-12' },
				submit: true,
			},
			{ after },
		);
		await saveInvitationDataForm({ token: TOKEN, answers: { song: 'Vals' } }, { after });

		expect(
			mockSave.mock.calls.map(([input]) => [
				input.status,
				input.firstSubmission,
				input.onlyIfUnsubmitted,
			]),
		).toEqual([
			['submitted', false, false],
			['submitted', false, false],
		]);
		// The re-submission retries the idempotent enqueue; the autosave does not.
		expect(tasks).toHaveLength(1);
	});

	it('saves as a later edit when another request won the first submission', async () => {
		mockFindByToken
			.mockResolvedValueOnce({ request: request(), order })
			.mockResolvedValue({ request: request({ submittedAt: NOW.toISOString() }), order });
		mockSave
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce(
				request({ status: 'submitted', submittedAt: NOW.toISOString() }),
			);
		const { after, tasks } = afterContext();

		const state = await saveInvitationDataForm(
			{
				token: TOKEN,
				answers: { celebrantNames: 'Andrea', eventDate: '2026-12-12' },
				submit: true,
			},
			{ after },
		);

		expect(state.status).toBe('submitted');
		expect(mockSave).toHaveBeenLastCalledWith(
			expect.objectContaining({ firstSubmission: false }),
		);
		expect(tasks).toHaveLength(1);
	});

	it('never rolls a concurrent submission back to in progress', async () => {
		mockFindByToken
			.mockResolvedValueOnce({ request: request({ status: 'in_progress' }), order })
			.mockResolvedValue({ request: request({ submittedAt: NOW.toISOString() }), order });
		mockSave
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce(
				request({ status: 'submitted', submittedAt: NOW.toISOString() }),
			);

		const state = await saveInvitationDataForm({ token: TOKEN, answers: { song: 'Vals' } });

		expect(
			mockSave.mock.calls.map(([input]) => [input.status, input.onlyIfUnsubmitted]),
		).toEqual([
			['in_progress', true],
			['submitted', false],
		]);
		expect(state.status).toBe('submitted');
	});

	it('fails like a replaced link when the token changed during the save', async () => {
		mockFindByToken
			.mockResolvedValueOnce({ request: request(), order })
			.mockResolvedValue(null);
		mockSave.mockResolvedValue(null);
		await expect(
			saveInvitationDataForm({ token: TOKEN, answers: { song: 'Vals' } }),
		).rejects.toBeInstanceOf(ApiError);
	});

	it('keeps the client data when Meta queueing fails', async () => {
		mockFindByToken.mockResolvedValue({ request: request(), order });
		mockSave.mockResolvedValue(
			request({ status: 'submitted', submittedAt: NOW.toISOString() }),
		);
		mockEnqueue.mockRejectedValue(new Error('constraint violation'));
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		const { after, tasks } = afterContext();

		await expect(
			saveInvitationDataForm(
				{
					token: TOKEN,
					answers: { celebrantNames: 'Andrea', eventDate: '2026-12-12' },
					submit: true,
				},
				{ after },
			),
		).resolves.toMatchObject({ status: 'submitted' });
		await Promise.all(tasks);
		expect(mockDeliver).not.toHaveBeenCalled();
		errorSpy.mockRestore();
	});
});

describe('owner review', () => {
	it('needs review until the owner reviews the latest save', () => {
		expect(
			needsOwnerReview(request({ status: 'in_progress', lastSavedAt: NOW.toISOString() })),
		).toBe(false);
		const submitted = request({
			status: 'submitted',
			submittedAt: '2026-10-26T17:00:00.000Z',
			lastSavedAt: '2026-10-26T17:00:00.000Z',
		});
		expect(needsOwnerReview(submitted)).toBe(true);
		expect(
			needsOwnerReview({ ...submitted, ownerReviewedAt: '2026-10-26T17:05:00.000Z' }),
		).toBe(false);
		expect(
			needsOwnerReview({
				...submitted,
				ownerReviewedAt: '2026-10-26T17:05:00.000Z',
				lastSavedAt: '2026-10-26T17:10:00.000Z',
			}),
		).toBe(true);
	});

	it('lists only received forms that need review', async () => {
		mockListSubmitted.mockResolvedValue([
			{
				request: request({
					status: 'submitted',
					submittedAt: '2026-10-26T17:00:00.000Z',
					lastSavedAt: '2026-10-26T17:00:00.000Z',
					answers: { celebrantNames: 'Andrea' },
				}),
				order,
			},
			{
				request: request({
					id: 'request-2',
					status: 'submitted',
					submittedAt: '2026-10-26T16:00:00.000Z',
					lastSavedAt: '2026-10-26T16:00:00.000Z',
					ownerReviewedAt: '2026-10-26T16:30:00.000Z',
				}),
				order: { ...order, id: 'order-2' },
			},
		]);

		expect(await listInvitationDataInbox()).toEqual([
			{
				orderId: 'order-1',
				orderNumber: 'CMO-20261026-ABC123',
				customerId: 'customer-1',
				customerName: 'Gloria Garza',
				customerPhoneE164: '+526681112233',
				celebrantNames: 'Andrea',
				lastSavedAt: '2026-10-26T17:00:00.000Z',
				firstReview: true,
			},
		]);
	});

	it('marks a form as reviewed, or 404 without a link', async () => {
		mockMarkReviewed.mockResolvedValueOnce(
			request({
				status: 'submitted',
				submittedAt: '2026-10-26T17:00:00.000Z',
				lastSavedAt: '2026-10-26T17:00:00.000Z',
				ownerReviewedAt: NOW.toISOString(),
			}),
		);
		await expect(markInvitationDataAsReviewed('order-1', NOW)).resolves.toMatchObject({
			needsReview: false,
		});
		mockMarkReviewed.mockResolvedValueOnce(null);
		await expect(markInvitationDataAsReviewed('order-9', NOW)).rejects.toMatchObject({
			status: 404,
		});
	});

	describe('uploadInvitationDataPhoto & deleteInvitationDataPhoto', () => {
		it('validates file presence, size and mime type', async () => {
			mockFindByToken.mockResolvedValue({
				request: request({ status: 'in_progress', answers: {} }),
				order,
			});

			const emptyBlob = { size: 0, type: 'image/jpeg' } as Blob;
			await expect(
				uploadInvitationDataPhoto({
					token: TOKEN,
					file: emptyBlob,
					fileName: 'foto.jpg',
					mimeType: 'image/jpeg',
					now: NOW,
				}),
			).rejects.toMatchObject({ status: 400, message: expect.stringContaining('archivo') });

			const oversizedBlob = { size: 11 * 1024 * 1024, type: 'image/jpeg' } as Blob;
			await expect(
				uploadInvitationDataPhoto({
					token: TOKEN,
					file: oversizedBlob,
					fileName: 'foto.jpg',
					mimeType: 'image/jpeg',
					now: NOW,
				}),
			).rejects.toMatchObject({ status: 400, message: expect.stringContaining('10 MB') });

			const invalidMimeBlob = { size: 1024, type: 'application/pdf' } as Blob;
			await expect(
				uploadInvitationDataPhoto({
					token: TOKEN,
					file: invalidMimeBlob,
					fileName: 'doc.pdf',
					mimeType: 'application/pdf',
					now: NOW,
				}),
			).rejects.toMatchObject({ status: 400, message: expect.stringContaining('formato') });
		});

		it('rejects a file declared as image/png whose bytes are HTML', async () => {
			mockFindByToken.mockResolvedValue({
				request: request({ status: 'in_progress', answers: {} }),
				order,
			});
			const fakePng = new Blob(['<!doctype html><script>alert(1)</script>'], {
				type: 'image/png',
			});

			await expect(
				uploadInvitationDataPhoto({
					token: TOKEN,
					file: fakePng,
					fileName: 'foto.png',
					mimeType: 'image/png',
					now: NOW,
				}),
			).rejects.toMatchObject({
				status: 400,
				message: expect.stringContaining('imagen válida'),
			});
			expect(uploadToStorage).not.toHaveBeenCalled();
		});

		it('enforces a maximum of 15 photos', async () => {
			const existingPhotos = Array.from({ length: 15 }, (_, i) => ({
				id: `photo-${i}`,
				url: `https://storage.celebra-me.com/photo-${i}.jpg`,
				name: `foto-${i}.jpg`,
				size: 1024,
				type: 'image/jpeg',
			}));
			mockFindByToken.mockResolvedValue({
				request: request({ status: 'in_progress', answers: { photos: existingPhotos } }),
				order,
			});

			const validBlob = { size: 1024, type: 'image/jpeg' } as Blob;
			await expect(
				uploadInvitationDataPhoto({
					token: TOKEN,
					file: validBlob,
					fileName: 'foto-16.jpg',
					mimeType: 'image/jpeg',
					now: NOW,
				}),
			).rejects.toMatchObject({ status: 400, message: expect.stringContaining('15 fotos') });
		});

		it('uploads photo to storage and saves to answers.photos', async () => {
			mockFindByToken.mockResolvedValue({
				request: request({ status: 'in_progress', answers: { celebrantNames: 'Andrea' } }),
				order,
			});
			mockSave.mockImplementation(async ({ answers }) =>
				request({ status: 'in_progress', answers }),
			);

			const validBlob = new Blob(
				[new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
				{ type: 'image/png' },
			);
			const result = await uploadInvitationDataPhoto({
				token: TOKEN,
				file: validBlob,
				fileName: 'foto-xv.png',
				mimeType: 'image/png',
				now: NOW,
			});

			expect(uploadToStorage).toHaveBeenCalledWith(
				'invitation-assets',
				expect.stringMatching(/^invitation-data\/order-1\/[a-f0-9-]+\.png$/),
				validBlob,
				'image/png',
			);
			expect(result.photo).toMatchObject({
				name: 'foto-xv.png',
				size: 12,
				type: 'image/png',
				url: expect.stringContaining(
					'https://storage.celebra-me.com/invitation-assets/invitation-data/order-1/',
				),
			});
			expect(result.answers.photos).toHaveLength(1);
			expect(result.answers.celebrantNames).toBe('Andrea');
		});

		it('deletes photo from answers.photos', async () => {
			const photo1 = {
				id: '11111111-1111-4111-8111-111111111111',
				url: 'https://storage.celebra-me.com/photo-1.jpg',
				name: 'foto-1.jpg',
				size: 1024,
				type: 'image/jpeg',
			};
			const photo2 = {
				id: 'photo-2',
				url: 'https://storage.celebra-me.com/photo-2.jpg',
				name: 'foto-2.jpg',
				size: 2048,
				type: 'image/jpeg',
			};
			mockFindByToken.mockResolvedValue({
				request: request({ status: 'in_progress', answers: { photos: [photo1, photo2] } }),
				order,
			});
			mockSave.mockImplementation(async ({ answers }) =>
				request({ status: 'in_progress', answers }),
			);

			const result = await deleteInvitationDataPhoto({
				token: TOKEN,
				photoId: photo1.id,
				now: NOW,
			});

			expect(result.success).toBe(true);
			expect(result.answers.photos).toEqual([photo2]);
		});
	});
});
