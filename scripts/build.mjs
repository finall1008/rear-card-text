import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

async function copyDirFiles(srcDir, dstDir) {
  await fs.mkdir(dstDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirFiles(src, dst);
    } else if (entry.isFile()) {
      await fs.copyFile(src, dst);
    }
  }
}

async function collectFiles(dir, relBase, out) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await collectFiles(abs, rel, out);
    } else if (entry.isFile()) {
      out.push({ rel, abs });
    }
  }
}

async function stageSource() {
  const cardDir = path.join(root, 'card');
  const webrootDir = path.join(root, 'webroot');
  await fs.rm(cardDir, { recursive: true, force: true });
  await fs.rm(webrootDir, { recursive: true, force: true });

  await copyDirFiles(path.join(root, 'src/card'), cardDir);
  await copyDirFiles(path.join(root, 'src/webui'), webrootDir);

  const sharedRenderer = path.join(root, 'src/shared/renderer.js');
  await fs.copyFile(sharedRenderer, path.join(cardDir, 'renderer.js'));
  await fs.copyFile(sharedRenderer, path.join(webrootDir, 'renderer.js'));
}

async function loadToolchain() {
  try {
    const [{ transformAsync }, { default: asyncToGenerator }, { zipSync }] = await Promise.all([
      import('@babel/core'),
      import('@babel/plugin-transform-async-to-generator'),
      import('fflate')
    ]);
    return {
      async compileScript(source, rel) {
        try {
          const result = await transformAsync(source, {
            babelrc: false,
            configFile: false,
            sourceType: 'script',
            compact: false,
            sourceMaps: false,
            plugins: [asyncToGenerator]
          });
          return result.code;
        } catch (error) {
          throw new Error(`Compile failed ${rel}: ${error.message}`);
        }
      },
      zipSync
    };
  } catch (error) {
    if (error && error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    const { compileScript } = await import('../../rear-card-bridge/tools/card-build/src/compile.js');
    const { zipSync } = await import('../../rear-card-bridge/tools/card-build/node_modules/fflate/esm/index.mjs');
    return { compileScript, zipSync };
  }
}

async function build() {
  await stageSource();
  const { compileScript, zipSync } = await loadToolchain();

  const manifest = JSON.parse(await fs.readFile(path.join(root, 'module.json'), 'utf8'));
  const outPath = path.join(root, 'dist', `rear-card-text-${manifest.version}.zip`);

  const files = [];
  for (const name of ['module.json', 'icon.png', 'preview.png']) {
    const abs = path.join(root, name);
    try {
      const stat = await fs.stat(abs);
      if (stat.isFile()) files.push({ rel: name, abs });
    } catch (_) {}
  }
  for (const dirName of ['card', 'webroot']) {
    await collectFiles(path.join(root, dirName), dirName, files);
  }
  files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  const entries = {};
  for (const { rel, abs } of files) {
    let data = await fs.readFile(abs);
    if (rel.startsWith('card/') && rel.endsWith('.js')) {
      const compiled = await compileScript(data.toString('utf8'), rel);
      data = Buffer.from(compiled, 'utf8');
      await fs.writeFile(abs, data);
    }
    entries[rel] = new Uint8Array(data);
  }

  const zipBytes = zipSync(entries);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, zipBytes);

  const entryNames = Object.keys(entries);
  console.log(`Built ${path.relative(root, outPath)} (${entryNames.length} entries):`);
  for (const name of entryNames) {
    console.log(`  - ${name}`);
  }
}

build().catch((error) => {
  console.error(error);
  process.exit(1);
});
