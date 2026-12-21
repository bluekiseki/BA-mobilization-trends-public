// Precompute capped ranking counts from the same ranked records used by the student heatmap.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const load = async (file) =>
  (
    await runnerImport(root + file, {
      configFile: false,
      root,
      resolve: { alias: { '~': root + 'app' } },
      logLevel: 'error',
    })
  ).module;

const [{ RANKING_LIMITS }, { parseTable, column }, { gzipDecodeStream }, { usageRaidKey }] = await Promise.all([
  load('app/features/raid-stats/charts/ranking/rankLimits.ts'),
  load('app/utils/columnTable.ts'),
  load('app/utils/xorProcess.ts'),
  load('app/utils/studentUsageAssets.ts'),
]);
const { cdn } = JSON.parse(await readFile(root + 'app/data/livedataServer.json', 'utf8'));
const output = new URL('../public/ranking-data/', import.meta.url);
await mkdir(output, { recursive: true });

async function readAsset(path) {
  let response;
  try {
    response = new Response(await readFile(root + 'public/' + path));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    response = await fetch(`https://${cdn}/assets/${path}`, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  }
  return new Response(gzipDecodeStream(response.body));
}

for (const server of ['jp', 'kr']) {
  try {
    const [raids, platinum] = await Promise.all([
      readAsset(`w/v2/${server}/ko.raid_info.bin`).then((response) => response.json()),
      readAsset(`w/v2/${server}/play_rate_rank.bin`).then((response) => response.json()),
    ]);
    const boardKeys = raids.map(usageRaidKey);
    const studentIds = [...new Set(Object.keys(platinum).map((key) => key.split('|')[1]))];
    const byLimit = RANKING_LIMITS.map((limit) => ({ limit, counts: {} }));
    for (let start = 0; start < studentIds.length; start += 8) {
      await Promise.all(
        studentIds.slice(start, start + 8).map(async (id) => {
          const response = await readAsset(`w/v2/map/${server}/${id}.bin`);
          const table = parseTable(await response.arrayBuffer());
          const board = column(table, 'x');
          const rank = column(table, 'y');
          const grade = column(table, 'z');
          const difficulty = column(table, 'd');
          for (let i = 0; i < table.rows; i++) {
            if (rank[i] < 1 || rank[i] > RANKING_LIMITS.at(-1)) continue;
            const key = `${board[i]}|${id}|${grade[i]}|${difficulty[i]}`;
            for (const { limit, counts } of byLimit) {
              if (rank[i] <= limit) counts[key] = (counts[key] ?? 0) + 1;
            }
          }
        }),
      );
    }
    for (const { limit, counts } of byLimit) {
      await writeFile(new URL(`${server}-${limit}.bin`, output), gzipSync(JSON.stringify({ boardKeys, counts })));
    }
    console.log(`Generated rank-limited ranking data for ${server.toUpperCase()}.`);
  } catch (error) {
    console.warn(`Could not generate rank-limited ranking data for ${server.toUpperCase()}: ${error.message}`);
  }
}
