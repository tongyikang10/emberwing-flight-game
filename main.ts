// Emberwing flight entry: three volcanic courses, ring threading, supply
// crates, crosswind gusts, stall warning and a centred slow landing check.
// This entrypoint only packages the static game and its dossier for judging.
// Emberwing — an original chase-view flight game for make.fun's
// best-flight-game-20261219-1200. The game is the static site under game/
// (index.html plus ES modules and one stylesheet, no build step, no network
// request); this program hands it in. It copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json, the summary
// the judge reads, with the vendored make.fun library.
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: at most 4 screenshots of at most 256 KiB each, at most
// 993 files / 48 MiB under game/, no game/ path over 1000 bytes, and the
// dossier text capped at 160 KiB. Refusing here, with the same numbers,
// keeps a local run honest about what the grader would accept.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Pre-flight, mirroring the caps below, so a local run names the exact file
// that would refuse the entry instead of failing inside buildDossier.
const problems: string[] = [];
if (!existsSync(join(here, 'game', 'index.html'))) problems.push('game/index.html is missing');
const shotsDir = join(here, 'screenshots');
const shots = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name)).sort()
  : [];
const shotCaps = caps.screenshots ?? { max: 4, max_bytes: 262144 };
if (shots.length < 3 || shots.length > shotCaps.max) {
  problems.push(`screenshots/ holds ${shots.length} images, the entry needs 3 or ${shotCaps.max}`);
}
for (const name of shots) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes > shotCaps.max_bytes) {
    problems.push(`screenshots/${name} is ${bytes} bytes, over the ${shotCaps.max_bytes}-byte cap`);
  }
}
if (problems.length > 0) {
  console.error('main.ts: entry is not ready to hand in:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes): game/, ${shots.length} screenshots (${shots.join(', ')}) and the judge summary are in ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
