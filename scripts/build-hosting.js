#!/usr/bin/env node
/**
 * Compila las tres webs en modo producción y las reúne en un solo sitio de Firebase Hosting:
 *
 *   dist/hosting/          ← landing-page (punto de entrada: https://stu-calima.web.app)
 *   dist/hosting/app/      ← user-web     (pasajero, baseHref /app/)
 *   dist/hosting/admin/    ← admin-web    (administrador, baseHref /admin/)
 *
 * Uso: npm run build:prod   (o node scripts/build-hosting.js --skip-build para solo reunir)
 */
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist', 'hosting');

const apps = [
  { project: 'landing-page', target: '' },
  { project: 'user-web', target: 'app' },
  { project: 'admin-web', target: 'admin' },
];

/** El builder "application" deja los archivos en /browser; el builder "browser", en la raíz. */
function outputDir(project) {
  const base = path.join(root, 'dist', 'apps', project);
  const browser = path.join(base, 'browser');
  return fs.existsSync(path.join(browser, 'index.html')) ? browser : base;
}

if (!process.argv.includes('--skip-build')) {
  for (const { project } of apps) {
    console.log(`\n▶ Compilando ${project} (production)…`);
    execSync(`npx nx run ${project}:build:production --skip-nx-cache`, { cwd: root, stdio: 'inherit' });
  }
}

fs.rmSync(out, { recursive: true, force: true });
for (const { project, target } of apps) {
  const source = outputDir(project);
  if (!fs.existsSync(path.join(source, 'index.html'))) {
    throw new Error(`No se encontró index.html de ${project} en ${source}`);
  }
  const destination = path.join(out, target);
  fs.cpSync(source, destination, { recursive: true });
  console.log(`✔ ${project} → dist/hosting/${target}`);
}

// Sitio anterior del panel (stu-calima-admin.web.app): solo redirige a /admin (ver firebase.json).
const redirectDir = path.join(root, 'dist', 'hosting-admin-redirect');
fs.rmSync(redirectDir, { recursive: true, force: true });
fs.mkdirSync(redirectDir, { recursive: true });
fs.writeFileSync(
  path.join(redirectDir, 'index.html'),
  '<!doctype html><meta http-equiv="refresh" content="0; url=https://stu-calima.web.app/admin/">',
);

console.log('\nSitio listo en dist/hosting');
