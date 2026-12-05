import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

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
		headingRef.current?.focus();
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onCloseRef.current();
		};
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('keydown', onKeyDown);
			trigger?.focus();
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
