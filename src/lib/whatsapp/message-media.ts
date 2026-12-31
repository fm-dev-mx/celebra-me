import { isRecord } from '@/lib/shared/data-utils';

type WhatsAppMediaKind = 'photo' | 'audio' | 'video';

export interface WhatsAppMessageMedia {
	kind: WhatsAppMediaKind;
	/** Meta serves the file under this id for seven days. */
	mediaId: string;
	/** Private copy, once archived. */
	objectKey: string | null;
}

/** The inbox keeps photos, audios and videos. A sticker is a small photo. */
const MEDIA_KINDS: ReadonlyMap<string, WhatsAppMediaKind> = new Map([
	['image', 'photo'],
	['sticker', 'photo'],
	['audio', 'audio'],
	['video', 'video'],
]);

const nonEmpty = (value: unknown): string | null =>
	typeof value === 'string' && value.trim() ? value : null;

/** The photo, audio or video of a stored message, or null when it has none. */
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
