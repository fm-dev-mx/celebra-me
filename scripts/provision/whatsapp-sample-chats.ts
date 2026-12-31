/**
 * Made-up WhatsApp chats for the hosted Preview, so the inbox can be checked without a phone.
 * Every run replaces the same three chats with times counted from now, so the reply windows are
 * always open, about to end and closed. Production is rejected.
 */
import { sha256Hex } from '../shared/hash.ts';
import { runPsql, sqlLiteral } from '../db/db-workflow-lib.ts';
import { redactDbUrl } from '../db/db-target-config.ts';
import { buildWhatsAppMediaObjectKey } from '../../src/lib/whatsapp/media-storage.ts';
import { resolvePreviewOnlyDbUrl } from './preview-db-target.ts';
import { verifyPreviewWriteAuthorization } from './preview-write-auth.ts';

export const SAMPLE_CHATS_SCOPE = { slug: 'whatsapp-inbox', operation: 'sample-chats' } as const;

/** A file of the private bucket that a sample message shows. */
export interface SampleFile {
	bytes: Buffer;
	mimeType: string;
}
export interface SampleFiles {
	photo?: SampleFile;
	audio?: SampleFile;
	video?: SampleFile;
}

const conversationId = (number: number) => `d5000000-0000-4000-8000-00000000000${number}`;
export const SAMPLE_CHAT_IDS = [1, 2, 3].map(conversationId);
const userId = (number: number) => `sample-inbox-${number}`;

interface SampleMessage {
	minutesAgo: number;
	type?: string;
	body?: string;
	content?: Record<string, unknown>;
	/** Present in a reply from the panel. */
	status?: 'delivered' | 'read' | 'failed';
}

function attachment(type: 'image' | 'audio' | 'video', file: SampleFile | undefined, chat = 1) {
	const mediaId = `sample-${type}`;
	const objectKey =
		file &&
		buildWhatsAppMediaObjectKey({
			conversationId: conversationId(chat),
			mediaId,
			sha256: sha256Hex(file.bytes),
			mimeType: file.mimeType,
		});
	return {
		objectKey,
		content: {
			[type]: { id: mediaId },
			...(objectKey && { stored_media: { object_key: objectKey } }),
		},
	};
}

/** The SQL that replaces the sample chats, and the bucket keys their files must have. */
export function buildSampleChats(files: SampleFiles = {}): { sql: string; objectKeys: string[] } {
	const photo = attachment('image', files.photo);
	const audio = attachment('audio', files.audio);
	const video = attachment('video', files.video, 2);
	const chats: Array<{ name: string; unread: number; messages: SampleMessage[] }> = [
		{
			name: 'Ana López (ejemplo)',
			unread: 3,
			messages: [
				{ minutesAgo: 1440, body: 'Hola, Ana. Con gusto le ayudamos.', status: 'read' },
				{
					minutesAgo: 40,
					body: '¿Me pueden dar informes?\nEs para el 14 de marzo.',
					// The ad that brought her, as Meta sends it with the first message.
					content: {
						referral: {
							source_type: 'ad',
							source_url: 'https://www.celebra-me.com/xv',
							headline: 'XV años: invitación con pase QR',
						},
					},
				},
				{
					minutesAgo: 35,
					type: 'image',
					body: 'Este es el vestido',
					content: photo.content,
				},
				{ minutesAgo: 30, type: 'audio', content: audio.content },
			],
		},
		{
			name: 'Luis Ortega (ejemplo)',
			unread: 0,
			messages: [
				{
					minutesAgo: 1366,
					type: 'location',
					content: {
						location: {
							name: 'Salón Las Palmas',
							latitude: 28.6353,
							longitude: -106.0889,
						},
					},
				},
				{ minutesAgo: 1365, type: 'video', content: video.content },
				{
					minutesAgo: 1364,
					type: 'document',
					content: { document: { id: 'sample-document', filename: 'Lista.pdf' } },
				},
				{ minutesAgo: 1360, body: 'Le comparto el enlace', status: 'failed' },
				{
					minutesAgo: 1355,
					body: 'Con gusto le mando el catálogo de demos',
					status: 'delivered',
				},
				{
					minutesAgo: 1353,
					body: '¿Ese catálogo trae las de XV?',
					// Answers the catalog message, the fifth of this chat.
					content: { context: { id: 'sample-inbox-2-5' } },
				},
			],
		},
		{
			name: 'Sofía Martínez de la Garza y Villarreal (ejemplo)',
			unread: 0,
			// Two pages of the thread.
			messages: Array.from({ length: 60 }, (_, index) => ({
				minutesAgo: 3000 + (60 - index) * 45,
				body: `Mensaje ${index + 1}`,
			})),
		},
	];

	const ago = (minutes: number) => `now() - interval '${minutes} minutes'`;
	const userIds = chats.map((_, index) => sqlLiteral(userId(index + 1))).join(', ');
	const statements = chats.flatMap(({ name, unread, messages }, index) => {
		const number = index + 1;
		const id = sqlLiteral(conversationId(number));
		const last = messages.at(-1)!.minutesAgo;
		const lastInbound = Math.min(
			...messages.filter(({ status }) => !status).map(({ minutesAgo }) => minutesAgo),
		);
		return [
			`insert into public.whatsapp_conversations
				(id, user_id, phone_e164, profile_name, last_message_at, last_inbound_at, unread_count)
			values (${id}, ${sqlLiteral(userId(number))}, '+52614000000${number}',
				${sqlLiteral(name)}, ${ago(last)}, ${ago(lastInbound)}, ${unread});`,
			...messages.map(({ minutesAgo, type = 'text', body, content, status }, position) => {
				const wamid = sqlLiteral(`sample-inbox-${number}-${position + 1}`);
				const seen = !status && position < messages.length - unread;
				return `insert into public.whatsapp_messages
					(conversation_id, wamid, direction, message_type, body, content, sent_at, seen_at)
				values (${id}, ${wamid}, '${status ? 'outbound' : 'inbound'}', '${type}',
					${body ? sqlLiteral(body) : 'null'},
					${sqlLiteral(JSON.stringify(content ?? {}))}::jsonb,
					${ago(minutesAgo)}, ${seen ? 'now()' : 'null'});${
						status
							? `
				insert into public.whatsapp_message_statuses (wamid, status, user_id, occurred_at)
				values (${wamid}, '${status}', ${sqlLiteral(userId(number))}, ${ago(minutesAgo)});`
							: ''
					}`;
			}),
		];
	});

	return {
		sql: `begin;
			delete from public.whatsapp_message_statuses where user_id in (${userIds});
			delete from public.whatsapp_conversations where user_id in (${userIds});
			${statements.join('\n')}
			commit;`,
		objectKeys: [photo.objectKey, audio.objectKey, video.objectKey].filter(
			(key) => key !== undefined,
		),
	};
}

/** Writes the sample chats to Preview with `apply`; otherwise only checks target and files. */
export function writeSampleChats(options: {
	apply: boolean;
	isInteractive: boolean;
	files?: SampleFiles;
	env?: NodeJS.ProcessEnv;
}): { target: string; objectKeys: string[] } {
	const dbUrl = resolvePreviewOnlyDbUrl(
		{ errorPrefix: 'WHATSAPP_SAMPLE_CHATS', purpose: 'write the sample WhatsApp chats' },
		options.env ?? process.env,
	);
	verifyPreviewWriteAuthorization({
		...SAMPLE_CHATS_SCOPE,
		targets: ['preview'],
		apply: options.apply,
		isInteractive: options.isInteractive,
	});
	const { sql, objectKeys } = buildSampleChats(options.files);
	if (options.apply) runPsql(sql, dbUrl);
	return { target: redactDbUrl(dbUrl), objectKeys };
}
