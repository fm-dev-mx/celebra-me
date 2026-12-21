import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])';

/**
 * Bottom sheet for the guest page: focus goes to its heading, Escape or a tap outside
 * closes it, and the focus returns to whatever opened it.
 */
export default function MemoriesSheet({
	title,
	onClose,
	children,
}: {
	title: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const titleId = useId();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		const trigger =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const panel = headingRef.current?.parentElement ?? null;
		headingRef.current?.focus();
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onCloseRef.current();
			if (event.key !== 'Tab' || !panel) return;
			// Keep Tab inside the sheet: the page behind it is covered.
			const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!first || !last) return;
			const active = document.activeElement;
			if (
				event.shiftKey &&
				(active === first || active === headingRef.current || !panel.contains(active))
			) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (active === last || !panel.contains(active))) {
				event.preventDefault();
				first.focus();
			}
		};
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('keydown', onKeyDown);
			// The opener may be gone (a deleted memory); then focus stays where the page puts it.
			if (trigger?.isConnected) trigger.focus();
		};
	}, []);

	// The page card blurs its backdrop, which would trap a fixed sheet inside the card; the
	// sheet renders on the page itself so it covers the screen and keeps the event's styles.
	const host = document.querySelector('[data-page="memories"]') ?? document.body;
	return createPortal(
		<div
			className="memories-guest-sheet"
			role="presentation"
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
		>
			<div
				className="memories-guest-sheet__panel"
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
			>
				<h3 id={titleId} ref={headingRef} tabIndex={-1}>
					{title}
				</h3>
				{children}
			</div>
		</div>,
		host,
	);
}
