import hero from './assets/hero.webp';
import portrait from './assets/portrait.webp';
import signature from './assets/signature.webp';
import jardin from './assets/jardin.webp';
import family from './assets/family.webp';
import gallery01 from './assets/gallery-01.webp';
import gallery02 from './assets/gallery-02.webp';
import gallery03 from './assets/gallery-03.webp';
import gallery04 from './assets/gallery-04.webp';
import gallery05 from './assets/gallery-05.webp';
import gallery06 from './assets/gallery-06.webp';

export const assets = {
	hero,
	portrait,
	jardin,
	// The closing demo banner picks `interlude02` before `portrait`; pointing it at the garden
	// keeps the farewell portrait from showing twice in a row.
	interlude02: jardin,
	signature,
	family,
	gallery: [gallery01, gallery02, gallery03, gallery04, gallery05, gallery06],
};
