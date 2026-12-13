import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface DemoDetailsContent {
	description: string;
	hero: { name: string };
	thankYou: { closingName: string };
	music?: { url?: string };
}

const readDemo = (slug: string): DemoDetailsContent =>
	JSON.parse(
		readFileSync(join(process.cwd(), 'src/invitations/demos', slug, 'content.json'), 'utf8'),
	) as DemoDetailsContent;

describe('demo details and copy consistency', () => {
	it('keeps the Joyero celebrant name consistent between hero and closing signature', () => {
		const joyero = readDemo('demo-xv-joyero');
		expect(joyero.thankYou.closingName).toBe(joyero.hero.name);
	});

	it('keeps the Communion demo dated on Saturday 9 September 2028 with background music', () => {
		const comunion = readDemo('demo-primera-comunion-angelic-presence');
		expect(comunion.description).toContain('sábado 9 de septiembre de 2028');
		expect(comunion.music?.url).toMatch(/^https:\/\/media\.celebra-me\.com\/shared\/music\//);
	});
});
