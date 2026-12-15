// Prueba en Chromium: boletín y condiciones en el aviso (¿los lleva?, guardar los PDF) y el correo de
// contrato con el boletín y las condiciones adjuntos.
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
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${pWeb}/index.html`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 1200 } })).newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  const base = `http://localhost:${pWeb}/`;
  await page.goto(base + 'index.html#/inicio');
  await page.waitForFunction(() => window.soltec?.storage);
  const id = await page.evaluate(async () => (await window.soltec.storage.save('aviso', { numero: '2026-0050', cliente: { nombre: 'ANA GIL', nif: '12345678Z' }, suministro: { direccion: 'CALLE MAYOR', numero: '1', cp: '50001', poblacion: 'ZARAGOZA', provincia: 'ZARAGOZA', cups: 'ES0031408137891001FE0F' }, electrico: {}, docs: {} })).id);
  const pdf = await page.evaluate(async () => { const { cargarPdfLib } = await import('./modulos/comunicaciones.js'); const P = await cargarPdfLib(); const d = await P.PDFDocument.create(); d.addPage(); return Array.from(await d.save()); });
  const buffer = Buffer.from(pdf);
  await page.goto(base + 'index.html#/aviso/' + id);
  await page.waitForSelector('#f-cliente-nombre', { state: 'attached' });
  const orden = await page.$$eval('main details.card > summary', (s) => s.map((x) => x.textContent));
  assert.deepEqual(orden.slice(0, 3), ['Cliente y suministro', 'Solicitudes y comunicaciones', 'Plano de situación y fotografías']);
  ok('Orden: cliente y suministro, solicitudes y comunicaciones, plano y fotografías');

  // Aviso antiguo sin marcar qué lleva: los apartados con datos se ven; los vacíos, ocultos
  const viejo = await page.evaluate(async () => (await window.soltec.storage.save('aviso', { numero: '2025-0900', cliente: { nombre: 'VIEJO' }, condiciones: { ref: '0000412345', pdfs: [] }, electrico: { tension: '230', iga: '40' } })).id);
  await page.goto(base + 'index.html#/aviso/' + viejo);
  await page.waitForSelector('#f-cliente-nombre', { state: 'attached' });
  await page.waitForSelector('details[data-apartado="condiciones"]:not([hidden])', { timeout: 5000 });
  for (const k of ['electrico', 'memoria', 'cuadros', 'plano', 'autorizacion']) assert.ok(await page.isHidden(`details[data-apartado="${k}"]`), 'oculto: ' + k);
  assert.ok(await page.isHidden('[data-apartado="ubicacion"]'));
  ok('Avisos antiguos sin marcar: se ocultan; solo se ven los apartados con documentos (condiciones, cuadro, memoria, autorización)');
  await page.goto(base + 'index.html#/aviso/' + id);
  await page.waitForSelector('#f-cliente-nombre', { state: 'attached' });

  await page.click('summary:has-text("Cliente y suministro")');
  await page.selectOption('#lleva-condiciones', 'no');
  assert.equal(await page.inputValue('#doc-condiciones'), 'na');
  assert.equal(await page.inputValue('#doc-autorizacion'), 'na', 'sin condiciones, la autorización no aplica');
  for (const k of ['ubicacion', 'plano', 'electrico', 'memoria', 'autorizacion', 'condiciones', 'cuadros']) assert.ok(await page.isHidden(`[data-apartado="${k}"]`), 'oculto: ' + k);
  assert.match(await page.textContent('#apartados-ocultos'), /No lleva condiciones: se ocultan/);
  await page.selectOption('#lleva-condiciones', 'si');
  assert.equal(await page.inputValue('#doc-condiciones'), 'pendiente');
  assert.equal(await page.inputValue('#doc-autorizacion'), 'pendiente');
  for (const k of ['plano', 'memoria', 'cuadros']) assert.ok(await page.isVisible(`details[data-apartado="${k}"]`), 'visible: ' + k);
  // Sin boletín: CUPS y catastro fuera de pendientes; memoria, autorización y condiciones bloqueadas
  await page.fill('#f-suministro-cups', '');
  await page.selectOption('#lleva-boletin', 'no');
  const pendientes = async () => page.$$eval('.campo.pend[data-campo]', (c) => c.map((x) => x.dataset.campo));
  assert.ok(!(await pendientes()).includes('suministro.cups') && !(await pendientes()).includes('suministro.refCatastral'));
  assert.ok(await page.isVisible('details[data-apartado="memoria"]'), 'con condiciones = Sí se ve todo aunque no lleve boletín');
  await page.selectOption('#lleva-condiciones', '');
  for (const k of ['plano', 'electrico', 'memoria', 'condiciones', 'cuadros']) assert.ok(await page.isHidden(`details[data-apartado="${k}"]`), 'sin boletín ni condiciones, oculto: ' + k);
  assert.match(await page.textContent('#apartados-ocultos'), /No lleva boletín/);
  await page.selectOption('#lleva-condiciones', 'si');
  // Sin boletín y sin contrato: potencia y tensión no pendientes; solo cuenta la ficha
  await page.selectOption('#lleva-contrato', 'no');
  assert.equal(await page.inputValue('#doc-contrato'), 'na');
  const pend2 = await pendientes();
  assert.ok(!pend2.includes('electrico.potenciaKw') && !pend2.includes('electrico.tension'), pend2.join());
  const resumenTxt = await page.textContent('main');
  assert.doesNotMatch(resumenTxt, /Boletín \/ memoria CNMC: \d+ pendiente/);
  assert.doesNotMatch(resumenTxt, /Contrato: \d+ pendiente/);
  await page.selectOption('#lleva-contrato', 'si');
  assert.equal(await page.inputValue('#doc-contrato'), 'pendiente');
  ok('Sin boletín y sin contrato: potencia y tensión no quedan pendientes; «Contrato: ¿lo lleva?» = No lo marca «No aplica»');
  await page.selectOption('#lleva-boletin', 'si');
  assert.ok((await pendientes()).includes('suministro.cups'), 'con boletín vuelve a pedir el CUPS');
  assert.ok(await page.isVisible('details[data-apartado="memoria"]'));
  await page.fill('#f-suministro-cups', 'ES0031408137891001FE0F');
  ok('Sin boletín: CUPS y referencia catastral no salen en pendientes; sin boletín ni condiciones, los apartados se ocultan');
  ok('Cliente: «Condiciones ¿las lleva?» = No oculta sus apartados (y la autorización no aplica)');

  // Desplegable «Condiciones PDF, boletín C0004 y certificado de tierra» (ya no hay «Certificados»)
  const titulos = await page.$$eval('main details.card > summary', (s) => s.map((x) => x.textContent));
  assert.ok(titulos.includes('Condiciones PDF, boletín C0004 y certificado de tierra'));
  assert.ok(!titulos.includes('Certificados'));
  await page.click('summary:has-text("boletín C0004 y certificado de tierra")');
  assert.ok(await page.isVisible('#ct-medida'), 'el certificado de tierra está en el desplegable');
  await page.setInputFiles('#subir-boletin', { name: 'BOLETIN_CIE.pdf', mimeType: 'application/pdf', buffer });
  await page.waitForSelector('#lista-boletin:has-text("BOLETIN_CIE.pdf")');
  assert.equal(await page.inputValue('#doc-boletin'), 'recibido');
  await page.waitForSelector('#lista-boletin-condiciones:has-text("BOLETIN_CIE.pdf")', { state: 'attached' });
  assert.ok(await page.$('#btn-subir-boletin-condiciones'), '«Condiciones y trámite» también tiene el boletín C0004');
  const pdf2 = Buffer.concat([buffer, Buffer.from('\n% condiciones')]);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btn-subir-condiciones')]);
  await chooser.setFiles({ name: 'CONDICIONES.pdf', mimeType: 'application/pdf', buffer: pdf2 });
  await page.waitForFunction(() => document.querySelector('#doc-condiciones').value === 'recibido');
  await page.waitForSelector('#lista-condiciones-docs:has-text("CONDICIONES.pdf")');
  await page.click('#guardar');
  let a;
  for (let i = 0; i < 30; i++) { a = await page.evaluate(async (aid) => (await window.soltec.storage.get(aid)).data, id); if (a.archivos?.some((x) => x.tipo === 'boletin') && a.condiciones?.pdfs?.length) break; await page.waitForTimeout(200); }
  assert.equal(a.lleva.boletin, 'si');
  assert.equal(a.lleva.condiciones, 'si');
  assert.equal(a.docs.boletin, 'recibido');
  assert.equal(a.docs.condiciones, 'recibido');
  assert.ok(a.archivos.some((x) => x.tipo === 'boletin' && x.name === 'BOLETIN_CIE.pdf'));
  assert.equal(a.condiciones.pdfs.length, 1);
  ok('En el aviso se guardan el boletín y las condiciones (PDF) y quedan «Recibido»');

  await page.goto(base + 'index.html#/aviso/' + id);
  await page.click('summary:has-text("Solicitudes y comunicaciones")');
  await page.click('#btn-correo-contrato');
  await page.waitForSelector('#correo-adjuntos');
  const marcados = await page.$$eval('#correo-adjuntos li', (li) => li.filter((l) => l.querySelector('input').checked).map((l) => l.textContent));
  assert.ok(marcados.some((t) => t.includes('BOLETIN_CIE.pdf')), 'boletín adjunto');
  assert.ok(marcados.some((t) => t.includes('CONDICIONES.pdf')), 'condiciones adjuntas');
  ok('Correo de contrato: el boletín y las condiciones van adjuntos');

  assert.deepEqual(errores, []);
  ok('Sin errores en la consola');
} catch (e) {
  console.error('✗', e.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  web.kill();
}
