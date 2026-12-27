# Contributing to Yuzu Trends

Thank you for your interest in contributing!

## About the Project

Yuzu Trends is a fan-made web tool for the game **Blue Archive**. It helps players with planning, data analysis, and tracking in-game content.

**Tech stack:** Vite 8 + React Router v8 + TypeScript + Tailwind CSS + Rust (WebAssembly gacha engine), deployed on Cloudflare Workers.

## What's Not Included

Some data from `/public` and `/app/data/` is not included in this repository.

## Getting Started

**Requirements:** Node.js >= 24, pnpm, and the Rust toolchain for the WASM build

Follow the [setup instructions in the README](README.md#setup) on your first clone. After that:

```bash
pnpm dev:cdn     # local dev server using CDN assets
pnpm type-check  # type check
pnpm lint        # lint and architecture checks
pnpm test        # unit tests
```

## Code Style

- **No `any` or `unknown`** unless unavoidable
- Dark mode support is required for all UI
- MUST use only data that can be confirmed or inferred through normal gameplay

## Pull Requests

- Keep PRs focused — one feature or fix per PR
- Run `pnpm type-check`, `pnpm lint`, and `pnpm test` before submitting
- If you're fixing a bug, describe how to reproduce it in the PR description

## Notes

- The live service is at [yuzutrends.app](https://yuzutrends.app)
- Game copyright belongs to Nexon Korea Corp., NEXON GAMES Co., Ltd., and YOSTAR, Inc.
