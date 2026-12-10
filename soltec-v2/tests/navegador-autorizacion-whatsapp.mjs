// Prueba en Chromium (tamaño móvil): menú «Más» visible entero, enviar la autorización por WhatsApp y tensiones nuevas.
// Uso: node tests/navegador-autorizacion-whatsapp.mjs
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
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
  // Tamaño de móvil, pero con ratón (en el móvil de verdad se usa el menú de compartir)
  const { viewport, userAgent } = devices['Pixel 7'];
  const ctx = await browser.newContext({ viewport, userAgent, acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errores = [], abiertas = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('dialog', (d) => d.accept());
  ctx.on('page', async (p) => { abiertas.push(p.url()); await p.close().catch(() => {}); });
  await ctx.route(/wa\.me/, (r) => { abiertas.push(r.request().url()); r.abort(); });
  const base = `http://localhost:${pWeb}/index.html`;
  await page.goto(base);
  await page.waitForFunction(() => window.soltec?.storage);
  const id = await page.evaluate(async () => (await window.soltec.storage.save('aviso', { lleva: { condiciones: 'si', boletin: 'si' }, numero: '2026-0089', cliente: { nombre: 'Luis Pérez', nif: '12345678Z', telefono: '600 123 123' }, suministro: { direccion: 'Calle Mayor', numero: '1', poblacion: 'Zaragoza', provincia: 'Zaragoza' } })).id);
  await page.goto(base + '#/aviso/' + id);

  // Tensiones
  const ops = await page.$$eval('select[data-ruta="electrico.tension"] option, #f-electrico-tension option', (o) => o.map((x) => x.textContent));
  const sel = ops.length ? null : await page.$('select:has(option[value="3x230"])');
  const textos = ops.length ? ops : await sel.$$eval('option', (o) => o.map((x) => x.textContent));
  assert.deepEqual(textos, ['—', '230 V (monofásico)', 'II x 230 V', 'III x 230 V (trifásico)', 'III x 400 V (trifásico)']);
  ok('Tensión: 230 V, II x 230 V, III x 230 V y III x 400 V');

  await page.click('summary:has-text("Autorización de representatividad")');
  await page.click('#abrir-autorizacion');
  const frame = await (async () => { for (;;) { const fr = page.frame({ url: /autorizacion\.html/ }); if (fr) return fr; await page.waitForTimeout(100); } })();
  await frame.waitForFunction(() => window.SoltecAutorizacion && window.SoltecAutorizacion.getData().sol_nombre);

  await frame.click('#bMas');
  const r = await frame.evaluate(() => { const x = document.querySelector('#mMas .pop').getBoundingClientRect(); return { l: x.left, r: x.right, w: document.documentElement.clientWidth }; });
  assert.ok(r.l >= 0 && r.r <= r.w, `el menú «Más» se ve entero (${Math.round(r.l)}–${Math.round(r.r)} de ${r.w})`);
  await frame.click('#bMas');
  ok('En el móvil el menú «Más» se ve entero');

  await frame.click('#bWhatsapp');
  await frame.waitForSelector('#mWhatsapp');
  assert.equal(await frame.inputValue('#waTel'), '600 123 123');
  assert.match(await frame.inputValue('#waTexto'), /autorización de representatividad/);
  await frame.fill('#waTel', '12');
  await frame.click('#bEnviarWa');
  assert.match(await frame.textContent('#waErr'), /móvil/);
  await frame.fill('#waTel', '611 222 333');
  ok('«WhatsApp»: móvil del cliente por defecto, editable y comprobado');

  const [desc] = await Promise.all([page.waitForEvent('download'), frame.click('#bEnviarWa')]);
  assert.match(desc.suggestedFilename(), /^AUTORIZACION_REPRESENTATIVIDAD_LUIS_PEREZ\.pdf$/);
  assert.equal(readFileSync(await desc.path()).subarray(0, 5).toString(), '%PDF-');
  await frame.waitForFunction(() => /se abre WhatsApp/.test(document.getElementById('waInfo').textContent));
  for (let i = 0; i < 30 && !abiertas.some((u) => /wa\.me\/34611222333\?text=/.test(u)); i++) await page.waitForTimeout(100);
  assert.ok(abiertas.some((u) => /wa\.me\/34611222333\?text=/.test(u)), 'abre WhatsApp para ese móvil: ' + abiertas.join(' '));
  const dd = await frame.evaluate(() => window.SoltecAutorizacion.getData());
  assert.equal(dd.env_wa_tel, '611 222 333');
  assert.ok(dd.env_wa_fecha);
  ok('Descarga el PDF y abre WhatsApp con el mensaje para ese móvil; queda anotado el envío');

  await frame.click('#mWhatsapp [data-a="x"]');
  await page.click('#volver-autorizacion');
  await page.waitForFunction(() => /enviada por WhatsApp a 611 222 333/.test(document.getElementById('autorizacion-resumen')?.textContent || ''));
  ok('La ficha del aviso muestra a quién y cuándo se envió por WhatsApp');

  assert.deepEqual(errores, []);
  ok('Sin errores en la consola');
} catch (e) {
  console.error('✗', e.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  web.kill();
}
