// EMBERFALL — hand-in program (Node 22, standard library only).
//
// The game itself is the static site in game/ (open game/index.html in a
// browser, it plays fully offline). This program is what make.fun runs: it
// copies game/ and screenshots/ into the output directory and writes
// dossier.json there with buildDossier from the vendored kit library, so the
// judge reads exactly the files that were handed in.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:    node serve.ts   (then open http://localhost:8080)

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps mirror the gate's own limits for this competition: the dossier
// text budget, at most 4 screenshots of at most 256 KiB each, and game/
// within 993 entries, 48 MiB and 1000-byte paths.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}

copyTree(join(repoDir, 'game'), join(outputDir, 'game'));
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoDir, 'screenshots'))) {
  copyTree(join(repoDir, 'screenshots'), join(outputDir, 'screenshots'));
}

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const shotCount = readdirSync(join(outputDir, 'screenshots')).length;
  const gameBytes = treeBytes(join(outputDir, 'game'));
  console.log(`emberfall: dossier.json written (${dossier.length} bytes), ${shotCount} screenshots, game/ ${gameBytes} bytes`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`emberfall: buildDossier refused the entry: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

function treeBytes(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += treeBytes(path);
    else if (entry.isFile()) total += statSync(path).size;
  }
  return total;
}
