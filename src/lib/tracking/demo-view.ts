/** Figures of the «Demos» view as text. Pure, so the wording is tested without a page. */
import { count, NO_DATA, plural } from '@/lib/commercial/numbers-text';
import type { DemoFigures, DemoLinkItem, DemoReport } from '@/lib/tracking/demo-conversion-report';

export interface DemoRow extends DemoLinkItem {
	views: string;
	opened: string;
	contacted: string;
	followup: string;
}

export interface DemosPresentation {
	/** Null when the visits could not be read. */
	site: { label: string; value: string; note: string }[] | null;
	takeaway: string | null;
	rows: DemoRow[];
	unattributed: string | null;
}

/** «12 (39 %)»: how many got this far out of the group they come from. */
function share(part: number, whole: number): string | null {
	return whole === 0 ? null : `${Math.round((part / whole) * 100)}\u00a0%`;
}

function openedText(opened: DemoFigures['opened']): string {
	if (opened === null) return NO_DATA;
	return `${count(opened.sessions)} de ${count(opened.of)} (${share(opened.sessions, opened.of)})`;
}

function followupText(followup: DemoFigures['followup']): string {
	if (followup === null) return NO_DATA;
	const parts = [
		followup.shared && plural(followup.shared, 'compartida', 'compartidas'),
		followup.received && plural(followup.received, 'consulta', 'consultas'),
		followup.quoted && plural(followup.quoted, 'cotización', 'cotizaciones'),
		followup.paid && plural(followup.paid, 'pago', 'pagos'),
		followup.lost && plural(followup.lost, 'perdida', 'perdidas'),
	].filter(Boolean);
	return parts.join(' · ') || 'Sin registro';
}

function presentSite({ sessions, demoSessions, whatsappSessions }: DemoReport['site']) {
	const ofSite = (part: number) => {
		const value = share(part, sessions);
		return value ? `${value} de las visitas` : 'Sin visitas registradas';
	};
	return [
		{ label: 'Visitas al sitio', value: count(sessions), note: 'Con cookies aceptadas' },
		{ label: 'Vieron una demo', value: count(demoSessions), note: ofSite(demoSessions) },
		{
			label: 'Tocaron WhatsApp',
			value: count(whatsappSessions),
			note: ofSite(whatsappSessions),
		},
	];
}

export function presentDemos(links: DemoLinkItem[], report: DemoReport | null): DemosPresentation {
	const figures = (demo: DemoLinkItem) => report?.demos[demo.slug] ?? null;
	const views = (demo: DemoLinkItem) => figures(demo)?.views ?? 0;
	const sorted = [...links].sort(
		(a, b) => views(b) - views(a) || a.title.localeCompare(b.title, 'es'),
	);
	const first = sorted[0];
	const top = first && figures(first);
	const loose = report?.unattributedPayments ?? 0;
	return {
		site: report && presentSite(report.site),
		takeaway: top?.views
			? `La más vista es ${first.title}: ${plural(top.views, 'vista', 'vistas')} y ${plural(top.contacted ?? 0, 'visita tocó', 'visitas tocaron')} WhatsApp.`
			: null,
		rows: sorted.map((demo) => {
			const own = figures(demo);
			return {
				...demo,
				views: count(own?.views),
				opened: openedText(own?.opened ?? null),
				contacted: count(own?.contacted),
				followup: followupText(own?.followup ?? null),
			};
		}),
		unattributed:
			loose > 0
				? `${plural(loose, 'pago no se puede', 'pagos no se pueden')} asignar a una demo: a ese prospecto se le compartieron varias, o ninguna quedó registrada.`
				: null,
	};
}
