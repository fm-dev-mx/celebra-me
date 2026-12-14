import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	CLOUDFLARE_PRODUCTION_CANDIDATE_SMOKE,
	CLOUDFLARE_PRODUCTION_DEPLOYMENT_SMOKE,
	PRODUCTION_DEPLOYMENT_SMOKES,
} from '../../scripts/ops/release-readiness.ts';

describe('deployment workflow contract', () => {
	it('has no Vercel-driven or per-deployment smoke workflow left', () => {
		expect(existsSync(resolve('.github/workflows/deploy-preview.yml'))).toBe(false);
		expect(existsSync(resolve('.github/workflows/post-deploy-smoke.yml'))).toBe(false);
	});

	it('verifies Preview invitation images from the Cloudflare Preview deploy, read-only', () => {
		const preview = readFileSync(resolve('.github/workflows/deploy.yml'), 'utf8');
		expect(preview).toContain("PLAYWRIGHT_ALLOW_PREVIEW_FIXTURE_PROVISIONING: 'false'");
		expect(preview).toContain("PLAYWRIGHT_ALLOW_PREVIEW_PUBLICATION: 'false'");
		expect(preview).toContain(
			'pnpm --silent invitation:media:verify -- --target preview --all --json > "$MEDIA_VERIFY_REPORT"',
		);
		expect(preview).toContain('tee -a "$GITHUB_STEP_SUMMARY"');
		expect(preview).toContain('exit "$status"');
		// Content not yet published to Preview is listed, never counted as a failure.
		expect(preview).toContain('.classification == "PENDING_PUBLISH"');
		expect(preview).toContain('.classification != "PENDING_PUBLISH"');
		const upload = preview.slice(preview.indexOf('- name: Upload media verification report'));
		expect(upload).toContain('if: always()');
		expect(upload).toContain('uses: actions/upload-artifact@v7');
		expect(upload).toContain('path: .tmp/media-verify/preview-media-verification.json');
		expect(upload).toMatch(/retention-days: [1-7]\s/u);
		expect(preview).not.toMatch(/preview:provision|preview:publish|db:preview:sync/u);
		// The images are verified after the stable host serves the release, before success is recorded.
		expect(preview.indexOf('Verify the stable host serves the release')).toBeLessThan(
			preview.indexOf('Verify published invitation images'),
		);
		expect(preview.indexOf('Verify published invitation images')).toBeLessThan(
			preview.indexOf('- name: Record success'),
		);
	});

	it('runs the read-only browser checks on the stable host before success is recorded', () => {
		const preview = readFileSync(resolve('.github/workflows/deploy.yml'), 'utf8');
		const stableHost = preview.indexOf('Verify the stable host serves the release');
		const probe = preview.indexOf('- name: Probe public invitation content');
		const dashboard = preview.indexOf('- name: Check the authenticated dashboard');
		const success = preview.indexOf('- name: Record success');
		expect(stableHost).toBeGreaterThan(0);
		expect(stableHost).toBeLessThan(probe);
		expect(probe).toBeLessThan(dashboard);
		expect(dashboard).toBeLessThan(success);

		const probeStep = preview.slice(probe, dashboard);
		expect(probeStep).toContain('PLAYWRIGHT_BASE_URL: ${{ env.PREVIEW_WORKER_URL }}');
		expect(probeStep).toContain('PREVIEW_CONTENT_PROBE: event-types');
		expect(probeStep).toContain('run: pnpm test:e2e:preview:public');

		const dashboardStep = preview.slice(dashboard, success);
		expect(dashboardStep).toContain('PLAYWRIGHT_BASE_URL: ${{ env.PREVIEW_WORKER_URL }}');
		expect(dashboardStep).toMatch(/exit 0\n\s+fi\n\s+pnpm test:e2e:preview\n/u);
		expect(dashboardStep).toContain('tee -a "$GITHUB_STEP_SUMMARY"');

		for (const step of [probeStep, dashboardStep]) {
			expect(step).toContain("PLAYWRIGHT_ALLOW_PREVIEW_FIXTURE_PROVISIONING: 'false'");
			expect(step).toContain("PLAYWRIGHT_ALLOW_PREVIEW_PUBLICATION: 'false'");
			expect(step).toContain("PLAYWRIGHT_PREVIEW_DEBUG_ARTIFACTS: 'false'");
		}
	});

	it('keeps the upload-only mode (solo_subir) from routing traffic or recording Preview evidence', () => {
		const preview = readFileSync(resolve('.github/workflows/deploy.yml'), 'utf8');
		expect(preview).toMatch(/solo_subir:\n\s+description:[\s\S]*?default: false/u);
		const guarded = [
			'Publish pending smoke status',
			'Create GitHub deployment',
			'Route traffic to the smoked version',
			'Verify the stable host serves the release',
			'Record success',
		];
		for (const name of guarded) {
			const start = preview.indexOf(`- name: ${name}`);
			expect(start).toBeGreaterThan(-1);
			expect(preview.slice(start, start + 140)).toContain('if: ${{ !inputs.solo_subir }}');
		}
		const record = preview.slice(preview.indexOf('- name: Record failure'));
		expect(record.slice(0, 160)).toContain('!inputs.solo_subir');
		expect(preview.match(/versions deploy/gu)).toHaveLength(1);
	});
});

describe('Repository CI on release commits', () => {
	it('runs on main pushes so the exact main SHA carries the release checks', () => {
		const ci = readFileSync(resolve('.github/workflows/commit-validation.yml'), 'utf8');
		expect(ci).toMatch(/^ {4}push:\n {8}branches:\n {12}- develop\n {12}- main\n/mu);
	});
});

describe('Cloudflare Production upload workflow contract', () => {
	const workflow = readFileSync(resolve('.github/workflows/deploy-production.yml'), 'utf8');

	it('runs on main pushes or by hand from main, held at the environment approval', () => {
		expect(workflow).toMatch(
			/^on:\n {4}push:\n {8}branches: \[main\]\n {4}workflow_dispatch:\n {8}inputs:\n/mu,
		);
		expect(workflow).not.toMatch(/^ {4}(?:pull_request|schedule|workflow_run):/mu);
		expect(workflow).toContain(
			"if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || inputs.step == 'upload')",
		);
		expect(workflow).toContain('options: [upload]\n');
		expect(workflow).toContain('environment:\n            name: Cloudflare Production\n');
		expect(workflow).toContain('cancel-in-progress: false');
		// The upload job never activates; only `activate` does (below).
		const upload = workflow.slice(0, workflow.indexOf('    activate:'));
		expect(upload).not.toContain('versions deploy');
		expect(workflow).not.toContain(CLOUDFLARE_PRODUCTION_DEPLOYMENT_SMOKE);
	});

	it('activates only the uploaded version, behind its own approval, then calls the domain smoke', () => {
		const activateStart = workflow.indexOf('    activate:');
		const smokeStart = workflow.indexOf('    domain-smoke:');
		expect(activateStart).toBeGreaterThan(0);
		expect(smokeStart).toBeGreaterThan(activateStart);
		const activate = workflow.slice(activateStart, smokeStart);
		const smoke = workflow.slice(smokeStart);
		expect(activate).toContain('needs: production\n');
		expect(activate).toContain('name: Cloudflare Production Activation\n');
		expect(activate).toContain('VERSION_ID: ${{ needs.production.outputs.version_id }}');
		expect(activate).toContain('versions deploy "$VERSION_ID@100%"');
		expect(activate.match(/versions deploy/gu)).toHaveLength(1);
		expect(activate).toContain('--config wrangler.jsonc --env production --yes');
		expect(activate).not.toMatch(/exec wrangler deploy\b/u);
		// Checks the head of main and release checks before the version gets traffic.
		const head = activate.indexOf('- name: Require this commit to be the head of main');
		const checks = activate.indexOf('- name: Run release checks');
		const activation = activate.indexOf('- name: Activate the uploaded version at 100%');
		expect(head).toBeGreaterThan(0);
		expect(head).toBeLessThan(checks);
		expect(checks).toBeLessThan(activation);
		// The two approvals are different environments.
		expect(workflow.match(/^ {12}name: Cloudflare Production\n/gmu)).toHaveLength(1);
		expect(smoke).toContain('needs: activate\n');
		expect(smoke).toContain('uses: ./.github/workflows/domain-smoke.yml\n');
		expect(smoke).not.toMatch(/secrets:\s*inherit/u);
	});
});

describe('Domain smoke workflow contract', () => {
	const fileName = 'domain-smoke.yml';
	const workflow = readFileSync(resolve('.github/workflows', fileName), 'utf8');

	it('runs only by hand or called by the upload workflow, from main, under a dispatchable name', () => {
		expect(workflow).toMatch(/^on:\n {4}workflow_dispatch:\n {4}workflow_call:\n\n/mu);
		expect(workflow).not.toMatch(/^ {4}(?:push|pull_request|schedule|workflow_run):/mu);
		expect(workflow).toContain("if: github.ref == 'refs/heads/main'\n");
		// Agent settings deny `gh workflow run *production*`.
		expect(fileName).not.toMatch(/production/iu);
	});

	it('publishes the Production smoke only once the domain serves this exact commit', () => {
		const job = workflow.slice(workflow.indexOf('    domain-smoke:'));
		expect(workflow).toContain(
			`DOMAIN_SMOKE_CONTEXT: ${CLOUDFLARE_PRODUCTION_DEPLOYMENT_SMOKE}\n`,
		);
		expect(PRODUCTION_DEPLOYMENT_SMOKES).toContain(CLOUDFLARE_PRODUCTION_DEPLOYMENT_SMOKE);
		// No secrets, no environment, no deploy: it reads only the public domain.
		expect(workflow).not.toMatch(
			/\$\{\{\s*secrets\b|secrets:\s*inherit|environment:|wrangler/u,
		);
		const identity = job.indexOf('- name: Require the domain to serve this commit');
		const smoke = job.indexOf('- name: Smoke the domain');
		const success = job.indexOf('- name: Record success');
		expect(identity).toBeGreaterThan(0);
		expect(identity).toBeLessThan(smoke);
		expect(smoke).toBeLessThan(success);
		expect(job).toContain('"healthy $GITHUB_SHA production"');
		expect(job).toContain('pnpm ops:post-deploy -- check --base-url="$PRODUCTION_BASE_URL"');
		const failure = job.slice(job.indexOf('- name: Record failure'));
		expect(failure).toContain('if: failure() || cancelled()');
		expect(failure).toContain('-f context="$DOMAIN_SMOKE_CONTEXT"');
	});
});

describe('Cloudflare Production upload workflow safety', () => {
	const workflow = readFileSync(resolve('.github/workflows/deploy-production.yml'), 'utf8');

	it('never routes traffic, deploys triggers or touches routes', () => {
		// Only the `activate` job runs `versions deploy` (contract above); never the zone or triggers.
		expect(workflow.match(/versions\s+deploy/gu)?.length ?? 0).toBe(1);
		expect(workflow).not.toMatch(/triggers\s+deploy/u);
		expect(workflow).not.toMatch(/--routes?\b|custom_domain/u);
		// `wrangler deploy` runs once, only to create the Worker on the first run.
		expect(workflow.match(/exec wrangler deploy\b/gu)).toHaveLength(1);
	});

	it('publishes a candidate smoke that no release gate accepts', () => {
		expect(workflow).toContain(`SMOKE_CONTEXT: ${CLOUDFLARE_PRODUCTION_CANDIDATE_SMOKE}`);
		expect(PRODUCTION_DEPLOYMENT_SMOKES).not.toContain(CLOUDFLARE_PRODUCTION_CANDIDATE_SMOKE);
		expect(workflow).not.toContain(
			`    SMOKE_CONTEXT: ${CLOUDFLARE_PRODUCTION_DEPLOYMENT_SMOKE}\n`,
		);
	});

	it('keeps its evidence in its own Cloudflare Production environment', () => {
		expect(workflow).toContain('name: Cloudflare Production\n');
		expect(workflow).toContain('environment: "Cloudflare Production"');
		expect(workflow).not.toMatch(/environment: "?Production"?\n/u);
		expect(workflow).toContain('production_environment: false');
	});

	it('builds with PRODUCTION_* inputs only, never the repository-level Preview names', () => {
		const build = workflow.slice(workflow.indexOf('- name: Build Cloudflare target'));
		const buildEnv = build.slice(0, build.indexOf('run: pnpm build:app'));
		expect(buildEnv).not.toMatch(/(?:secrets|vars)\.PUBLIC_/u);
		expect(buildEnv).toContain('CELEBRA_DEPLOY_ENV: production');
	});

	it('declares checks: read permission for release checks verification', () => {
		expect(workflow).toMatch(
			/permissions:\s+checks:\s*read\s+contents:\s*read\s+deployments:\s*write\s+statuses:\s*write/u,
		);
	});

	it('requires release checks before creating or uploading the Worker version', () => {
		const uploadJob = workflow.slice(workflow.indexOf('    production:'));
		const releaseChecks = uploadJob.indexOf('- name: Run release checks');
		const createWorker = uploadJob.indexOf('- name: Create the Worker on the first run');
		const upload = uploadJob.indexOf('- name: Upload Worker version');
		expect(releaseChecks).toBeGreaterThan(0);
		expect(createWorker).toBeGreaterThan(0);
		expect(upload).toBeGreaterThan(0);
		expect(releaseChecks).toBeLessThan(createWorker);
		expect(createWorker).toBeLessThan(upload);
		expect(uploadJob).toContain('run: pnpm ops:release-checks "$GITHUB_SHA"');
	});
});

describe('Cloudflare platform activation contract', () => {
	it('requires release checks before activating the Worker version', () => {
		const docs = readFileSync(resolve('docs/operations/cloudflare-platform.md'), 'utf8');
		const section8 = docs.slice(
			docs.indexOf('## 8. Activate an uploaded version (every Production release)'),
		);
		const checks = section8.indexOf('pnpm ops:release-checks');
		const deploy = section8.indexOf('wrangler versions deploy');
		expect(checks).toBeGreaterThan(0);
		expect(deploy).toBeGreaterThan(0);
		expect(checks).toBeLessThan(deploy);
	});
});
