/** Figures of the «Demos» view as text. Pure, so the wording is tested without a page. */
import { count, NO_DATA, plural } from '@/lib/commercial/numbers-text';
import type { DemoFigures, DemoLinkItem, DemoReport } from '@/lib/tracking/demo-conversion-report';

export interface DemoRow extends DemoLinkItem {
	views: string;
	opened: string;
	contacted: string;
}

export interface DemosPresentation {
	/** The site visits in one line; null when they could not be read. */
	site: string | null;
	takeaway: string | null;
	rows: DemoRow[];
}

/** «12 (39 %)»: how many got this far out of the group they come from. */
function share(part: number, whole: number): string | null {
	return whole === 0 ? null : `${Math.round((part / whole) * 100)}\u00a0%`;
}

function openedText(opened: DemoFigures['opened']): string {
	if (opened === null) return NO_DATA;
	return `${count(opened.sessions)} de ${count(opened.of)} (${share(opened.sessions, opened.of)})`;
}

function presentSite({ sessions, demoSessions, whatsappSessions }: DemoReport['site']) {
	if (sessions === 0) return 'Sin visitas registradas al sitio.';
	const part = (value: number) => `${count(value)} (${share(value, sessions)})`;
	return `${plural(sessions, 'visita', 'visitas')} al sitio; ${part(demoSessions)} vieron una demo y ${part(whatsappSessions)} tocaron WhatsApp.`;
}

export function presentDemos(links: DemoLinkItem[], report: DemoReport | null): DemosPresentation {
	const figures = (demo: DemoLinkItem) => report?.demos[demo.slug] ?? null;
	const views = (demo: DemoLinkItem) => figures(demo)?.views ?? 0;
	const sorted = [...links].sort(
		(a, b) => views(b) - views(a) || a.title.localeCompare(b.title, 'es'),
	);
	const first = sorted[0];
	const top = first && figures(first);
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
			};
		}),
	};
}
