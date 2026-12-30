import { RSVP_FLOWS } from '@/lib/invitation/rsvp-flow';
import { z } from 'zod';
import { rsvpResponseMessagesSchema } from '@/lib/schemas/content/shared.schema';
import { guestChildrenCapSchema, rsvpGuestCapSchema } from '@/lib/rsvp/guest-cap';
import { PERSONALIZED_ACCESS_VARIANTS, RSVP_VARIANTS } from '@/lib/invitation/section-variants';
import {
	KEEPSAKE_PASS_STYLES,
	PASS_STYLE_VARIANT,
	PERSONALIZED_ACCESS_PASS_STYLES,
} from '@/lib/invitation/personalized-access-presentation';

const rsvpLabelsSchema = z
	.object({
		name: z.string().optional(),
		guestCount: z.string().optional(),
		attendance: z.string().optional(),
		confirmButton: z.string().optional(),
		phone: z.string().optional(),
		notesLabel: z.string().optional(),
		notesPlaceholder: z.string().optional(),
		/** Line under the party size; `{count}` is the seats held for the guest. */
		guestHint: z.string().optional(),
		/** `flow: 'steps'` headings of the answer and party steps. */
		stepAttendance: z.string().optional(),
		stepDetails: z.string().optional(),
	})
	.strict();

export const rsvpSchema = z
	.object({
		variant: z.enum(RSVP_VARIANTS),
		subcopy: z.string().optional(),
		/** Copy shown instead of the default message while the RSVP is locked (no personal link). */
		lockedMessage: z.string().trim().min(1).optional(),
		title: z.string().default('¿Vienes a celebrar conmigo?'),
		guestCap: rsvpGuestCapSchema.default(1),
		/** Demo previews only: children among the guestCap passes, so the demo shows the child field. */
		demoMaxChildren: guestChildrenCapSchema.optional(),
		accessMode: z.enum(['personalized-only', 'hybrid']).default('personalized-only'),
		confirmationMessage: z
			.string()
			.default('¡Gracias por confirmar! Te esperamos con mucha emoción.'),
		confirmationMode: z.enum(['api', 'whatsapp', 'both']).default('api'),
		/** `steps` asks one question per step; see RSVP_FLOWS. */
		flow: z.enum(RSVP_FLOWS).optional(),
		/** Choosing, focusing and submitting leave the page where it is; for replies that fill one screen. */
		holdPosition: z.boolean().optional(),
		responseMessages: rsvpResponseMessagesSchema,
		whatsappConfig: z
			.object({
				phone: z.string(),
				confirmedTemplate: z.string().optional(),
				declinedTemplate: z.string().optional(),
				omitTitle: z.boolean().optional(),
			})
			.strict()
			.optional(),
		personalizedAccess: z
			.object({
				variant: z.enum(PERSONALIZED_ACCESS_VARIANTS),
				ticket: z
					.object({
						signature: z.string(),
						monogram: z.string(),
					})
					.optional(),
				title: z.string().optional(),
				subtitle: z.string().optional(),
				footerText: z.string().optional(),
				noteText: z.string().optional(),
				presentationOptions: z
					.object({
						passStyle: z.enum(PERSONALIZED_ACCESS_PASS_STYLES).optional(),
						/** The pass carries the QR the door page scans; required in new invitations. */
						checkInQr: z.boolean().optional(),
						/** Keepsake passes: show only the first N words of the celebrant's name. */
						celebrantLeadWords: z.number().int().positive().optional(),
						/** Keepsake styles that print one venue under the date: print both of them. */
						showAllVenues: z.boolean().optional(),
					})
					.strict()
					.optional(),
			})
			.strict()
			.superRefine((access, ctx) => {
				const passStyle = access.presentationOptions?.passStyle ?? 'classic';
				if (passStyle === 'classic') {
					// The keepsake markup has no classic face: it always draws one of its styles.
					if (access.variant === 'keepsake-pass') {
						ctx.addIssue({
							code: 'custom',
							path: ['presentationOptions', 'passStyle'],
							message: `variant keepsake-pass requires a passStyle of ${KEEPSAKE_PASS_STYLES.join(', ')}.`,
						});
					}
					return;
				}
				const requiredVariant = PASS_STYLE_VARIANT[passStyle];
				if (access.variant !== requiredVariant) {
					ctx.addIssue({
						code: 'custom',
						path: ['presentationOptions', 'passStyle'],
						message: `passStyle=${passStyle} requires variant ${requiredVariant}.`,
					});
				}
			}),
		labels: rsvpLabelsSchema.optional(),
		calendar: z
			.object({
				title: z.string().optional(),
				description: z.string().optional(),
				startsAt: z.string().optional(),
			})
			.strict()
			.optional(),
	})
	.strict()
	.optional();
