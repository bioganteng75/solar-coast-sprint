// main.ts — Solar Coast Sprint entrypoint (Node 22, standard library only).
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts. Copy-only: it never runs a generator or a build
// script, so it works in the grader's read-only repo mount. Every path is
// resolved from this file's own location, never from the working directory.
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');

if (!existsSync(gameDir)) throw new Error('main.ts: game/ is missing from the repository');
if (!existsSync(shotsDir)) throw new Error('main.ts: screenshots/ is missing from the repository');

// Start from a clean output directory so stale files never leak in.
// The grader mounts /output root-owned mode-0777 and runs as uid 65534,
// so /output itself must never be removed, renamed, recreated or chmodded.
// Clear only the entries inside it.
mkdirSync(outDir, { recursive: true });

// The copies inherit the repository's read-only modes (555/444), so a stale
// entry must be made writable before it can be removed. Only entries inside
// /output are ever chmodded; /output itself is never touched.
function makeWritableRecursive(path: string): void {
  const st = lstatSync(path);
  if (st.isDirectory()) {
    chmodSync(path, 0o755);
    for (const entry of readdirSync(path)) makeWritableRecursive(join(path, entry));
  } else if (st.isFile()) {
    chmodSync(path, 0o644);
  }
}
for (const entry of readdirSync(outDir)) {
  const path = join(outDir, entry);
  makeWritableRecursive(path);
  rmSync(path, { recursive: true, force: true });
}

// Plain recursive copies of the two input trees.
cpSync(gameDir, join(outDir, 'game'), { recursive: true });
cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

// The dossier the scorer re-derives byte for byte from the same trees.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

console.log(`solar-coast-sprint: wrote ${outDir} (dossier ${dossier.length} bytes)`);
