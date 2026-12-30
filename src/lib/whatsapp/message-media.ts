import { isRecord } from '@/lib/shared/data-utils';

export type WhatsAppMediaKind = 'photo' | 'audio';

export interface WhatsAppMessageMedia {
	kind: WhatsAppMediaKind;
	/** Meta serves the file under this id for seven days. */
	mediaId: string;
	/** Private copy, once archived. */
	objectKey: string | null;
}

/** The inbox keeps photos and audios. A sticker is a small photo. */
const MEDIA_KINDS: ReadonlyMap<string, WhatsAppMediaKind> = new Map([
	['image', 'photo'],
	['sticker', 'photo'],
	['audio', 'audio'],
]);

const nonEmpty = (value: unknown): string | null =>
	typeof value === 'string' && value.trim() ? value : null;

/** The photo or audio of a stored message, or null when it has none. */
export function readWhatsAppMessageMedia(
	messageType: string,
	content: Record<string, unknown> | undefined,
): WhatsAppMessageMedia | null {
	const kind = MEDIA_KINDS.get(messageType);
	const part = content?.[messageType];
	const mediaId = isRecord(part) ? nonEmpty(part.id) : null;
	if (!kind || !mediaId) return null;
	const stored = content?.stored_media;
	return { kind, mediaId, objectKey: isRecord(stored) ? nonEmpty(stored.object_key) : null };
}
