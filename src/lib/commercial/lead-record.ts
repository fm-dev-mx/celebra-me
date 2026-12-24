import { z } from 'zod';

/** Sales stages of a lead record, in funnel order. */
export const LEAD_STAGES = [
	'new',
	'qualified',
	'order_confirmed',
	'order_cancelled',
	'paid_delivered',
	'lost',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
	new: 'Nuevo',
	qualified: 'Lead calificado',
	order_confirmed: 'Pedido confirmado',
	order_cancelled: 'Cancelado',
	paid_delivered: 'Pagado y entregado',
	lost: 'Perdido',
};

export function labelLeadStage(stage: string | null | undefined): string {
	return stage ? (LEAD_STAGE_LABELS[stage as LeadStage] ?? stage) : 'Sin etapa';
}

export const LEAD_LOST_REASONS = ['price', 'date', 'other_option', 'no_reply'] as const;
export type LeadLostReason = (typeof LEAD_LOST_REASONS)[number];

export const LEAD_LOST_REASON_LABELS: Record<LeadLostReason, string> = {
	price: 'Precio',
	date: 'Fecha',
	other_option: 'Otra opción',
	no_reply: 'Dejó de contestar',
};

export type { LeadRoute } from '@/lib/tracking/lead.repository';

/** Platforms the `lead_ad_codes` table accepts. */
export const LEAD_AD_PLATFORMS = ['meta', 'tiktok', 'other'] as const;

/** Column that keeps the last time each stage (other than the initial one) was entered. */
const STAGE_TIMESTAMP_COLUMNS: Record<Exclude<LeadStage, 'new'>, string> = {
	qualified: 'qualified_at',
	order_confirmed: 'order_confirmed_at',
	order_cancelled: 'order_cancelled_at',
	paid_delivered: 'paid_delivered_at',
	lost: 'lost_at',
};

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.transform((value) => value || undefined)
		.optional();

const optionalIsoDate = z
	.string()
	.trim()
	.refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Fecha inválida.')
	.transform((value) => value || undefined)
	.optional();

export const LeadStageUpdateSchema = z
	.object({
		leadId: z.uuid(),
		stage: z.enum(LEAD_STAGES),
		lostReason: z.enum(LEAD_LOST_REASONS).nullish(),
		packageValue: z.number().nonnegative().max(1_000_000).nullish(),
		/** Filled in while the chat goes on: a lead with event type and date can be qualified. */
		eventType: optionalText(40),
		eventDate: optionalIsoDate,
	})
	.refine((input) => input.stage !== 'lost' || Boolean(input.lostReason), {
		message: 'Elija el motivo de la pérdida.',
		path: ['lostReason'],
	});
export type LeadStageUpdateInput = z.output<typeof LeadStageUpdateSchema>;

/**
 * The PATCH body for a stage change. Entering a different stage stamps `stage_changed_at` and that
 * stage's own column; leaving `lost` clears the reason. The same stage only edits reason and value.
 */
export function buildLeadStageUpdate(
	currentStage: LeadStage,
	input: Pick<
		LeadStageUpdateInput,
		'stage' | 'lostReason' | 'packageValue' | 'eventType' | 'eventDate'
	>,
	now: Date = new Date(),
): Record<string, unknown> {
	const update: Record<string, unknown> = {
		lost_reason: input.stage === 'lost' ? input.lostReason : null,
	};
	if (input.packageValue !== undefined) update.package_value = input.packageValue;
	if (input.eventType) update.event_type = input.eventType;
	if (input.eventDate) update.event_date = input.eventDate;
	if (input.stage !== currentStage) {
		const at = now.toISOString();
		update.stage = input.stage;
		update.stage_changed_at = at;
		if (input.stage !== 'new') update[STAGE_TIMESTAMP_COLUMNS[input.stage]] = at;
	}
	return update;
}
