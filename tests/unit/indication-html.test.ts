import { sanitizeIndicationHtml } from '@/lib/invitation/indication-html';

function renderIndication(value: string): HTMLElement {
	const element = document.createElement('p');
	element.innerHTML = sanitizeIndicationHtml(value);
	return element;
}

describe('sanitizeIndicationHtml', () => {
	it('preserves the supported emphasis and line-break formatting', () => {
		const rendered = renderIndication('Llegar <strong>puntuales</strong>\nGracias');

		expect(rendered.innerHTML).toBe('Llegar <strong>puntuales</strong><br>Gracias');
		expect(rendered.textContent).toBe('Llegar puntualesGracias');
		expect(rendered.querySelectorAll('strong')).toHaveLength(1);
		expect(rendered.querySelectorAll('br')).toHaveLength(1);
	});

	it.each([
		'<script>window.__xss = true</script>',
		'<img src=x onerror="window.__xss = true">',
		'<strong onclick="window.__xss = true">Texto</strong>',
		'&lt;img src=x onerror=window.__xss=true&gt;',
		'<div><strong>Texto</strong><iframe src="https://attacker.example"></iframe></div>',
		'<svg onload="window.__xss = true"><circle r="1"></circle></svg>',
		'<!-- comment --><strong>ok</strong>',
		'<style>body{display:none}</style><strong>ok</strong>',
		'<a href="javascript:alert(1)">link</a>',
		'<math><mi>x</mi></math>',
	])('removes executable or unsupported markup from %s', (payload) => {
		const rendered = renderIndication(payload);

		expect(rendered.querySelectorAll('script, img, iframe, svg, style, math, a')).toHaveLength(
			0,
		);
		expect(
			rendered.querySelectorAll('[onerror], [onclick], [onload], [href^="javascript:"]'),
		).toHaveLength(0);
	});

	it('keeps https links, forcing a new tab and safe rel, and drops other attributes', () => {
		const rendered = renderIndication(
			'Síganme en <a href="https://www.instagram.com/desteny_ts/" class="x" onclick="alert(1)" target="_self"><strong>@desteny_ts</strong></a>',
		);
		const link = rendered.querySelector('a');

		expect(link?.getAttribute('href')).toBe('https://www.instagram.com/desteny_ts/');
		expect(link?.getAttribute('target')).toBe('_blank');
		expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
		expect(link?.hasAttribute('class')).toBe(false);
		expect(link?.hasAttribute('onclick')).toBe(false);
		expect(link?.querySelector('strong')?.textContent).toBe('@desteny_ts');
	});

	it.each(['http://example.com', '//example.com', 'mailto:hola@example.com', '/relativo'])(
		'drops non-https links but keeps their text (%s)',
		(href) => {
			const rendered = renderIndication(`Ver <a href="${href}">perfil</a>`);

			expect(rendered.querySelectorAll('a')).toHaveLength(0);
			expect(rendered.textContent).toBe('Ver perfil');
		},
	);

	it.each([
		'<a href="javascript:alert(1)">x</a>',
		'<a href="JaVaScRiPt:alert(1)">x</a>',
		'<a href="  javascript:alert(1)">x</a>',
		'<a href="java\tscript:alert(1)">x</a>',
		'<a href="&#106;avascript:alert(1)">x</a>',
		'<a href="&#x6A;avascript&colon;alert(1)">x</a>',
		'<a href="data:text/html,<script>alert(1)</script>">x</a>',
		'<a href="vbscript:msgbox(1)">x</a>',
		'<a href=javascript:alert(1)>x</a>',
		'<a href="https:javascript:alert(1)">x</a>',
		'<a href="https://">x</a>',
		'<a href="https://a b">x</a>',
		'<a>x</a>',
		'<a title="href=\'https://ok.example\'" href="javascript:alert(1)">x</a>',
	])('never emits a dangerous or missing href for %s', (payload) => {
		const html = sanitizeIndicationHtml(payload);

		expect(html).not.toMatch(/<a\b/u);
		expect(html).not.toMatch(/javascript:\s*alert\(1\)(?=[^<]*<)/u);
		expect(renderIndication(payload).querySelectorAll('a')).toHaveLength(0);
	});

	it('uses only the first href and ignores hrefs hidden in other attribute values', () => {
		const html = sanitizeIndicationHtml(
			'<a title="x href=https://evil.example" href="https://ok.example/p">x</a>',
		);

		expect(html).toBe(
			'<a href="https://ok.example/p" target="_blank" rel="noopener noreferrer">x</a>',
		);
	});

	it('escapes quotes in hrefs so attributes cannot be injected', () => {
		const html = sanitizeIndicationHtml("<a href='https://ok.example/?a=1&b=2'>x</a>");

		expect(html).toContain('href="https://ok.example/?a=1&amp;b=2"');
		expect(
			sanitizeIndicationHtml('<a href=\'https://ok.example/" onmouseover="x\'>x</a>'),
		).not.toMatch(/onmouseover/u);
	});

	it.each([
		'<scr<script>ipt>alert(1)</scr</script>ipt>',
		'<<script>script>alert(1)<</script>/script>',
		'<img src=x onerror=alert(1)//',
		'<strong onmouseover=alert(1) <b>x',
		'<svg/onload=alert(1)>',
		'<iframe src="javascript:alert(1)"',
		'<script>alert(1)',
		'<style>x{}',
		'<![CDATA[<script>alert(1)</script>]]>',
		'<?php echo 1 ?><strong>x</strong>',
		'<a href="https://ok.example"><img src=x onerror=alert(1)></a>',
		'<strong\nonclick="alert(1)">x</strong>',
		'<STRONG ONCLICK=alert(1)>x</STRONG>',
		'<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
		'<textarea></textarea><img src=x onerror=alert(1)>',
		'< script>alert(1)</ script>',
	])('produces no unsupported element or handler for %s', (payload) => {
		const rendered = renderIndication(payload);

		expect(rendered.querySelectorAll('*:not(strong):not(br):not(a)')).toHaveLength(0);
		expect(sanitizeIndicationHtml(payload)).not.toMatch(/<(?!\/?(?:strong|br|a)\b)/iu);
		expect(sanitizeIndicationHtml(payload)).not.toMatch(/<[^>]*\son\w+=/iu);
	});

	it('drops script and style contents, not only their tags', () => {
		const html = sanitizeIndicationHtml('a<script>alert(1)</script>b<style>x{}</style>c');

		expect(html).toBe('abc');
	});

	it('keeps entity-escaped markup as inert text', () => {
		const html = sanitizeIndicationHtml('&lt;script&gt;alert(1)&lt;/script&gt; 5 < 6 & 7 > 3');

		expect(html).toBe('&lt;script&gt;alert(1)&lt;/script&gt; 5 &lt; 6 &amp; 7 &gt; 3');
		expect(renderIndication(html).querySelectorAll('script')).toHaveLength(0);
	});

	it('balances unclosed and stray tags', () => {
		expect(sanitizeIndicationHtml('<strong>a')).toBe('<strong>a</strong>');
		expect(sanitizeIndicationHtml('a</strong></a></br>')).toBe('a');
		expect(sanitizeIndicationHtml('<a href="https://ok.example">x')).toBe(
			'<a href="https://ok.example" target="_blank" rel="noopener noreferrer">x</a>',
		);
	});

	it('does not nest links', () => {
		const html = sanitizeIndicationHtml(
			'<a href="https://a.example"><a href="https://b.example">x</a></a>',
		);

		expect(html.match(/<a\b/gu)).toHaveLength(1);
	});

	it('keeps plain text from malformed nested tags without restoring disallowed elements', () => {
		const rendered = renderIndication('<div><em>no</em><strong>sí</strong></div>');

		expect(rendered.querySelectorAll('div, em')).toHaveLength(0);
		expect(rendered.querySelectorAll('strong')).toHaveLength(1);
		expect(rendered.textContent).toContain('sí');
	});
});
