# Merlin

Personal homepage built with Vue, TypeScript, SASS and Fastify.

## Run

On your server, run `docker compose up -d --build`. From your PC, open
`http://<server-ip>:9889`. To update, pull the new code and run the same Compose
command.

For development, use the Node version in `.node-version`, run
`pnpm install --frozen-lockfile`, then run `pnpm start:dev` and open
`http://localhost:5173`.

## Data

To back up or restore the homepage, stop Merlin and copy `config.yaml`, `tabs/`,
and `backgrounds/` together. They live in `/data` in the Compose volume and in
`./data` by default when running directly on the host. For manual widget edits,
use the tab filename listed in `config.yaml`.

## Firefox helper

Run `pnpm build:extension`. In `about:debugging`, choose **This Firefox** and
**Load Temporary Add-on**, then select `dist/extension/manifest.json`. Open the
helper settings and enter your Merlin URL to enable local history suggestions.
[Firefox temporary add-on instructions](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

Run `pnpm package:extension` with `bsdtar` installed to create a versioned ZIP
in `dist/` for Mozilla signing. Install the signed XPI in Firefox once Mozilla
returns it. [Mozilla submission instructions](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)

## Release

Run `pnpm version:bump patch` from a clean branch to commit a version bump and
update `CHANGELOG.md`. Use `minor` or `major` for the other bump types. Run
`pnpm release` to tag and push the current version. GitHub Actions verifies it,
publishes the Docker image, and uses the matching changelog entry for the release.
