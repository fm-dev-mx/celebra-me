/** Help text for the managed invitation release CLI. */
export function printHelp(): void {
	console.log(`
invitation:release — Sole managed invitation release CLI

Usage:
  pnpm dbs                                                            Interactive menu: reads every environment and prints the exact next command
  pnpm invitation:release --status [--slug <slug>] [--targets <targets>] [--json]
  pnpm invitation:release --slug <slug> --targets local|preview|local,preview --dry-run|--apply [--non-interactive] [--source-dir <dir>|--package <path>]
  pnpm invitation:release --slug <slug> --targets production --dry-run
  pnpm prod:apply -- --slug <slug> --apply
  pnpm invitation:release --package-hash <hash> --approve
  pnpm invitation:release --preview-provenance --diagnose-receipt --slug <slug> --targets preview [--package <path>] --dry-run [--json]
  pnpm invitation:release --preview-provenance --reconcile-stale --slug <slug> --targets preview [--package <path>] --dry-run [--json]
  pnpm invitation:release --preview-provenance --reconcile-stale --slug <slug> --targets preview [--package <path>] --apply [--json]

Options:
  --asset-policy <policy>     Asset handling policy: verify, missing, sync, preserve.
                               Default: preserve for content-only, missing otherwise
  --update-scope <scope>      content-only | content-and-assets | assets-only.
                               Default: the invitation definition deliveryScope
  --content-only               Explicit override equivalent to --update-scope content-only
  --prune-assets               Enable explicit removal of unreferenced managed assets (requires confirmation)
  --no-prune-assets            Disable removal of unreferenced managed assets in content-and-assets scope
  --status                     Local inventory status (remotes unprobed; use pnpm dbs for matrix)
  --targets <targets>          Mutations: local, preview, local,preview, or production (exclusive).
                               Status only: local, preview, production, all (all includes Production read-only).
  --slug <slug>                Invitation slug (e.g. romina-rios-chaparro)
  --rekey-from <slug>          Explicit identity rekey from a prior slug (Local/Preview only; never Production)
  --source-dir <dir>           Directory containing source assets (optional if assets exist in DB/Storage)
  --package <path>             Immutable package; mutually exclusive with --source-dir
  --allow-stale-package        Allow --package whose sourceHash differs from the current managed definition (intentional only)
  --dry-run                    Simulate changes without performing writes
  --apply                      Perform actual database and storage updates
  --non-interactive            Skip interactive prompts for non-TTY execution
  --confirm-destructive        Destructive operations acknowledgement required for non-interactive apply when plan contains deletions or overwrites
  --acknowledge-discard-unpublished-draft
                               Discard unpublished target-draft edits that diverge from both the package and published content, then apply the package
  --conflict-resolutions <path> JSON { "resolutions": { "<path>": "package"|"target" } } (required when apply has merge conflicts)
  --field-selections <path>    JSON { "resolutions": { "<path>": "package"|"target" } } selective apply (deselected paths keep target)
  --verbose                    Show full field values and plan IDs in terminal output
  --json                       Format output as JSON
  --owner-user-id <uuid>       Optional override/assertion; new invites default to a dedicated host ({hostLoginAlias}@clientes.celebra.invalid)
  --package-hash <hash>        Shared-store package hash for direct live Preview approval
  --approve                    Run live Preview checks, then request one Cancel-default owner approval
  --preview-provenance         Receipt diagnose/recovery namespace (requires --diagnose-receipt or --reconcile-stale)
  --diagnose-receipt            Inspect the linked/latest Preview receipts without writes (package local opcional)
  --reconcile-stale             Plan or apply strict metadata-only stale provenance recovery (package local opcional)
  --help, -h                   Show this help message

Preview write authorization:
  A non-interactive Preview write (--apply --non-interactive, or no TTY) requires the exact task scope
  CELEBRA_TASK_SCOPE=preview:<slug>:<operation> (apply for releases, approve for --approve,
  provenance-recovery for --reconcile-stale --apply). No wildcard; lane or worktree is not authorization.
  Releases check it before planning or remote work, --approve before live checks; --dry-run with
  Preview reports it as "Preview write scope: present | missing | invalid".
  Interactive TTY writes ask for YES instead.

Legacy filesystem approval import is retired; approvals are created and finalized in the shared Preview store.
Schema BEHIND/DRIFT: run pnpm db:migrate (never auto-migrates from this command).

Production dry-run: --targets production --dry-run. Owner apply: pnpm prod:apply -- --slug <slug> --apply.
`);
}
