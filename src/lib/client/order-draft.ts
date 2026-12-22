/**
 * What was typed in the new order form, kept in the tab so an ended session does not lose it. Only
 * the fields listed here are written: whether the client paid, and how much, never are.
 */
const STORAGE_KEY = 'celebra:order-draft';

const DRAFT_FIELDS = [
	'contact',
	'customerName',
	'customerPhone',
	'customerEmail',
	'eventType',
	'packageId',
	'quotedOn',
	'chargedAmount',
	'soldAt',
	'saleSource',
	'invitationId',
	'orderStatus',
	'eventDate',
	'referralCode',
	'useCredit',
	'cancelReason',
] as const;

export type OrderDraftField = (typeof DRAFT_FIELDS)[number];

export interface OrderDraft {
	/** Who wrote it: another person can sign in on the same tab. */
	userId: string;
	/** The client the form was opened from, as the address has it. */
	client: string | null;
	/** Identifies the attempt: one whose answer was lost is found again, not recorded twice. */
	idempotencyKey: string;
	isRetroactive: boolean;
	fields: Partial<Record<OrderDraftField, string>>;
	/** Fields the person wrote; the others were filled in from the client's data. */
	edited: OrderDraftField[];
}

function pickFields(source: Partial<Record<OrderDraftField, unknown>>): OrderDraft['fields'] {
	return Object.fromEntries(
		DRAFT_FIELDS.filter((field) => typeof source[field] === 'string').map((field) => [
			field,
			source[field],
		]),
	);
}

export function saveOrderDraft(draft: OrderDraft): void {
	const { userId, client, idempotencyKey, isRetroactive, fields, edited } = draft;
	const kept: OrderDraft = {
		userId,
		client,
		idempotencyKey,
		isRetroactive,
		fields: pickFields(fields),
		edited,
	};
	try {
		window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
	} catch {
		// Without storage the form still works; only an ended session loses it.
	}
}

/** What this person left in the form opened from the same client; null when there is none. */
export function readOrderDraft(userId: string, client: string | null): OrderDraft | null {
	try {
		const draft = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
		if (draft?.userId !== userId || draft.client !== client) return null;
		if (typeof draft.idempotencyKey !== 'string') return null;
		return {
			userId,
			client,
			idempotencyKey: draft.idempotencyKey,
			isRetroactive: draft.isRetroactive === true,
			fields: pickFields(draft.fields ?? {}),
			edited: DRAFT_FIELDS.filter((field) => draft.edited?.includes(field)),
		};
	} catch {
		return null;
	}
}

export function clearOrderDraft(): void {
	try {
		window.sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// Nothing was kept.
	}
}
