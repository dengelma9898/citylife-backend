## Agent skills

### Coding standards & tests

- Before pushing or merging to `main`, run `npm run check` and the `code-review` skill against `main` (standards: `CODING_STANDARDS.md`). Skip `code-review` during intermediate `/implement-spec` ticket commits, which review once on the integration branch.
- Run Jest via `npm test -- <path>` (requires `--experimental-vm-modules`; do not invoke `npx jest` directly).
- Worktrees: create isolated worktrees with `./scripts/new-worktree.sh <branch> [path] [base]` (symlinks `node_modules`).

### Sibling repos

- `../app/` (Flutter mobile app), `../admin-fe/` (Admin web frontend). Cross-stack specs live under `.scratch/` in this repo.

### Issue tracker

Local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context (`GLOSSARY.md` + `docs/adr/` at the repo root). See `docs/agents/domain.md`.
