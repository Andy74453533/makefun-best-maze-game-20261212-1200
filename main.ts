// Lanterndeep hand-in program: copies game/ and screenshots/ from this
// repository into the output directory and writes dossier.json with the
// kit's buildDossier. Node 22 standard library only; deterministic — two
// runs over the same repository write byte-identical output.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function copyTree(sourceDir: string, targetDir: string): number {
  let copied = 0;
  mkdirSync(targetDir, { recursive: true });
  const entries = readdirSync(sourceDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const from = join(sourceDir, entry.name);
    const to = join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copied += copyTree(from, to);
    } else if (entry.isFile()) {
      copyFileSync(from, to);
      copied++;
    } else {
      throw new Error('refusing to hand in a non-regular file: ' + relative(repoRoot, from));
    }
  }
  return copied;
}

function requireDirectory(name: string): string {
  const dir = join(repoRoot, name);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new Error('missing ' + name + '/ directory next to main.ts');
  }
  return dir;
}

function main(): void {
  const gameDir = requireDirectory('game');
  const shotsDir = requireDirectory('screenshots');
  mkdirSync(outputDir, { recursive: true });
  const gameFiles = copyTree(gameDir, join(outputDir, 'game'));
  const shotFiles = copyTree(shotsDir, join(outputDir, 'screenshots'));
  if (shotFiles < 3 || shotFiles > 4) {
    throw new Error('screenshots/ must hold 3 or 4 images, found ' + shotFiles);
  }
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    'lanterndeep: copied ' + gameFiles + ' game files and ' + shotFiles +
    ' screenshots; dossier.json is ' + dossier.length + ' bytes',
  );
}

main();
