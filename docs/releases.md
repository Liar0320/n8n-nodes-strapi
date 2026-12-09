# Releases

The `Release` workflow publishes only stable `vX.Y.Z` tags that match `package.json` and point to a commit in `origin/main`. It validates and checks the tarball before publishing it as `latest` with provenance, then creates a GitHub Release from the matching changelog section.

## Set up npm Trusted Publishing

Configure the npm package owner’s Trusted Publishing settings for GitHub Actions: owner `Liar0320`, repository `n8n-nodes-strapi`, workflow `release.yml`, environment `npm`. Configure any required GitHub environment approvals and release tag restrictions separately. The workflow intentionally does not use an npm token.

If npm requires an existing package before this mapping can be configured, perform the first publication separately as the npm owner, with explicit approval, using the validated tarball. Do not push a release tag expecting the workflow to republish an existing version. Create the corresponding GitHub Release from the same source and use Trusted Publishing for the next version.

## Release checklist

1. Update `package.json`, the lockfile and `CHANGELOG.md`; pass CI and merge to `main`.
2. Run `npm ci`, `npm run validate` and `node scripts/check-pack.mjs --artifact`. Test the packed node in isolated n8n.
3. Confirm npm ownership and the trusted publisher mapping before pushing an annotated `vX.Y.Z` tag from `main`.
4. Check registry version, provenance and the matching GitHub Release. If npm succeeds but GitHub Release creation fails, create only the missing GitHub Release from the same tag and changelog. Do not republish or move a published tag.
