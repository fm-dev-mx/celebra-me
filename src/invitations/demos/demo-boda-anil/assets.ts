import hero from './assets/hero.webp';
import interlude01 from './assets/interlude-01.webp';
import gallery01 from './assets/gallery-01.webp';
import gallery02 from './assets/gallery-02.webp';
import gallery03 from './assets/gallery-03.webp';
import gallery04 from './assets/gallery-04.webp';
import gallery05 from './assets/gallery-05.webp';
import thankYouPortrait from './assets/thank-you.webp';
import ogShare from './assets/og-share.webp';

// Stylesheet-only art (both quote portraits, branch ornaments) lives in assets/decor/.
export const assets = {
	hero,
	// Cover photo. Not `portrait`: the demo closing panel would pick that key and crop both faces.
	interlude01,
	gallery01,
	gallery02,
	gallery03,
	gallery04,
	gallery05,
	thankYouPortrait,
	ogShare,
};
