/** The views of `/dashboard/commercial`. Each one has its own link and loads only its own data. */
export const COMMERCIAL_VIEWS = [
	{ id: 'ventas', label: 'Ventas' },
	{ id: 'numeros', label: 'Números' },
	{ id: 'demos', label: 'Demos' },
	{ id: 'tecnico', label: 'Técnico' },
] as const;

export type CommercialViewId = (typeof COMMERCIAL_VIEWS)[number]['id'];

const DEFAULT_VIEW: CommercialViewId = 'ventas';

export const commercialViewPath = (view: CommercialViewId): string =>
	`/dashboard/commercial?vista=${view}`;

/**
 * An address without `vista` was saved before the views had one: the folio search lives in
 * «Ventas» and the only thing that took a number of days was the demo report.
 */
export function resolveCommercialView(params: URLSearchParams): CommercialViewId {
	const asked = params.get('vista');
	const view = COMMERCIAL_VIEWS.find(({ id }) => id === asked);
	if (view) return view.id;
	return params.has('days') && !params.has('folio') ? 'demos' : DEFAULT_VIEW;
}
