import type { InvitationRenderSectionKey } from '@/lib/theme/theme-contract';
import type { ImageAsset } from '@/lib/assets/asset-registry';
import type { InvitationViewModel } from '@/lib/adapters/types';
import {
	resolveRenderPlanIntersection,
	type InvitationComposition,
	type RenderPlanIntersection,
} from '@/lib/invitation/composition-contract';

type RenderPlanMetadata = {
	intersection: RenderPlanIntersection;
};

type InterludeRenderItem = RenderPlanMetadata & {
	type: 'interlude';
	afterSection: InvitationRenderSectionKey;
	image: ImageAsset;
	alt?: string;
	height: 'screen' | 'tall' | 'medium';
	presentation?: 'bleed' | 'framed';
	focalPoint?: string;
	focalPointDesktop?: string;
	lightX?: string;
	lightY?: string;
	overlayOpacity?: string;
};

export type InvitationRenderPlanItem =
	| (RenderPlanMetadata & {
			type: 'section';
			section: keyof InvitationViewModel['sections'];
	  })
	| (RenderPlanMetadata & {
			type: 'personalized-access';
	  })
	| (RenderPlanMetadata & {
			type: 'dress-code';
	  })
	| InterludeRenderItem;

function hasRenderableSection(
	viewModel: InvitationViewModel,
	section: keyof InvitationViewModel['sections'],
): boolean {
	return Boolean(viewModel.sections[section]);
}

function appendInterludes(
	items: InvitationRenderPlanItem[],
	viewModel: InvitationViewModel,
	section: InvitationRenderSectionKey,
): void {
	for (const interlude of (viewModel.interludes ?? []).filter(
		(i) => i.afterSection === section,
	)) {
		items.push(interludeToRenderItem(interlude, viewModel.composition));
	}
}

function interludeToRenderItem(
	interlude: NonNullable<InvitationViewModel['interludes']>[number],
	composition: InvitationComposition,
): InterludeRenderItem {
	return {
		type: 'interlude',
		afterSection: interlude.afterSection,
		intersection: resolveRenderPlanIntersection(
			composition,
			`interlude-after-${interlude.afterSection}`,
		),
		image: interlude.image,
		alt: interlude.alt,
		height: interlude.height,
		presentation: interlude.presentation,
		focalPoint: interlude.focalPoint,
		focalPointDesktop: interlude.focalPointDesktop,
		lightX: interlude.lightX,
		lightY: interlude.lightY,
		overlayOpacity: interlude.overlayOpacity,
	};
}

/**
 * The dress code is always its own section. An invitation may place `dressCode` anywhere in its
 * section order; without it, the section follows the location directly. Whenever it follows the
 * location directly, it stays ahead of any interlude authored after the location.
 */
function withDressCode(viewModel: InvitationViewModel): {
	order: InvitationViewModel['sectionOrder'];
	followsLocation: boolean;
} {
	const order = viewModel.sectionOrder;
	const locationIndex = order.indexOf('location');
	const hasDressCode = Boolean(viewModel.sections.location?.indications?.length);
	if (locationIndex === -1 || !hasDressCode) {
		return { order, followsLocation: false };
	}
	if (order.includes('dressCode')) {
		return { order, followsLocation: order[locationIndex + 1] === 'dressCode' };
	}
	return {
		order: [
			...order.slice(0, locationIndex + 1),
			'dressCode',
			...order.slice(locationIndex + 1),
		],
		followsLocation: true,
	};
}

export function buildInvitationRenderPlan(
	viewModel: InvitationViewModel,
): InvitationRenderPlanItem[] {
	const items: InvitationRenderPlanItem[] = [];
	const { order, followsLocation } = withDressCode(viewModel);
	for (const section of order) {
		if (section === 'personalizedAccess') {
			items.push({
				type: 'personalized-access',
				intersection: resolveRenderPlanIntersection(
					viewModel.composition,
					'personalized-access',
				),
			});
		} else if (section === 'dressCode') {
			if (!viewModel.sections.location?.indications?.length) continue;
			items.push({
				type: 'dress-code',
				intersection: resolveRenderPlanIntersection(viewModel.composition, 'dress-code'),
			});
		} else {
			if (!hasRenderableSection(viewModel, section)) continue;
			items.push({
				type: 'section',
				section,
				intersection: resolveRenderPlanIntersection(viewModel.composition, section),
			});
		}
		if (followsLocation && section === 'location') continue;
		if (followsLocation && section === 'dressCode') {
			appendInterludes(items, viewModel, 'location');
		}
		appendInterludes(items, viewModel, section);
	}

	return items;
}
