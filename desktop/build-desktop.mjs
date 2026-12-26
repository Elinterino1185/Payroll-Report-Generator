import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const buildDir = path.join(__dirname, 'build');

const require = createRequire(import.meta.url);
const esbuild = require(path.join(rootDir, 'node_modules', 'esbuild'));

async function main() {
  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(buildDir, { recursive: true });

  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(__dirname, 'main.cjs')],
      outfile: path.join(buildDir, 'main.cjs'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      external: ['electron', 'electron-updater'],
      minify: true,
      legalComments: 'none',
    }),
    esbuild.build({
      entryPoints: [path.join(__dirname, 'preload.cjs')],
      outfile: path.join(buildDir, 'preload.cjs'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      external: ['electron'],
      minify: true,
      legalComments: 'none',
    }),
    esbuild.build({
      entryPoints: [path.join(rootDir, 'server.ts')],
      outfile: path.join(buildDir, 'server.cjs'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      packages: 'external',
      minify: true,
      legalComments: 'none',
    }),
  ]);

  console.log('Bundled & minified desktop runtime into desktop/build/');
}

main().catch((err) => {
  console.error('Desktop bundle build failed:', err);
  process.exit(1);
});
