# Spec Center Agent Guide

The running Spec Center instance is the sole source of the publishing contract. No language model is used at runtime.

Configure `SPEC_SSH_TARGET`, `SPEC_REMOTE_DIR`, `SPEC_CONTAINER`, and `SPEC_PUBLIC_URL` in your environment or a private `.spec-cli.local.json` (same key names; environment variables take priority). Use a preconfigured SSH alias, an absolute POSIX remote directory, the container name, and your HTTPS origin. Never commit `.spec-cli.local.json`, drafts, annotations, or credentials.

Run `node scripts/spec-cli.mjs` (or `scripts/spec-cli.ps1` on PowerShell, or your configured `SPEC_CLI_NAME` wrapper):

- `guide`: fetch the live contract (`spec-contract.json`), field schema, example template, and current `schema_version`.
- `list --project DEMO`: list all published rounds and open annotation counts.
- `pull DEMO-V1.0.0-001@R1 --out ./working-copy`: download `draft.json` and `annotations.json` into a new directory.
- `publish ./working-copy/draft.json --base-rev R1`: validate deterministically and publish the next round after updating `rev` to `R2`. Omit `--base-rev` for the first `R1` publication.
- `resolve DEMO-V1.0.0-001@R1 --ids 1,2 --note "Implemented"`: mark only the addressed comment IDs as resolved. When zero open comments remain, the old round is automatically frozen and archived into immutable JSON/Markdown snapshots (optional `--archive` enforces zero remaining open comments explicitly).

Every CLI call reports the live `schema_version`. If the CLI prints an update notice, run `guide` again to load the latest contract. Never overwrite a published round. After a lost connection, run `list` or `pull` before retrying. Public HTTP publishing and remote AI endpoints remain disabled by design.
