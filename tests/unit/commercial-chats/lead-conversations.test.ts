/** @jest-environment node */
import {
	listLeadConversations,
	saveLeadConversation,
} from '@/lib/commercial/chats/lead-conversations.service';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { ApiError } from '@/lib/rsvp/core/errors';
import { POST } from '@/pages/api/dashboard/commercial/lead-conversations';
import { createApiContext, createMockRequest } from '../../helpers/api-mocks';

jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/server/authorization', () => ({ requireAdminMutationAccess: jest.fn() }));

const request = jest.mocked(supabaseRestRequest);
const access = jest.mocked(requireAdminMutationAccess);
const LEAD_ID = '11111111-1111-4111-8111-111111111111';
const INPUT = {
	leadId: LEAD_ID,
	channel: 'whatsapp' as const,
	firstMessageAt: '2026-12-20T16:00:00.000Z',
	lastMessageAt: '2026-12-20T18:00:00.000Z',
	lastSender: 'customer' as const,
	lastCustomerMessageAt: '2026-12-20T18:00:00.000Z',
	handoffAt: null,
	handoffReplyAt: null,
	topics: ['price' as const],
};

/** What the database does: one row per lead and channel. */
let table: Map<string, Record<string, unknown>>;

beforeEach(() => {
	jest.resetAllMocks();
	table = new Map();
	request.mockImplementation(async ({ pathWithQuery, method, body, prefer }) => {
		if (pathWithQuery.startsWith('leads?')) return [{ id: LEAD_ID }] as never;
		if (method !== 'POST') return [...table.values()] as never;
		const row = body as Record<string, unknown>;
		expect(pathWithQuery).toContain('on_conflict=lead_id,channel');
		expect(prefer).toContain('resolution=merge-duplicates');
		const key = `${row.lead_id} ${row.channel}`;
		table.set(key, { id: 'row', ...table.get(key), ...row });
		return [table.get(key)] as never;
	});
});

const post = (body: unknown) => POST(createApiContext(createMockRequest(body)) as never);

it('keeps one row when the same chat is imported twice', async () => {
	await saveLeadConversation(INPUT);
	const second = await saveLeadConversation({ ...INPUT, topics: ['price', 'demos'] });
	expect(table.size).toBe(1);
	expect(second.topics).toEqual(['price', 'demos']);
	expect(await listLeadConversations([LEAD_ID])).toHaveLength(1);
});

it('saves only dates, times and topics', async () => {
	expect((await post(INPUT)).status).toBe(201);
	expect(Object.keys([...table.values()][0]).sort()).toEqual([
		'captured_at',
		'channel',
		'first_message_at',
		'handoff_at',
		'handoff_reply_at',
		'id',
		'last_customer_message_at',
		'last_message_at',
		'last_sender',
		'lead_id',
		'topics',
	]);
});

it('refuses a body with the text of the messages', async () => {
	expect((await post({ ...INPUT, messages: ['Hola'] })).status).toBe(400);
	expect(request).not.toHaveBeenCalled();
});

it('refuses who is not an administrator', async () => {
	access.mockRejectedValue(new ApiError(403, 'forbidden', 'Sin permiso.'));
	expect((await post(INPUT)).status).toBe(403);
	expect(request).not.toHaveBeenCalled();
});

it('says when the card does not exist', async () => {
	request.mockResolvedValue([]);
	expect((await post(INPUT)).status).toBe(404);
});

it('does not ask the database for the chats of nobody', async () => {
	expect(await listLeadConversations([])).toEqual([]);
	expect(request).not.toHaveBeenCalled();
});
