/**
 * Measures each invitation section wrapper and writes its border-box height to
 * `--intersection-stack-height`, so a pinned section taller than the viewport can pin by its bottom
 * edge (`top: min(stack top, 100svh - height)`) and every part of it is read before the next section
 * covers it. The stack source in `_section-intersections.scss` uses it, and so can a pin a
 * composition adds on its own. Without the script, or without ResizeObserver, a section keeps its
 * top pin.
 */
const STACK_SOURCE_SELECTOR = '#invitation-sections-container > .invitation-section-wrapper';
export const STACK_HEIGHT_PROPERTY = '--intersection-stack-height';

/** Starts measuring the section wrappers; returns a cleanup that stops it and clears the property. */
export function initStackPins(root: Document = document): () => void {
	const win = root.defaultView;
	const sources = [...root.querySelectorAll<HTMLElement>(STACK_SOURCE_SELECTOR)];
	if (!win || sources.length === 0 || typeof win.ResizeObserver !== 'function') return () => {};

	// offsetHeight is the layout box, so the recede transform on the children never feeds back.
	const write = (source: HTMLElement) =>
		source.style.setProperty(STACK_HEIGHT_PROPERTY, `${source.offsetHeight}px`);
	const observer = new win.ResizeObserver((entries) => {
		for (const entry of entries) write(entry.target as HTMLElement);
	});
	for (const source of sources) {
		write(source);
		observer.observe(source);
	}

	return () => {
		observer.disconnect();
		for (const source of sources) source.style.removeProperty(STACK_HEIGHT_PROPERTY);
	};
}
