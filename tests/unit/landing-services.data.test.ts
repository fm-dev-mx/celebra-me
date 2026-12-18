import { landingData } from '@/data/landing-page.data';
import { CLIENT_TESTIMONIALS } from '@/data/testimonials.data';
import {
	formatMxn,
	getCatalogPackage,
	PACKAGE_CATALOG,
	PROMO_EXTRAS,
} from '@/data/promo-campaign.data';

describe('landing product value data', () => {
	it('states the hero promise without repeating the WhatsApp scene', () => {
		const hero = landingData.hero;

		expect(hero.title).toBe('Diseñada para tu evento');
		expect(hero.title).toContain(hero.titleEmphasis);
		expect(hero.mobileSubtitle).toBe(
			'Tus invitados la abren desde WhatsApp y tú sabes quién viene.',
		);
		expect(hero.eyebrow).toBe('Invitaciones digitales');
		expect(hero.paymentNote).toBe('Sin anticipo: pagas al verla terminada.');
		expect(landingData.seo.title).not.toMatch(/premium/i);

		// The envelope scene carries the guest features; the section that repeated them is gone.
		expect('guestExperience' in landingData).toBe(false);
		expect('services' in landingData).toBe(false);
	});

	it('describes the guest panel with the labels the dashboard uses', () => {
		const features = landingData.productProof.features;

		expect(features.map((feature) => feature.title)).toEqual([
			'Lista desde Excel',
			'Envío por WhatsApp',
			'Vistas y confirmaciones',
			'Exportación',
		]);
		expect(JSON.stringify(landingData.productProof)).not.toMatch(/Abiertas/);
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
		expect(completa.includes).toContain(
			'Pase con QR para la entrada y lista impresa de respaldo',
		);
		expect(completa.includes).toContain('Álbum QR de fotos y videos de tus invitados');
		expect(JSON.stringify(landingData.pricing)).not.toMatch(/con marca|con publicidad/i);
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

	it('keeps the compact high-intent FAQ and process steps', () => {
		expect(landingData.faq.faqs.map((faq) => faq.question)).toEqual([
			'¿Cómo y cuándo pago?',
			'¿Y si no me gusta?',
			'¿Cuánto tarda?',
			'¿Puedo pedir cambios?',
			'¿Puedo quitar la firma de Celebra-me?',
			'¿Cuánto tiempo estará disponible?',
			'¿Qué necesito enviar?',
		]);
		expect(landingData.howItWorks.steps).toHaveLength(4);
	});

	it('speaks to the visitor as «tú», never «usted»', () => {
		const { testimonials: _testimonials, ...brandCopy } = landingData;
		expect(JSON.stringify(brandCopy)).not.toMatch(/\busted\b/i);
	});
});

describe('landing primary CTA and trust copy', () => {
	it('uses a single primary WhatsApp CTA label', () => {
		const labels = [landingData.hero.primaryCtaLabel, landingData.contact.cta?.label];
		expect(new Set(labels)).toEqual(new Set(['Quiero mi invitación']));
		// The sticky bar covers the middle of the page; those sections carry no button of their own.
		expect('cta' in landingData.productProof).toBe(false);
		expect(landingData.howItWorks.cta).toBeUndefined();
	});

	it('publishes real, anonymous testimonials with a privacy notice', () => {
		const { testimonials, notice } = landingData.testimonials;
		expect(testimonials).toBe(CLIENT_TESTIMONIALS);
		expect(testimonials.length).toBeGreaterThan(0);
		for (const testimonial of testimonials) {
			expect(Object.keys(testimonial).sort()).toEqual(
				testimonial.eventLabel ? ['eventLabel', 'role', 'text'] : ['role', 'text'],
			);
			expect(testimonial.text).not.toMatch(/\p{Extended_Pictographic}/u);
		}
		expect(notice).toBe('Testimonios reales de clientes. Omitimos sus nombres por privacidad.');
	});

	it('introduces the responsible party in the about block', () => {
		expect(landingData.contact.about?.text).toContain('Francisco Mendoza');
		expect(landingData.contact.about?.text).toContain('Los Mochis, Sinaloa');
	});
});
