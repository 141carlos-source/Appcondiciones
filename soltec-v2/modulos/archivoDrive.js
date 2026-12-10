// SOLTEC V2 · Sube a Google Drive (carpeta de la obra) los PDF que genera la app y se guardan en el aviso.
// Va por el servicio de Google de la empresa (Empresa › Envío automático), así funciona igual desde el móvil.
// Lo subido queda en el historial del aviso (se sincroniza), y así no lo vuelve a subir otro dispositivo.

import { leerEmpresa } from './empresa.js';
import { llamar, servicioListo } from '../core/servicioGoogle.js';
import { carpetaDeAviso, pendientesDrive, textoSubida } from '../core/archivoDrive.js';

export const driveActivo = (empresa) => servicioListo(empresa) && !!empresa?.envio?.drive;
const META_HECHOS = 'driveSubidos';

const aBase64 = (blob) => new Promise((ok, mal) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => mal(new Error('No se pudo leer el PDF'));
  r.readAsDataURL(blob);
});

/** Sube los PDF pendientes de un aviso. Devuelve cuántos ha subido. */
export async function subirAviso(app, id, { empresa } = {}) {
  empresa = empresa || await leerEmpresa(app);
  if (!driveActivo(empresa)) return 0;
  const reg = await app.storage.get(id);
  if (!reg || reg.deleted || reg.type !== 'aviso') return 0;
  const hechos = (await app.storage.getMeta(META_HECHOS)) || {};
  if (!pendientesDrive(reg.data, hechos, empresa.envio.driveDesde || '').length) return 0;
  // Lo que ya subió otro dispositivo queda en el historial del aviso
  for (const ev of await app.storage.history(id)) if (ev.data?.kind === 'drive' && ev.data.hash) hechos[ev.data.hash] = hechos[ev.data.hash] || { ev: true };
  const pend = pendientesDrive(reg.data, hechos, empresa.envio.driveDesde || '');
  if (!pend.length) return 0;
  const carpeta = carpetaDeAviso(reg.data);
  if (!carpeta) return 0; // sin dirección no se sabe a qué carpeta va
  let n = 0;
  for (const f of pend) {
    const blob = await app.storage.getFileBlob(f.hash);
    if (!blob) continue; // aún no ha llegado a este dispositivo
    const r = await llamar(empresa.envio.url, { accion: 'archivo', clave: empresa.envio.clave, carpeta, nombre: f.name, mime: 'application/pdf', datos: await aBase64(blob) });
    hechos[f.hash] = { anio: r.anio, carpeta: r.carpeta, t: new Date().toISOString() };
    await app.storage.setMeta(META_HECHOS, hechos);
    await app.storage.addEvent(id, 'drive', textoSubida(r, f.name), { hash: f.hash, carpeta: r.carpeta, anio: r.anio });
    n++;
  }
  return n;
}

/** Vigila los avisos guardados en este dispositivo y sube sus PDF nuevos (con reintentos si no hay conexión). */
export function iniciarArchivoDrive(app) {
  const cola = new Set();
  let timer = null, trabajando = false;
  const programar = (ms = 3000) => { clearTimeout(timer); timer = setTimeout(trabajar, ms); };
  async function trabajar() {
    if (trabajando || !navigator.onLine) return;
    trabajando = true;
    try {
      const empresa = await leerEmpresa(app);
      if (!driveActivo(empresa)) { cola.clear(); return; }
      for (const id of [...cola]) {
        try { await subirAviso(app, id, { empresa }); cola.delete(id); } catch (err) { console.warn('Drive:', err.message); app.estado && (app.estado.drive = err.message); }
      }
    } finally { trabajando = false; }
    if (cola.size) programar(60000); // lo que falló se reintenta en un minuto
  }
  const repasar = async () => { for (const r of await app.storage.list('aviso')) cola.add(r.id); programar(1000); };
  app.storage.subscribe((c) => {
    if (c.type === 'aviso' && c.id) { cola.add(c.id); programar(); }
    else if (c.sync && (c.sync.bajados)) repasar(); // PDF que llegan de otro dispositivo que no tenía conexión con Google
  });
  window.addEventListener('online', () => repasar());
  setTimeout(repasar, 8000);
  return { repasar, subirAviso: (id) => subirAviso(app, id) };
}
