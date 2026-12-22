import type { FC } from 'react';
import { useEffect, useState } from 'react';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';
import type { DemoRow } from '@/lib/tracking/demo-view';

interface Props {
	rows: DemoRow[];
	/** Canonical public origin (`https://www.celebra-me.com`), never the dashboard host. */
	shareOrigin: string;
}

const COPY_FEEDBACK_MS = 2000;

const DemoTable: FC<Props> = ({ rows, shareOrigin }) => {
	const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
	const [copyFailed, setCopyFailed] = useState(false);

	useEffect(() => {
		if (!copiedSlug) return;
		const timer = setTimeout(() => setCopiedSlug(null), COPY_FEEDBACK_MS);
		return () => clearTimeout(timer);
	}, [copiedSlug]);

	const copyLink = async (demo: DemoRow) => {
		setCopyFailed(false);
		try {
			await navigator.clipboard.writeText(`${shareOrigin}${demo.href}`);
			setCopiedSlug(demo.slug);
		} catch {
			setCopyFailed(true);
		}
	};

	return (
		<>
			{copyFailed && (
				<p role="alert">
					No se pudo copiar el enlace. Abra la demo y copie la dirección del navegador.
				</p>
			)}
			<table className="commercial-numbers__records commercial-numbers__records--links">
				<thead>
					<tr>
						<th scope="col">Demo</th>
						<th scope="col">Vistas</th>
						<th scope="col">Abrieron</th>
						<th scope="col">WhatsApp</th>
						<th scope="col">Seguimiento</th>
						<th scope="col">Enlace</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((demo) => (
						<tr key={demo.slug}>
							<th scope="row">
								{demo.title}
								<small>
									{EVENT_TYPE_LABELS[demo.eventType] ?? demo.eventType}
									{!demo.inShowroom && ' · no aparece en el sitio'}
								</small>
							</th>
							<td data-label="Vistas">{demo.views}</td>
							<td data-label="Abrieron">{demo.opened}</td>
							<td data-label="WhatsApp">{demo.contacted}</td>
							<td data-label="Seguimiento" className="commercial-numbers__wide">
								{demo.followup}
							</td>
							<td className="commercial-numbers__actions">
								<button
									type="button"
									className="btn-secondary btn-small"
									onClick={() => void copyLink(demo)}
									aria-label={`Copiar enlace de ${demo.title}`}
								>
									{copiedSlug === demo.slug ? 'Copiado' : 'Copiar'}
								</button>
								<a
									href={demo.href}
									target="_blank"
									rel="noopener noreferrer"
									className="btn-secondary btn-small"
									aria-label={`Ver ${demo.title} en una pestaña nueva`}
								>
									Ver
								</a>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</>
	);
};

export default DemoTable;
