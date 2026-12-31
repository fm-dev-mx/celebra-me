import type { ReactNode } from 'react';

/** The icons of the inbox. Each one goes beside its own text or inside a named control. */
function Stroke({ size, weight, children }: { size: number; weight: number; children: ReactNode }) {
	return (
		<svg
			viewBox="0 0 24 24"
			width={size}
			height={size}
			fill="none"
			stroke="currentColor"
			strokeWidth={weight}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{children}
		</svg>
	);
}

export const SearchIcon = () => (
	<Stroke size={20} weight={1.8}>
		<circle cx="11" cy="11" r="7" />
		<path d="m20 20-4-4" />
	</Stroke>
);

export const BackIcon = () => (
	<Stroke size={24} weight={2}>
		<path d="m15 5-7 7 7 7" />
	</Stroke>
);

export const MoreIcon = () => (
	<Stroke size={16} weight={2.2}>
		<path d="m7 10 5 5 5-5" />
	</Stroke>
);

export const SendIcon = () => (
	<Stroke size={22} weight={2.2}>
		<path d="M12 19V5M6 11l6-6 6 6" />
	</Stroke>
);

export const PersonIcon = () => (
	<Stroke size={22} weight={1.8}>
		<circle cx="12" cy="8" r="4" />
		<path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4" />
	</Stroke>
);

export const PlayIcon = () => (
	<svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
		<path d="M8 5v14l11-7z" />
	</svg>
);
