// =============================================================================
// CELEBRA-ME | Device check — in-page layout probes
// =============================================================================

import type { Page } from '@playwright/test';

export interface SafeAreaInsets {
	top: number;
	bottom: number;
}

export type DeviceWarningKind = 'overflow' | 'off-screen' | 'covered' | 'notch';

export interface DeviceWarning {
	kind: DeviceWarningKind;
	message: string;
}

/**
 * Read-only layout checks of the current page state. Scrolls to each control to
 * hit-test it and restores the scroll position afterwards.
 */
export async function probeLayout(page: Page, insets?: SafeAreaInsets): Promise<DeviceWarning[]> {
	return page.evaluate((safeArea) => {
		const found: DeviceWarning[] = [];
		const width = document.documentElement.clientWidth;
		const height = window.innerHeight;

		const describe = (el: Element): string => {
			const text = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 40);
			const id = el.id ? `#${el.id}` : '';
			const firstClass = el.classList.item(0) ? `.${el.classList.item(0)}` : '';
			return `${el.tagName.toLowerCase()}${id || firstClass}${text ? ` «${text}»` : ''}`;
		};

		const isShown = (el: Element): boolean => {
			if (el.closest('[aria-hidden="true"], [inert], [hidden]')) return false;
			if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
				return false;
			const box = el.getBoundingClientRect();
			// 1px boxes are screen-reader-only helpers; far-left boxes are parked off canvas.
			return box.width > 2 && box.height > 2 && box.right > -500;
		};

		/**
		 * Inside a carousel or scroll strip, leaving the viewport is expected. Hidden or
		 * clipped overflow is not exempt on purpose: it is how real cut-off bugs show up,
		 * so a deliberate marquee may still be reported.
		 */
		const scrollsSideways = (el: Element): boolean => {
			for (let node = el.parentElement; node; node = node.parentElement) {
				if (node === document.body || node === document.documentElement) return false;
				const overflowX = getComputedStyle(node).overflowX;
				if (
					(overflowX === 'auto' || overflowX === 'scroll') &&
					node.scrollWidth > node.clientWidth + 1
				)
					return true;
			}
			return false;
		};

		const isPinned = (el: Element): boolean => {
			for (let node: Element | null = el; node; node = node.parentElement) {
				const position = getComputedStyle(node).position;
				if (position === 'fixed' || position === 'sticky') return true;
			}
			return false;
		};

		const controls = Array.from(
			document.querySelectorAll<HTMLElement>(
				'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], summary',
			),
		).filter(isShown);

		const pageWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
		if (pageWidth > width + 1) {
			found.push({
				kind: 'overflow',
				message: `La página mide ${pageWidth}px de ancho y la pantalla ${width}px.`,
			});
		}

		// Text cut by the screen edge, even when `overflow-x: hidden` blocks the sideways scroll.
		const textNodes = Array.from(document.body.querySelectorAll('*')).filter(
			(el) =>
				Array.from(el.childNodes).some(
					(child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
				) && isShown(el),
		);
		for (const el of textNodes) {
			const box = el.getBoundingClientRect();
			if ((box.right > width + 1 || box.left < -1) && !scrollsSideways(el)) {
				found.push({
					kind: 'overflow',
					message: `Texto cortado en el borde: ${describe(el)} (de ${Math.round(box.left)} a ${Math.round(box.right)}px).`,
				});
			}
		}

		const cover = 'ds-envelope-reveal, ds-editorial-cover, [data-screenshot="reveal-section"]';
		const checkControl = (el: HTMLElement): DeviceWarning | null => {
			el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
			const box = el.getBoundingClientRect();
			if (!scrollsSideways(el) && (box.left < -1 || box.right > width + 1)) {
				return {
					kind: 'off-screen',
					message: `Fuera de la pantalla a lo ancho: ${describe(el)}.`,
				};
			}
			if (isPinned(el) && (box.top < -1 || box.bottom > height + 1)) {
				return {
					kind: 'off-screen',
					message: `Fijo y fuera de la pantalla: ${describe(el)}.`,
				};
			}
			const x = box.left + box.width / 2;
			const y = box.top + box.height / 2;
			if (x < 0 || x >= width || y < 0 || y >= height) return null;
			const hit = document.elementFromPoint(x, y);
			if (!hit || el.contains(hit) || hit.contains(el)) return null;
			if (hit.closest('label')?.contains(el)) return null;
			// A closed invitation cover hides the content behind it on purpose.
			if (hit.closest(cover) && !el.closest(cover)) return null;
			return {
				kind: 'covered',
				message: `Tapado: ${describe(el)} queda debajo de ${describe(hit)}.`,
			};
		};

		const startX = window.scrollX;
		const startY = window.scrollY;
		for (const el of controls) {
			const warning = checkControl(el);
			if (warning) found.push(warning);
		}
		window.scrollTo({ left: startX, top: startY, behavior: 'instant' });

		const checkSafeArea = (el: Element, area: SafeAreaInsets): DeviceWarning | null => {
			const box = el.getBoundingClientRect();
			const underTop = box.bottom > 0 && box.top < area.top - 1;
			const underBottom =
				box.top < height && box.bottom > height - area.bottom + 1 && isPinned(el);
			if (!underTop && !underBottom) return null;
			return {
				kind: 'notch',
				message: `${underTop ? 'Bajo la muesca' : 'Sobre la barra de inicio'}: ${describe(el)}.`,
			};
		};

		if (safeArea) {
			// Only what stays put can be stuck under the notch or the home indicator.
			const pinned = new Set<Element>(controls.filter(isPinned));
			if (window.scrollY === 0) controls.forEach((el) => pinned.add(el));
			textNodes.filter(isPinned).forEach((el) => pinned.add(el));
			for (const el of pinned) {
				const warning = checkSafeArea(el, safeArea);
				if (warning) found.push(warning);
			}
		}

		return found;
	}, insets);
}
