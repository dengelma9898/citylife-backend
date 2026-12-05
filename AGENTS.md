## Agent skills

### Coding standards & tests

- Before committing (even when asked to commit/push directly), run the `code-review` skill against `HEAD` (standards: `CODING_STANDARDS.md`) and `npm run check`.
- Run Jest via `npm test -- <path>` (requires `--experimental-vm-modules`; do not invoke `npx jest` directly).

### Issue tracker

Local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Architecture review backlog

Remaining `/improve-codebase-architecture` candidates: `.scratch/architecture-review/candidates.md`.

### Triage labels

Default five canonical roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context (`GLOSSARY.md` + `docs/adr/` at the repo root). See `docs/agents/domain.md`.
