import { landingData, PRIMARY_CTA_LABEL } from '@/data/landing-page.data';
import { CLIENT_TESTIMONIALS } from '@/data/testimonials.data';
import {
	formatMxn,
	getCatalogPackage,
	PACKAGE_CATALOG,
	PROMO_EXTRAS,
} from '@/data/promo-campaign.data';

describe('landing product value data', () => {
	it('states the hero promise', () => {
		const hero = landingData.hero;

		expect(hero.title).toBe('Diseñada para tu evento');
		expect(hero.title).toContain(hero.titleEmphasis);
		expect(hero.subtitle).toBe('Tus invitados la abren desde WhatsApp y tú sabes quién viene.');
		expect(hero.eyebrow).toBe('Invitaciones digitales');
		expect(hero.paymentNote).toBe('Sin anticipo: pagas al aprobarla terminada.');
		expect(landingData.seo.title).not.toMatch(/premium/i);

		// «Cómo funciona» shows real screens; the old text-only blocks stay retired.
		for (const retired of ['guestExperience', 'services', 'productProof', 'howItWorks']) {
			expect(retired in landingData).toBe(false);
		}
	});
});

describe('landing package catalog', () => {
	it('shows the single Invitación Completa card', () => {
		const { tiers } = landingData.pricing;

		expect(tiers.map((tier) => tier.packageId)).toEqual(PACKAGE_CATALOG.map((pkg) => pkg.id));
		expect(tiers.map((tier) => getCatalogPackage(tier.packageId).name)).toEqual([
			'Invitación Completa',
		]);
		const [completa] = tiers;
		expect(completa.includesFrom).toBeUndefined();
		expect(completa.highlights?.map((tile) => tile.label)).toEqual([
			'Diseño a tu gusto',
			'Pase con QR',
			'Confirmaciones',
			'Álbum QR',
		]);
		expect(completa.assurance).toBe('Sin anticipo: pagas al aprobarla terminada');
		expect(completa.includes).toContain('Álbum QR de fotos y videos de tus invitados');
		expect(completa.includes).toContain('Lista impresa de respaldo para la entrada');
		// Signature and validity left the FAQ: the card's disclosure answers them now.
		expect(completa.includes).toContain('Un año en línea después de tu evento');
		expect(completa.includes).toContain(
			'Una firma discreta de Celebra-me al pie, sin publicidad',
		);
		expect(completa.details).toEqual([{ label: 'Entrega', value: '2 a 3 días hábiles' }]);
	});

	it('lists both extras under the card, priced from the promo module', () => {
		expect(landingData.pricing.extras?.items).toEqual(
			PROMO_EXTRAS.map((extra) => `${extra.name}: +${formatMxn(extra.price)} MXN`),
		);
		expect(landingData.pricing.extras?.items).toEqual([
			'Entrega en 24 horas: +$299 MXN',
			'A tu nombre, sin firma de Celebra-me: +$299 MXN',
		]);
	});

	it('keeps the five high-intent questions', () => {
		expect(landingData.faq.faqs.map((faq) => faq.question)).toEqual([
			'¿Cómo y cuándo pago?',
			'¿Y si no me gusta?',
			'¿Cuánto tarda?',
			'¿Puedo pedir cambios?',
			'¿Qué necesito enviar?',
		]);
	});

	it('promises nothing the product does not do', () => {
		const copy = JSON.stringify(landingData);
		expect(copy).not.toMatch(/\.xlsx|envío masivo|para siempre|sin conexión|sin internet/i);
	});

	it('speaks to the visitor as «tú», never «usted»', () => {
		const { testimonials: _testimonials, ...brandCopy } = landingData;
		expect(JSON.stringify(brandCopy)).not.toMatch(/\busted\b/i);
	});
});

describe('landing primary CTA and trust copy', () => {
	it('uses a single primary WhatsApp CTA label', () => {
		expect(PRIMARY_CTA_LABEL).toBe('Quiero mi invitación');
		expect(landingData.hero.demosCtaLabel).toBe('Ver demos');
	});

	it('publishes real, anonymous testimonials with a privacy notice', () => {
		const { testimonials, notice } = landingData.testimonials;
		// Three fixed quotes, each one a client's words exactly as stored, never edited here.
		expect(testimonials).toEqual([
			CLIENT_TESTIMONIALS.xvPracticalSystem,
			CLIENT_TESTIMONIALS.weddingAttentive,
			CLIENT_TESTIMONIALS.beautifulDesign,
		]);
		for (const testimonial of testimonials) {
			expect(Object.values(CLIENT_TESTIMONIALS)).toContain(testimonial);
		}
		expect(new Set(testimonials.map((testimonial) => testimonial.eventLabel)).size).toBe(3);
		for (const testimonial of testimonials) {
			expect(Object.keys(testimonial).sort()).toEqual(
				testimonial.eventLabel ? ['eventLabel', 'role', 'text'] : ['role', 'text'],
			);
			expect(testimonial.text).not.toMatch(/\p{Extended_Pictographic}/u);
		}
		expect(notice).toBe('Testimonios reales de clientes. Omitimos sus nombres por privacidad.');
	});

	it('introduces the person who designs the invitation in the closing', () => {
		expect(landingData.contact.title).toBe('¿Empezamos tu invitación?');
		expect(landingData.contact.about?.text).toBe(
			'Te atiende Francisco, quien diseña tu invitación.',
		);
		expect(landingData.contact.about?.email).toBe('contacto@celebra-me.com');
	});
});
