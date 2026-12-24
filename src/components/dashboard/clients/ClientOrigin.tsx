import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLeadOrigin } from '@/components/dashboard/clients/clients-api';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';
import {
	LEAD_ORIGIN_WINDOW_DAYS,
	normalizeLeadCode,
	type LeadOrigin,
	type LeadOriginResult,
} from '@/lib/tracking/lead-origin';

const dateTime = new Intl.DateTimeFormat('es-MX', {
	timeZone: COMMERCIAL_TIME_ZONE,
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
});

const formatDate = (iso: string) => dateTime.format(new Date(iso));

const DEVICE_LABELS: Record<string, string> = {
	mobile: 'Celular',
	tablet: 'Tableta',
	desktop: 'Computadora',
};

const pageLabel = (path: string) => (path === '/' ? 'página principal' : path);

const referrerLabel = (referrer: string | null) => {
	if (!referrer) return 'Entrada directa o sin referencia';
	try {
		return new URL(referrer).hostname;
	} catch {
		return referrer;
	}
};

const elapsed = (from: string, to: string) => {
	const minutes = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.round(minutes / 60);
	return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} días`;
};

function OriginFacts({ origin }: { origin: LeadOrigin }) {
	return (
		<div className="lead-origin__body">
			<p className="lead-origin__code">
				{origin.leadCode} · contacto {formatDate(origin.contactAt)}
			</p>
			{!origin.hasNavigation ? (
				<p role="status">
					Sin datos de navegación: el folio se escribió a mano, la visita no aceptó la
					medición o fue una visita interna. No significa que el prospecto no haya visto
					demos.
				</p>
			) : (
				<>
					<dl className="lead-origin__facts">
						<div>
							<dt>Clic en</dt>
							<dd>
								{origin.click
									? [
											origin.click.label,
											origin.click.section,
											pageLabel(origin.click.page),
										]
											.filter(Boolean)
											.join(' · ')
									: 'Sin registro del clic'}
								{origin.click?.promoCode && (
									<span> · código {origin.click.promoCode}</span>
								)}
							</dd>
						</div>
						<div>
							<dt>Llegó desde</dt>
							<dd>
								{origin.arrival
									? [
											referrerLabel(origin.arrival.referrer),
											origin.arrival.utm,
											origin.arrival.metaAd ? 'anuncio de Meta' : null,
										]
											.filter(Boolean)
											.join(' · ')
									: 'Sin registro de la sesión'}
							</dd>
						</div>
						{origin.arrival && (
							<div>
								<dt>Página de entrada</dt>
								<dd>
									{pageLabel(origin.arrival.landingPath)}
									{origin.arrival.device &&
										` · ${DEVICE_LABELS[origin.arrival.device] ?? origin.arrival.device}`}
								</dd>
							</div>
						)}
						<div>
							<dt>Visitas</dt>
							<dd>
								{origin.visits}
								{origin.firstVisitAt &&
									` · primera visita ${elapsed(origin.firstVisitAt, origin.contactAt)} antes del contacto`}
							</dd>
						</div>
					</dl>

					<h5>Demos vistas</h5>
					{origin.demos.length > 0 ? (
						<ul className="lead-origin__list">
							{origin.demos.map((demo) => (
								<li key={demo.slug}>
									<strong>{demo.title}</strong> ×{demo.views}
									{demo.maxDepth !== null && ` · ${demo.maxDepth} % leída`}
									{` · ${formatDate(demo.lastSeenAt)}`}
									{demo.otherLinkOnly && (
										<span className="lead-origin__tag">
											abierta desde otro enlace
										</span>
									)}
								</li>
							))}
						</ul>
					) : (
						<p>
							Sin demos vistas en los {LEAD_ORIGIN_WINDOW_DAYS} días previos al
							contacto.
						</p>
					)}

					{origin.packages.length > 0 && (
						<>
							<h5>Paquetes vistos</h5>
							<ul className="lead-origin__list">
								{origin.packages.map((pkg) => (
									<li key={pkg.id}>
										<strong>{pkg.name}</strong> ×{pkg.views}
									</li>
								))}
							</ul>
						</>
					)}
				</>
			)}

			<h5>Demos compartidas por usted</h5>
			{origin.sharedDemos === null ? (
				<p role="status">
					Seguimiento manual no disponible; no se interpreta como ninguna demo compartida.
				</p>
			) : origin.sharedDemos.length > 0 ? (
				<ul className="lead-origin__list">
					{origin.sharedDemos.map((demo) => (
						<li key={`${demo.slug}-${demo.at}`}>
							<strong>{demo.title}</strong> · {formatDate(demo.at)}
						</li>
					))}
				</ul>
			) : (
				<p>Ninguna registrada.</p>
			)}
			<p className="lead-origin__note">
				Se excluyen las visitas internas. Las demos abiertas en otra pestaña se buscan hasta{' '}
				{LEAD_ORIGIN_WINDOW_DAYS} días antes del contacto; los eventos se conservan 13
				meses.
			</p>
		</div>
	);
}

function OriginLookup({ folio }: { folio: string }) {
	const [result, setResult] = useState<LeadOriginResult | null>(null);
	const [failed, setFailed] = useState(false);

	const load = useCallback(() => {
		let current = true;
		setResult(null);
		setFailed(false);
		fetchLeadOrigin(folio).then(
			(found) => current && setResult(found),
			() => current && setFailed(true),
		);
		return () => {
			current = false;
		};
	}, [folio]);
	useEffect(load, [load]);

	if (failed) {
		return (
			<div role="alert" className="clients__error">
				<p>
					No fue posible consultar el origen de este folio. Intente de nuevo en unos
					minutos.
				</p>
				<button type="button" className="btn-secondary" onClick={load}>
					Reintentar
				</button>
			</div>
		);
	}
	if (!result) return <p role="status">Cargando origen del folio…</p>;
	if (result.status === 'invalid') {
		return (
			<p role="status">El folio debe tener el formato CM-XXXXXX (por ejemplo, CM-PPMZNN).</p>
		);
	}
	if (result.status === 'not_found') {
		return <p role="status">No existe un prospecto con el folio {result.leadCode}.</p>;
	}
	return <OriginFacts origin={result.origin} />;
}

/** Shows the button, ad, visits and demos viewed for a client's folio(s). */
export default function ClientOrigin({
	folios,
	reference,
}: {
	folios: string[];
	reference: string;
}) {
	const normalizedRef = normalizeLeadCode(reference);
	const initialFolio =
		normalizedRef && folios.includes(normalizedRef) ? normalizedRef : folios[0];
	const [selected, setSelected] = useState(initialFolio);
	const [open, setOpen] = useState(
		() => typeof window !== 'undefined' && window.location.hash === '#origen-folio',
	);
	const detailsRef = useRef<HTMLDetailsElement>(null);

	useEffect(() => {
		if (!folios.includes(selected)) setSelected(initialFolio);
	}, [folios, initialFolio, selected]);

	useEffect(() => {
		const syncHash = () => {
			if (window.location.hash !== '#origen-folio') return;
			setOpen(true);
			detailsRef.current?.scrollIntoView?.({ behavior: 'instant', block: 'start' });
		};
		syncHash();
		window.addEventListener('hashchange', syncHash);
		return () => window.removeEventListener('hashchange', syncHash);
	}, []);

	if (!folios.length) return null;

	return (
		<details
			ref={detailsRef}
			id="origen-folio"
			className="lead-origin lead-origin--inline"
			open={open}
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<summary>Origen del folio</summary>
			{open && (
				<div className="lead-origin__content">
					{folios.length > 1 && (
						<div className="clients__row" role="group" aria-label="Elegir folio">
							{folios.map((folio) => (
								<button
									key={folio}
									type="button"
									className={folio === selected ? 'btn-primary' : 'btn-secondary'}
									aria-pressed={folio === selected}
									onClick={() => setSelected(folio)}
								>
									{folio}
								</button>
							))}
						</div>
					)}
					<OriginLookup key={selected} folio={selected} />
				</div>
			)}
		</details>
	);
}
