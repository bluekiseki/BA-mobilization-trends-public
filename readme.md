# Yuzu Trends Code Repositories

> A fan-made database for the game \"Blue Archive\" developed by Nexon Games

All copyright of <a href='https://bluearchive.jp/' target="_blank" rel="noopener noreferrer"><b className='hover:underline'>"Blue Archive"</b></a> belongs to <a href='https://www.nexon.com' target="_blank" rel="noopener noreferrer"><b className='hover:underline'>NEXON Korea Corp.</b></a>, <a href='https://www.nexongames.co.kr/' target="_blank" rel="noopener noreferrer"><b className='hover:underline'>NEXON GAMES Co., Ltd.</b></a>, and <a href="https://www.yo-star.com" target="_blank" rel="noopener noreferrer"><b className='hover:underline'>YOSTAR, Inc.</b></a>

## Notice

- Some data from `/public` and `/app/data/` was not included in the repository.
- The code is updated manually and may differ from the actual live service
- Only data that can be confirmed or inferred through normal gameplay is used.

## Requirements

- Vite 8 + React Router v8 + \*.tsx + Tailwind CSS + Rust (WebAssembly gacha engine). Deploying in a Cloudflare Workers environment

## Setup

### Prerequisites

- Node.js >= 24
- `pnpm`
- Rust stable toolchain (1.101.0)
- Rust target: `wasm32-unknown-unknown`
- `wasm-pack` 0.15.2

### Local Development

```bash
# First time after cloning
chmod +x ./scripts/setup-mock-data.sh
chmod +x ./wasm/gacha-engine/build.sh
./scripts/setup-mock-data.sh
./wasm/gacha-engine/build.sh

pnpm install
pnpm react-router typegen
pnpm cf-typegen

pnpm copy-ort-wasm

# Create the local D1 tables. Skipping this fails with "D1_ERROR: no such table: posts".
# The ids are the placeholders in cloudflare.config.example.ts; if you changed them in cloudflare.config.ts, use yours.
pnpm exec cf d1 raw 00000000-0000-4000-8000-000000000001 --local --persist-to .wrangler/state --sql "$(cat db/notices/schema.sql)"
pnpm exec cf d1 migrations apply 00000000-0000-4000-8000-000000000002 --local --persist-to .wrangler/state --dir db/auth

pnpm dev:cdn
```
