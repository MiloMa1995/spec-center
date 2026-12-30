# Spec Center agent guide
The running system is the sole source of the publishing contract. No language model is used at runtime.
Configure SPEC_SSH_TARGET, SPEC_REMOTE_DIR, SPEC_CONTAINER and SPEC_PUBLIC_URL in your environment or a private .spec-cli.local.json (same key names, environment takes priority). Use a preconfigured SSH alias, absolute POSIX remote directory, container name and HTTPS origin. Never commit this file, drafts, comments or credentials.

Run node scripts/spec-cli.mjs (PowerShell: scripts/spec-cli.ps1):
- guide: fetch the live contract, template and current schema version.
- list --project DEMO: list all rounds and open comment counts.
- pull DEMO-V1.0.0-001@R1 --out ./working-copy: download draft.json and annotations.json into a new directory.
- publish ./working-copy/draft.json --base-rev R1: validate and publish the next round after updating rev to R2. First publication is R1 without base.
- resolve DEMO-V1.0.0-001@R1 --ids 1,2 --note "Implemented": mark only the addressed comment IDs. Optional --archive requires zero remaining open comments.

Every communication reports the live schema version. If prompted, run guide again. Never overwrite a published round. After a lost connection use list/pull before retrying. HTTP publication and remote AI endpoints are disabled.