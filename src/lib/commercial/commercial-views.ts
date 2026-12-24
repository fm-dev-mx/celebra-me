/** The views of `/dashboard/commercial`. Each one has its own link and loads only its own data. */
export const COMMERCIAL_VIEWS = [
	{ id: 'numeros', label: 'Números' },
	{ id: 'demos', label: 'Demos' },
	{ id: 'tecnico', label: 'Técnico' },
] as const;

/** «Técnico» has no tab: it is opened from a notice in Números or from the weekly review. */
export const COMMERCIAL_TABS = COMMERCIAL_VIEWS.filter(({ id }) => id !== 'tecnico');

export type CommercialViewId = (typeof COMMERCIAL_VIEWS)[number]['id'];

const DEFAULT_VIEW: CommercialViewId = 'numeros';

export const commercialViewPath = (view: CommercialViewId): string =>
	`/dashboard/commercial?vista=${view}`;

/**
 * An address without `vista` opens «Números», except a saved demo-report link with `?days=`.
 */
export function resolveCommercialView(params: URLSearchParams): CommercialViewId {
	const asked = params.get('vista');
	const view = COMMERCIAL_VIEWS.find(({ id }) => id === asked);
	if (view) return view.id;
	return params.has('days') ? 'demos' : DEFAULT_VIEW;
}
