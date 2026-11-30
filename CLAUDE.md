# BlueTarred: instructions for Claude

## Commits: one commit per section of changes
- When a request involves several separate changes (for example: voice, UI, docs,
  Firebase config), commit each one on its own as soon as it's finished and builds.
  Don't combine unrelated changes into one commit.
- A "section" is one feature, fix or doc update that makes sense on its own and could
  be reverted on its own.
- Before each commit, run `npm run build` (type-check + bundle). Don't commit code
  that fails it.
- Stage only that section's files (`git add <files>`), not `git add -A`, so
  unrelated edits stay out of the commit.
- Commit message: a short imperative summary line, then a blank line, then a few
  lines on what changed and why if it isn't obvious.
- Docs that describe a code change (README, SUBMISSION, ACCEPTANCE) go in the same
  commit as that code change.
- Commit locally only. Don't `git push` unless Ryan asks.
- Never commit `.env.local` or any App Check debug token.
