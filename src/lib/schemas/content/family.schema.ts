import { z } from 'zod';
import { AssetSchema, focalPointSchema } from '@/lib/schemas/content/shared.schema';
import {
	FAMILY_GODPARENTS_LAYOUTS,
	FAMILY_PRESENTATIONS,
} from '@/lib/invitation/family-presentation';
import { FAMILY_VARIANTS } from '@/lib/invitation/section-variants';

const familyMemberSchema = z.object({ name: z.string(), role: z.string().optional() });

const familyGroupSchema = z.object({
	title: z.string(),
	items: z
		.array(
			z.object({
				name: z.string(),
				role: z.string().optional(),
				deceased: z.boolean().optional(),
			}),
		)
		.min(1),
});

const familyBaseSchema = z.object({
	parents: z
		.object({
			father: z.string().optional(),
			mother: z.string().optional(),
			fatherDeceased: z.boolean().optional(),
			motherDeceased: z.boolean().optional(),
		})
		.strict()
		.optional(),
	parentsOrder: z.enum(['father-first', 'mother-first']).optional(),
	labels: z
		.object({
			sectionTitle: z.string().optional(),
			sectionSubtitle: z.string().optional(),
			spouseTitle: z.string().optional(),
			spouseRole: z.string().optional(),
			childrenTitle: z.string().optional(),
			parentsTitle: z.string().optional(),
			fatherRole: z.string().optional(),
			motherRole: z.string().optional(),
			godparentsTitle: z.string().optional(),
			sectionMessage: z.string().optional(),
		})
		.strict()
		.optional(),
	spouse: z.string().optional(),
	children: z.array(familyMemberSchema).min(1).optional(),
	godparents: z.array(familyMemberSchema).min(1).optional(),
	godparentGroups: z
		.array(
			z.object({
				honoreeName: z.string(),
				label: z.string().optional(),
				godparents: z.array(familyMemberSchema).min(1),
			}),
		)
		.min(1)
		.optional(),
	groups: z.array(familyGroupSchema).min(1).optional(),
	featuredImage: AssetSchema.optional(),
	featuredImageAlt: z.string().trim().min(1).optional(),
	presentation: z.enum(FAMILY_PRESENTATIONS).optional(),
	/** `by-role`: one label per godparent role with its names joined beneath (flat `godparents`). */
	godparentsLayout: z.enum(FAMILY_GODPARENTS_LAYOUTS).optional(),
	focalPoint: focalPointSchema.optional(),
	visible: z.boolean().optional(),
	sectionMessage: z.string().optional(),
});

const structuredFamilySchema = familyBaseSchema.extend({
	groups: z.array(familyGroupSchema).min(2).optional(),
});

export const familySchema = z
	.discriminatedUnion('variant', [
		familyBaseSchema.strict().extend({ variant: z.literal('ceremonial-family') }),
		familyBaseSchema.strict().extend({ variant: z.literal(FAMILY_VARIANTS[0]) }),
		structuredFamilySchema.strict().extend({ variant: z.literal(FAMILY_VARIANTS[1]) }),
		structuredFamilySchema.strict().extend({ variant: z.literal(FAMILY_VARIANTS[2]) }),
		structuredFamilySchema.strict().extend({ variant: z.literal('framed-groups') }),
		familyBaseSchema.strict().extend({ variant: z.literal('place-cards') }),
	])
	.superRefine((data, ctx) => {
		if (data.godparents && data.godparentGroups) {
			ctx.addIssue({
				code: 'custom',
				message: 'Use either godparents or godparentGroups, not both',
				path: ['godparentGroups'],
			});
		}
		// The picture has four cards, and each one takes a title and two lines of names.
		if (
			data.variant === 'place-cards' &&
			(data.groups?.length !== 4 ||
				data.godparents ||
				data.godparentGroups ||
				data.groups.some(({ items }) => items.length > 2 || items.some(({ role }) => role)))
		) {
			ctx.addIssue({
				code: 'custom',
				message:
					'place-cards requires exactly four groups and no other names: one card each, one or two names without role',
				path: ['groups'],
			});
		}
		if (
			data.variant === 'split-groups' ||
			data.variant === 'asymmetric-groups' ||
			data.variant === 'framed-groups'
		) {
			const hasParents = Boolean(
				data.parents && (data.parents.father || data.parents.mother),
			);
			const hasGroups = Array.isArray(data.groups) && data.groups.length >= 2;
			if (!hasParents && !hasGroups) {
				ctx.addIssue({
					code: 'custom',
					message:
						'Family section requires parents or at least two groups for split/asymmetric variants',
					path: ['groups'],
				});
			}
		}
	})
	.optional();
