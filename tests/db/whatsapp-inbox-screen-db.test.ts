import { resolveDbUrl } from '../../scripts/db/db-target-config.ts';
import { runCommand } from '../../scripts/db/db-workflow-lib.ts';
import {
	buildSampleChats,
	SAMPLE_CHAT_IDS,
} from '../../scripts/provision/whatsapp-sample-chats.ts';
import {
	linkInboxChatToClient,
	loadInboxChats,
	loadInboxThread,
	markInboxChatRead,
} from '../../src/lib/whatsapp/inbox.service.ts';
import { disposablePostgrestFetch } from '../helpers/disposable-postgrest-fetch.ts';

/**
 * What the WhatsApp screen reads and writes, against PostgREST. Executed only by the disposable DB
 * harness (`pnpm test:db:rsvp-contracts`); excluded from the no-DB Jest suite.
 */
const dbUrl = resolveDbUrl('disposable-test');
const harnessEnabled = process.env.CELEBRA_RSVP_DB_CONTRACTS === '1';

const ANA = 'd4000000-0000-4000-8000-000000000001';
const LUIS = 'd4000000-0000-4000-8000-000000000002';
const ANA_PHONE = '+526140002138';

describe('WhatsApp inbox screen (real DB + PostgREST)', () => {
	if (!harnessEnabled) {
		it('must run through the disposable RSVP DB contract harness', () => {
			throw new Error('Requires CELEBRA_RSVP_DB_CONTRACTS=1 (pnpm test:db:rsvp-contracts).');
		});
		return;
	}

	function runSql(sql: string): string {
		const res = runCommand(
			'psql',
			[
				'--set',
				'ON_ERROR_STOP=1',
				'--quiet',
				'--tuples-only',
				'--no-align',
				'--dbname',
				dbUrl,
			],
			{ input: sql, redact: [dbUrl], throwOnError: false },
		);
		expect(`${res.status} ${res.stderr}`.trim()).toBe('0');
		return res.stdout.trim();
	}

	const cleanUp = () =>
		runSql(`delete from public.whatsapp_conversations where id in ('${ANA}', '${LUIS}',
				${SAMPLE_CHAT_IDS.map((id) => `'${id}'`).join(', ')});
			delete from public.leads where phone_e164 = '${ANA_PHONE}';`);

	beforeAll(() => {
		cleanUp();
		// 61 messages, so the thread needs a second page. Many share the same second.
		runSql(`
			insert into public.whatsapp_conversations
				(id, user_id, phone_e164, profile_name, last_message_at, last_inbound_at, unread_count)
			values
				('${ANA}', 'inbox-ana', '${ANA_PHONE}', 'Ana', now(), now(), 61),
				('${LUIS}', 'inbox-luis', null, 'Luis', now() - interval '2 days', null, 0);
			insert into public.whatsapp_messages
				(conversation_id, wamid, direction, message_type, body, sent_at)
			select '${ANA}', 'inbox-ana-' || n, 'inbound', 'text', 'Mensaje ' || n,
				date_trunc('second', now()) - make_interval(secs => (61 - n) / 20)
			from generate_series(1, 61) as n order by n;
			insert into public.whatsapp_messages
				(conversation_id, wamid, direction, message_type, body, sent_at)
			values ('${LUIS}', 'inbox-luis-1', 'outbound', 'text', 'Hola, Luis',
				now() - interval '2 days');
			insert into public.whatsapp_message_statuses (wamid, status, user_id, occurred_at)
			values ('inbox-luis-1', 'delivered', 'inbox-luis', now() - interval '2 days');`);
	});
	afterAll(cleanUp);
	beforeEach(() => {
		global.fetch = disposablePostgrestFetch as unknown as typeof fetch;
	});

	it('lists each chat with its own last message, the most recent first', async () => {
		const { items } = await loadInboxChats(null);
		const [ana, luis] = items.filter(({ id }) => id === ANA || id === LUIS);
		expect(ana).toMatchObject({ id: ANA, name: 'Ana', preview: 'Mensaje 61', unreadCount: 61 });
		expect(luis).toMatchObject({ id: LUIS, replyUntil: null });
		expect(luis.preview).toContain('Hola, Luis');
	});

	it('pages a thread without losing or repeating a message', async () => {
		const first = await loadInboxThread(ANA, null);
		expect(first.nextCursor).not.toBeNull();
		const second = await loadInboxThread(ANA, first.nextCursor);
		expect(second.nextCursor).toBeNull();
		const texts = [...first.items, ...second.items].map(({ text }) => text);
		expect(texts).toEqual(Array.from({ length: 61 }, (_, index) => `Mensaje ${61 - index}`));
	});

	it('shows the delivery of a reply', async () => {
		const { items } = await loadInboxThread(LUIS, null);
		expect(items).toMatchObject([{ isMine: true, text: 'Hola, Luis', delivery: 'delivered' }]);
	});

	it('marks as read only what was on screen', async () => {
		const { items } = await loadInboxThread(ANA, null);
		// The tenth from the end was the last one shown.
		expect(await markInboxChatRead(ANA, items[10].storedAt)).toEqual({ unreadCount: 10 });
		expect(await markInboxChatRead(ANA, items[0].storedAt)).toEqual({ unreadCount: 0 });
	});

	it('creates one lead for a chat, however often it is asked', async () => {
		const created = await linkInboxChatToClient(ANA);
		expect(await linkInboxChatToClient(ANA)).toEqual(created);
		expect((await loadInboxThread(ANA, null)).chat.clientKey).toBe(created.clientKey);
		expect(runSql(`select count(*) from public.leads where phone_e164 = '${ANA_PHONE}';`)).toBe(
			'1',
		);
	});

	it('shows the sample chats of Preview, however often they are written', async () => {
		const { sql } = buildSampleChats();
		runSql(sql);
		runSql(sql);
		const { items } = await loadInboxChats(null);
		const samples = items.filter(({ id }) => SAMPLE_CHAT_IDS.includes(id));
		expect(samples.map(({ id }) => id)).toEqual(SAMPLE_CHAT_IDS);
		const open = samples.map(({ replyUntil }) => Date.parse(replyUntil ?? '') > Date.now());
		expect(open).toEqual([true, true, false]);
		const [ana, luis] = SAMPLE_CHAT_IDS;
		const media = (await loadInboxThread(ana, null)).items.map((item) => item.media);
		expect(media).toEqual(['audio', 'photo', null, null]);
		const thread = (await loadInboxThread(luis, null)).items;
		expect(thread.map((item) => item.delivery)).toContain('failed');
		expect(thread.map((item) => item.media)).toContain('video');
		const quote = thread.find((item) => item.quote)?.quote;
		expect(quote).toMatchObject({
			isMine: true,
			text: 'Con gusto le mando el catálogo de demos',
		});
		expect(thread.some((item) => item.id === quote?.messageId)).toBe(true);
	});
});
