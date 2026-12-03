import fs from 'node:fs';
import path from 'node:path';
import { collectFontKeys } from '@/lib/invitation/font-preload-keys';

const root = path.resolve(__dirname, '../..');

describe('invitation font preload keys', () => {
	it('collects fontsource and local font sheets in source order', () => {
		const keys = collectFontKeys(`
			@use '@fontsource-variable/cormorant-garamond/index.css' as a;
			@use '@fontsource-variable/cormorant-garamond/wght-italic.css' as b;
			@use '../fonts/cinzel' as c;
			@use '../../../styles/fonts/cormorant-garamond';
		`);
		expect(keys).toEqual([
			'@fontsource-variable/cormorant-garamond/index.css',
			'@fontsource-variable/cormorant-garamond/wght-italic.css',
			'local:cinzel',
			'local:cormorant-garamond',
		]);
	});

	it('has a registry entry for every upright font sheet presets and profiles import', () => {
		const registry = fs.readFileSync(
			path.join(root, 'src/lib/invitation/font-preload.ts'),
			'utf8',
		);
		const missing = new Set<string>();
		const sources: string[] = [];
		for (const dir of ['invitation-presets', 'invitation-profiles']) {
			const folder = path.join(root, 'src/styles', dir);
			for (const file of fs.readdirSync(folder)) {
				sources.push(fs.readFileSync(path.join(folder, file), 'utf8'));
			}
		}
		for (const group of ['demos', 'clients']) {
			const folder = path.join(root, 'src/invitations', group);
			for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
				for (const name of ['profile.scss', 'composition.scss']) {
					const file = path.join(folder, entry.name, name);
					if (entry.isDirectory() && fs.existsSync(file)) {
						sources.push(fs.readFileSync(file, 'utf8'));
					}
				}
			}
		}
		for (const source of sources) {
			for (const key of collectFontKeys(source)) {
				if (/italic/.test(key)) continue;
				if (!registry.includes(`'${key}':`)) missing.add(key);
			}
		}
		expect([...missing]).toEqual([]);
	});
});
