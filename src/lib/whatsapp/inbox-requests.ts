import { z } from 'zod';
import { REPLY_MAX_LENGTH, type InboxReplyInput } from '@/lib/whatsapp/inbox-view';

/** What the inbox routes accept. Apart from `inbox-view.ts` so the browser does not load zod. */
export const InboxReplySchema: z.ZodType<InboxReplyInput> = z.object({
	chatId: z.uuid(),
	text: z.string().trim().min(1).max(REPLY_MAX_LENGTH),
	/** The same for every attempt to send one reply, so it is sent once. */
	requestId: z.uuid(),
});

export const InboxReadSchema = z.object({
	chatId: z.uuid(),
	through: z.iso.datetime({ offset: true }),
});
export const InboxClientSchema = z.object({ chatId: z.uuid() });
