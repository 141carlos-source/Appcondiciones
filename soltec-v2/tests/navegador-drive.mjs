// Prueba en Chromium: los PDF del aviso van a la carpeta de Google Drive de la obra (servicio de Google simulado).
// Uso: node tests/navegador-drive.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const libre = () => new Promise((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const ok = (t) => console.log('✓ ' + t);
const pWeb = await libre();
const web = spawn('python3', ['-m', 'http.server', String(pWeb), '--bind', '127.0.0.1'], { cwd: raiz, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${pWeb}/index.html`); await r.arrayBuffer(); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 1000 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('dialog', (d) => d.accept());
  const DEP = 'AKfycbz' + 'Q'.repeat(65), CLAVE = 'clave-de-prueba-1234567890';
  const subidos = [];
  let version = 1;
  await ctx.route('https://script.google.com/**', async (route) => {
    const json = (j) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(j) });
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.clave !== CLAVE) return json({ ok: false, error: 'clave' });
    if (b.accion === 'prueba') return json({ ok: true, cuenta: 'empresa@gmail.com', correosHoy: 99 });
    if (b.accion === 'logo') return json({ ok: true });
    if (version < 2) return json({ ok: false, error: 'accion' });
    if (b.accion === 'drive') return json({ ok: true, carpeta: 'SOLTEC/…/TRAMITACIONES/Carlos', anio: '2026', existeAnio: true });
    if (b.accion === 'archivo') { subidos.push(b); return json({ ok: true, anio: '2026', carpeta: 'padre manjon  16', nueva: false }); }
    return json({ ok: false, error: 'accion' });
  });
  const base = `http://localhost:${pWeb}/index.html`;
  await page.goto(base + '#/inicio');
  await page.waitForFunction(() => window.soltec?.storage && window.soltec.drive);
  const id = await page.evaluate(async ({ DEP, CLAVE }) => {
    const s = window.soltec.storage;
    await s.save('config', { empresa: { nombre: 'M. A. SOLTEC SL' }, envio: { url: `https://script.google.com/macros/s/${DEP}/exec`, clave: CLAVE } }, { id: 'empresa' });
    const viejo = await s.putFile({ name: 'MEMORIA_VIEJA.pdf', mime: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4 viejo') });
    return (await s.save('aviso', { lleva: { condiciones: 'si', boletin: 'si' }, numero: '2026-0141', cliente: { nombre: 'LUIS PÉREZ', nif: '12345678Z' }, suministro: { direccion: 'CALLE PADRE MANJÓN', numero: '16', poblacion: 'ZARAGOZA', provincia: 'ZARAGOZA' }, archivos: [{ tipo: 'memoria', ...viejo, addedAt: '2026-01-01T00:00:00.000Z' }] })).id;
  }, { DEP, CLAVE });

  // Empresa: con el código antiguo de Google no se activa
  await page.goto(base + '#/empresa');
  await page.waitForSelector('#drive-activo', { state: 'attached' }); await page.evaluate(() => { document.getElementById('bloque-envio').open = true; });
  await page.click('#drive-activo');
  await page.waitForSelector('#drive-resultado .aviso.err');
  assert.match(await page.textContent('#drive-resultado'), /código del servicio de Google es el antiguo/);
  assert.equal(await page.isChecked('#drive-activo'), false);
  ok('Con el código antiguo del servicio de Google avisa de que hay que actualizarlo');

  version = 2;
  await page.click('#drive-activo');
  await page.waitForSelector('#drive-ok');
  await page.waitForFunction(() => window.soltec.storage.get('empresa').then((r) => r.data.envio.drive && r.data.envio.driveDesde));
  ok('Se activa «Guardar los PDF nuevos en Google Drive» tras comprobar la carpeta');

  // Los PDF de antes de activarlo no se suben; los nuevos sí
  await page.evaluate(async (id) => {
    const s = window.soltec.storage, r = await s.get(id);
    const f = await s.putFile({ name: 'MEMORIA_CALLE_PADRE_MANJON_16.pdf', mime: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4 memoria nueva') });
    await s.save('aviso', { ...r.data, archivos: [...r.data.archivos, { tipo: 'memoria', ...f }, { tipo: 'boletin', ...f, hash: 'x' }] }, { id });
  }, id);
  for (let i = 0; i < 80 && !subidos.length; i++) await page.waitForTimeout(100);
  assert.equal(subidos.length, 1, 'solo la memoria nueva');
  assert.equal(subidos[0].carpeta, 'PADRE MANJÓN 16');
  assert.equal(subidos[0].nombre, 'MEMORIA_CALLE_PADRE_MANJON_16.pdf');
  assert.equal(atob(subidos[0].datos), '%PDF-1.4 memoria nueva');
  await page.waitForFunction(async (id) => (await window.soltec.storage.history(id)).some((e) => e.data.kind === 'drive' && /2026 › padre manjon {2}16 › MEMORIA_CALLE_PADRE_MANJON_16\.pdf/.test(e.data.text)), id);
  ok('Memoria nueva a Drive: carpeta «PADRE MANJÓN 16» del año; queda en el historial del aviso');

  await page.evaluate((id) => window.soltec.drive.subirAviso(id), id);
  assert.equal(subidos.length, 1, 'no se repite');
  ok('No se vuelve a subir lo ya subido');

  // Autorización: «Guardar el PDF en el aviso» → al aviso y a Drive
  await page.goto(base + '#/aviso/' + id);
  await page.click('summary:has-text("Autorización de representatividad")');
  await page.click('#abrir-autorizacion');
  const frame = await (async () => { for (;;) { const fr = page.frame({ url: /autorizacion\.html/ }); if (fr) return fr; await page.waitForTimeout(100); } })();
  await frame.waitForFunction(() => window.SoltecAutorizacion && window.SoltecAutorizacion.getData().sol_nombre);
  await frame.click('#bMas');
  await frame.click('#bPdfAviso');
  await frame.waitForFunction(() => /guardado en el aviso/i.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 30000 });
  await page.click('#volver-autorizacion');
  for (let i = 0; i < 150 && subidos.length < 2; i++) await page.waitForTimeout(100);
  assert.equal(subidos.length, 2, 'la autorización también');
  assert.equal(subidos[1].nombre, 'AUTORIZACION_CALLE_PADRE_MANJON_16.pdf');
  assert.equal(atob(subidos[1].datos).slice(0, 5), '%PDF-');
  const tipos = await page.evaluate(async (id) => (await window.soltec.storage.get(id)).data.archivos.map((a) => a.tipo), id);
  assert.ok(tipos.includes('autorizacion'));
  ok('Autorización: «Guardar el PDF en el aviso» la deja en el aviso y en la carpeta de Drive');

  assert.deepEqual(errores, []);
  ok('Sin errores en la consola');
} catch (e) {
  console.error('✗', e.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  web.kill();
}
