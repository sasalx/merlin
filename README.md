# Merlin

Personal homepage built with Vue, TypeScript, SASS and Fastify.

`config.yaml` stores the homepage settings and points to widget files in
`tabs/`. When editing a tab by hand, use the filename currently listed in
`config.yaml`.

Run `pnpm release patch` from a clean branch to bump and push an app release.
Use `minor` or `major` for the other bump types. GitHub Actions publishes the
release after checks pass.
