---
name: monorepo-build-tooling
description: pnpm/Turborepo/Nx workspaces, single lockfile discipline, task graph caching, Vite/esbuild/Webpack bundler tuning, tree-shaking, circular deps, and safe dependency upgrades.
---

# Monorepo & Build Tooling

Keep workspace dependency graphs acyclic, builds incremental and cached, and bundles lean.

## 1. Workspace & Lockfile Hygiene
- Use one package manager and **one root lockfile** (`pnpm-workspace.yaml` + `pnpm-lock.yaml`, npm/yarn workspaces). Never mix package managers or leave nested lockfiles.
- Enforce explicit package boundaries: declare every imported dependency in each package's own `package.json` (avoid phantom dependencies); use `workspace:*` for internal packages.
- Check for **circular package/module dependencies** (`madge --circular` / `dpdm` / `dependency-cruiser`) and split shared types/interfaces into a pure leaf package (`@repo/types` / `@repo/shared`).

## 2. Task Graph & Caching (Turborepo / Nx)
- Declare accurate `inputs` and `outputs` for every pipeline task (`build`, `typecheck`, `lint`, `test`): missing outputs break cache restores; missing env vars (`env` / `passThroughEnv`) cause stale builds across environments.
- Set `dependsOn: ["^build"]` only where packages consume compiled `dist/` outputs; prefer internal source imports or TS project references when fast typecheck/HMR matters.
- Never include timestamps or non-deterministic outputs in cached build artifacts.

## 3. Bundlers & Tree-Shaking (Vite / esbuild / Webpack)
- Keep `"sideEffects": false` (or exact CSS/polyfill list) in library packages so bundlers tree-shake unused exports.
- Use ESM imports (`import { x } from 'pkg'`), never barrel `index.ts` files that pull heavy server/UI modules into client chunks.
- Inspect bundle size regressions (`rollup-plugin-visualizer` / `vite-bundle-visualizer` / `@next/bundle-analyzer`), mark large optional chunks via `import()`, and check for duplicate package versions (`pnpm why <pkg>`).

## 4. Dependency Upgrades
- Upgrade incrementally in small batches; check release notes for breaking changes, lockfile diffs, and peer dependency warnings. Do not upgrade major versions opportunistically outside task scope.

## Verification
- Run clean workspace checks: `pnpm -r typecheck`, `pnpm -r build` (and verify cache hit on second run), plus `pnpm why` / circular-import check on touched packages.
