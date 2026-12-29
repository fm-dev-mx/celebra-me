// =============================================================================
// CELEBRA-ME | Device check — in-page layout probes
// =============================================================================

import type { Page } from '@playwright/test';

export interface SafeAreaInsets {
	top: number;
	bottom: number;
}

export type DeviceWarningKind =
	'overflow' | 'off-screen' | 'covered' | 'notch' | 'small-text' | 'small-target';

/** Warning kinds about readability and tap size, listed apart from layout faults. */
export const SIZE_WARNING_KINDS: readonly DeviceWarningKind[] = ['small-text', 'small-target'];

/** Smallest comfortable text on a phone, in CSS px. */
export const MIN_TEXT_PX = 12;
/** Tap size of the touch-target mixin in src/styles/global/_a11y.scss, in CSS px. */
export const MIN_TARGET_PX = 44;
/** Size findings listed per kind and state before the rest is summed up. */
const SIZE_LIST_LIMIT = 8;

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

		const cover =
			'ds-envelope-reveal, ds-editorial-cover, ds-veil-reveal, [data-screenshot="reveal-section"]';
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

/**
 * Read-only size checks: visible text under 12 px and, on touch screens, controls
 * under 44×44 px. Links inside running text are exempt from the tap size (WCAG 2.5.8).
 */
export async function probeSizes(page: Page, touch: boolean): Promise<DeviceWarning[]> {
	const limit = { text: MIN_TEXT_PX, target: MIN_TARGET_PX, list: SIZE_LIST_LIMIT, touch };
	return page.evaluate((limit) => {
		const found: DeviceWarning[] = [];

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
			return box.width > 2 && box.height > 2 && box.right > -500;
		};

		const hasOwnText = (el: Element): boolean =>
			Array.from(el.childNodes).some(
				(child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
			);

		const pushCapped = (kind: DeviceWarningKind, messages: string[], rest: string) => {
			const unique = [...new Set(messages)];
			unique.slice(0, limit.list).forEach((message) => found.push({ kind, message }));
			if (unique.length > limit.list) {
				found.push({ kind, message: `Y ${unique.length - limit.list} ${rest} más.` });
			}
		};

		const smallText = Array.from(document.body.querySelectorAll('*'))
			.filter((el) => hasOwnText(el) && isShown(el))
			.map((el) => ({ el, size: parseFloat(getComputedStyle(el).fontSize) }))
			.filter(({ size }) => size < limit.text)
			.map(({ el, size }) => `Letra de ${Math.round(size * 10) / 10}px: ${describe(el)}.`);
		pushCapped('small-text', smallText, 'textos chicos');

		if (!limit.touch) return found;
		const isInlineTextLink = (el: HTMLElement): boolean =>
			el.tagName === 'A' &&
			getComputedStyle(el).display === 'inline' &&
			Boolean(el.parentElement && hasOwnText(el.parentElement));
		const smallTargets = Array.from(
			document.querySelectorAll<HTMLElement>(
				'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], summary',
			),
		)
			.filter((el) => isShown(el) && !isInlineTextLink(el))
			// A small checkbox or radio is big enough when its whole label takes the tap.
			.map((el) => {
				const isToggle = el.matches('input[type="checkbox"], input[type="radio"]');
				const label = isToggle
					? (el.closest('label') ??
						(el.id
							? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
							: null))
					: null;
				return { el, box: (label ?? el).getBoundingClientRect() };
			})
			.filter(({ box }) => box.width < limit.target - 0.5 || box.height < limit.target - 0.5)
			.map(
				({ el, box }) =>
					`Control de ${Math.round(box.width)}×${Math.round(box.height)}px: ${describe(el)}.`,
			);
		pushCapped('small-target', smallTargets, 'controles chicos');
		return found;
	}, limit);
}
