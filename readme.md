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
- Rust nightly toolchain
- Rust target: `wasm32-unknown-unknown`
- `wasm-pack` 0.13.1

### Local Development

```bash
# First time after cloning
chmod +x ./scripts/setup-mock-data.sh
chmod +x ./wasm/gacha-engine/build.sh
./scripts/setup-mock-data.sh
./wasm/gacha-engine/build.sh

pnpm install
pnpm react-router typegen
pnpx wrangler types

pnpm copy-ort-wasm
pnpm exec wrangler d1 execute DB --local --file=db/notices/schema.sql
pnpm exec wrangler d1 migrations apply ba_user --local
pnpm dev:cdn
```
