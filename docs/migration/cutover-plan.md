# Migration cutover and rollback

The original P8 plan assumed the legacy Vite application was still present. The current source tree contains seven Next.js applications and no root `src/` application. This document does not assert that a particular deployment has passed production acceptance.

## Verify each route

- Identify the route owner in the relevant `apps/*/app` tree and shared shell navigation.
- Check direct links, nested states, locale direction, and the underlying API behavior on the exact release candidate.
- Record the deployed commit and the outcome of the production smoke checks before declaring the route live.

## Rollback

Use the last verified deployment of the affected application and its compatible API version. Check the deployment configuration and database compatibility before switching traffic. Do not rely on the removed Vite application as a rollback target.

## Release evidence

Record the owner, deployed commit, smoke results, rollback target, and approval for each application in the release record. Repository checks alone do not establish production availability.
