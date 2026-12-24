/** Redirects from the retired sales screens to `/dashboard/ventas`, keeping client and folio. */
import { CLIENTS_PAGE, clientHref, invitationOrderHref } from '@/lib/commercial/client-view';

const trimParam = (params: URLSearchParams, name: string): string =>
	(params.get(name) ?? '').trim();

const folioHref = (folio: string): string => `${clientHref(folio)}#origen-folio`;

function redirectVentasParams(params: URLSearchParams): string | null {
	const invitation = trimParam(params, 'invitacion');
	if (invitation && params.get('pedido') !== 'nuevo') return invitationOrderHref(invitation);
	if (trimParam(params, 'cliente')) return null;
	const folio = trimParam(params, 'folio');
	if (folio) return folioHref(folio);
	const lead = trimParam(params, 'lead');
	return lead ? clientHref(lead) : null;
}

function redirectNueva(params: URLSearchParams): string {
	const normalized = redirectVentasParams(params);
	if (normalized) return normalized;
	const query = params.toString();
	return query ? `${CLIENTS_PAGE}?${query}` : CLIENTS_PAGE;
}

function redirectFichas(params: URLSearchParams): string {
	const folio = trimParam(params, 'folio');
	if (folio) return folioHref(folio);
	const client = trimParam(params, 'cliente') || trimParam(params, 'q');
	return client ? clientHref(client) : CLIENTS_PAGE;
}

function redirectPedidos(params: URLSearchParams): string {
	const client = trimParam(params, 'cliente') || trimParam(params, 'lead');
	if (client) return clientHref(client);
	const folio = trimParam(params, 'folio');
	return folio ? folioHref(folio) : CLIENTS_PAGE;
}

function redirectCommercial(params: URLSearchParams): string | null {
	const folio = trimParam(params, 'folio');
	if (folio) return folioHref(folio);
	return params.get('vista') === 'ventas' ? CLIENTS_PAGE : null;
}

const ROUTE_REDIRECTS: Record<string, (params: URLSearchParams) => string | null> = {
	[CLIENTS_PAGE]: redirectVentasParams,
	'/dashboard/ventas/nueva': redirectNueva,
	'/dashboard/fichas': redirectFichas,
	'/dashboard/pedidos': redirectPedidos,
	'/dashboard/commercial': redirectCommercial,
};

const routeOf = (pathname: string): string => pathname.replace(/\/+$/, '') || '/';

/** Whether the address can name a client: `/dashboard/ventas` or one that redirects to it. */
export const isSalesRoute = (pathname: string): boolean =>
	Object.hasOwn(ROUTE_REDIRECTS, routeOf(pathname));

/**
 * Resolves a legacy sales or commercial URL to its canonical `/dashboard/ventas` destination.
 * Returns `null` when the URL does not need a redirect.
 */
export function redirectOldSalesRoute(pathname: string, params: URLSearchParams): string | null {
	return ROUTE_REDIRECTS[routeOf(pathname)]?.(params) ?? null;
}
