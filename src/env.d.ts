// src/env.d.ts

/// <reference types="astro/client" />
// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Astro generates this project type reference.
/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/content" />

interface ImportMetaEnv {
	readonly SUPABASE_URL: string;
	readonly SUPABASE_ANON_KEY: string;
	readonly SUPABASE_SERVICE_ROLE_KEY: string;
	readonly PUBLIC_SUPABASE_URL: string;
	readonly PUBLIC_SUPABASE_ANON_KEY: string;
	readonly PUBLIC_GA_MEASUREMENT_ID: string;
	readonly PUBLIC_META_PIXEL_ID: string;
	readonly PUBLIC_META_PIXEL_ENABLED: string;
	/** Cloudflare Web Analytics site token; blank disables the beacon (cookieless, no consent gate). */
	readonly PUBLIC_CF_WEB_ANALYTICS_TOKEN: string;
	/** Server-only PKCS#8 P-256 private key for upload-control requests. */
	readonly MEMORIES_UPLOAD_REQUEST_SIGNING_PRIVATE_KEY: string;
	/** Server-only PKCS#8 P-256 private key for retrieval-control requests. */
	readonly MEMORIES_RETRIEVAL_REQUEST_SIGNING_PRIVATE_KEY: string;
	/** Server-only origin for the authenticated upload Sign Worker. */
	readonly MEMORIES_PRIVATE_UPLOAD_ORIGIN: string;
	/** Server-only HTTPS origin for the private retrieval Worker. */
	readonly MEMORIES_PRIVATE_RETRIEVAL_ORIGIN: string;
	/** Server-only HMAC key for shared memories gallery links. */
	readonly MEMORIES_SHARE_SECRET: string;
	/** Server-only bearer secret that authorizes scheduled cleanup calls. */
	/** Server-only comma-separated super admin emails; the first entry is the project owner. */
	readonly SUPER_ADMIN_EMAILS: string;
	/** Server-only Cloudflare account id for the platform usage console (optional). */
	readonly MEMORIES_CLOUDFLARE_ACCOUNT_ID: string;
	/** Server-only read-only token (Account Analytics: Read) for the usage console (optional). */
	readonly MEMORIES_CLOUDFLARE_ANALYTICS_TOKEN: string;
	/** Server-only R2 bucket name whose usage the console reports (optional). */
	readonly MEMORIES_R2_BUCKET_NAME: string;
	/** Server-only read-only Supabase Management PAT for the platform usage console. */
	readonly SUPABASE_MANAGEMENT_TOKEN: string;
	/** Non-secret Supabase project ref of the Preview environment. */
	readonly SUPABASE_PROJECT_REF_PREVIEW: string;
	/** Non-secret Supabase project ref of the Production environment. */
	readonly SUPABASE_PROJECT_REF_PRODUCTION: string;
	readonly META_CAPI_DELIVERY_MODE: string;
	readonly META_CAPI_ACCESS_TOKEN: string;
	/** Server-only read token, separate from CAPI delivery credentials. */
	readonly META_GRAPH_ACCESS_TOKEN: string;
	/** Server-only HTTPS notification target; its URL may contain a webhook credential. */
	readonly META_WEEKLY_REVIEW_WEBHOOK_URL: string;
	/** Server-only system-user dataset read token, independent of Insights and CAPI. */
	readonly META_DATASET_QUALITY_ACCESS_TOKEN: string;
	/** Server-only ad account identifier for aggregate insight reads. */
	readonly META_AD_ACCOUNT_ID: string;
	readonly META_PIXEL_ID: string;
	readonly META_TEST_EVENT_CODE: string;
	/** Server-only app secret that signs the WhatsApp Cloud API webhooks. */
	readonly WHATSAPP_APP_SECRET: string;
	/** Server-only token Meta echoes when the WhatsApp webhook address is registered. */
	readonly WHATSAPP_VERIFY_TOKEN: string;
	readonly TRUST_DEVICE_SECRET: string;
	readonly TRUST_DEVICE_MAX_AGE_DAYS: string;
	readonly REQUIRE_FRESH_MFA_FOR_ADMIN: string;
	readonly DEV_MFA_BYPASS: string;
	readonly PREVIEW_MFA_BYPASS: string;
	readonly PREVIEW_ADMIN_EMAILS: string;
	/** Hosted deploy identity: `production` | `preview`. Unset in local processes. */
	readonly CELEBRA_DEPLOY_ENV: string;
	/** Build-time commit SHA baked in by `vite.define` (empty in local dev). */
	readonly CELEBRA_BUILD_SHA: string;
	/** Build-time git ref baked in by `vite.define` (empty in local dev). */
	readonly CELEBRA_BUILD_REF: string;
	/** Build-time `vite.define` flag for the landing `?fecha=` promo preview: `'false'` in Production. */
	readonly CELEBRA_PROMO_DATE_PREVIEW: string;
	/** Local-process runtime target: `local` | `preview`. Never forges hosted identity. */
	readonly CELEBRA_RUNTIME_TARGET: string;
	readonly BASE_URL: string;
	readonly NODE_ENV: string;
	readonly CONTACT_WHATSAPP: string;
	/** Server-only System User access token for WhatsApp Cloud API replies and media downloads. */
	readonly WHATSAPP_ACCESS_TOKEN: string;
	/** Server-only WhatsApp Business phone number id for Cloud API requests. */
	readonly WHATSAPP_PHONE_NUMBER_ID: string;
	/** Server-only key of the read-only agent figures; the route answers 404 without it. */
	readonly AGENT_READ_TOKEN: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}

declare namespace App {
	interface Locals {
		csrfToken?: string;
		session?: import('@/lib/rsvp/auth/auth').SessionContext;
		hasAdminStrongAuth?: boolean;
	}
}

declare module '*.svg' {
	const content: string;
	export default content;
}
