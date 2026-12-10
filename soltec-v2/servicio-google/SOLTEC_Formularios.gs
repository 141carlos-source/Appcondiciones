/**
 * SOLTEC V2 · Servicio de formularios (Google Apps Script, en tu propia cuenta de Google).
 *
 * Hace cuatro cosas para la app SOLTEC V2:
 *   1. Guarda los datos del formulario del cliente CIFRADOS y da un código corto, para que el enlace
 *      que se envía por WhatsApp o correo sea corto. La clave para leerlos solo va en el enlace:
 *      aquí se guarda un texto ilegible. Se borran solos a los 90 días.
 *   2. Envía el correo al cliente desde tu Gmail, con el botón «ABRIR FORMULARIO AQUÍ» y tu logo.
 *   3. Guarda en tu Google Drive los PDF que genera la app (memoria, autorización, unifilar…):
 *      CARPETA_TRAMITACIONES › año en curso (se crea si no existe) › carpeta de la dirección.
 *   4. Cada 15 minutos mira los correos de e-distribución (distribución y conexiones) y, si la dirección
 *      del correo coincide con una carpeta del año, guarda allí los adjuntos.
 *
 * INSTALACIÓN (una vez):
 *   1. Entra en https://script.google.com con tu cuenta de Google › «Nuevo proyecto».
 *   2. Borra lo que haya y pega TODO este archivo. Ponle de nombre «SOLTEC Formularios».
 *      Configuración del proyecto (ruedecita) › marca «Mostrar el archivo de manifiesto appsscript.json»,
 *      y en appsscript.json pega el archivo appsscript.json que va junto a este (permisos de enviar correo).
 *   3. En la línea CLAVE de abajo, pega la clave que te da la app (Empresa › Envío automático).
 *   4. Guarda (icono del disquete). Pulsa «Implementar» › «Nueva implementación» › tipo «Aplicación web».
 *        Ejecutar como: Yo   ·   Quién tiene acceso: Cualquier usuario
 *      Pulsa «Implementar» y «Autorizar acceso» (Google avisa de que la app no está verificada:
 *      «Configuración avanzada» › «Ir a SOLTEC Formularios»; es tu propio código).
 *   5. Arriba, en la lista de funciones, elige «autorizar» y pulsa «Ejecutar»: acepta los permisos
 *      (enviar correos, Google Drive y leer Gmail). Además deja programada la revisión de correos
 *      cada 15 minutos. Si no lo haces, «Probar» dice «No tienes permiso…».
 *   6. Copia la «URL de la aplicación web» (termina en /exec) y pégala en la app. Pulsa «Probar».
 *
 * Si cambias este código: «Implementar» › «Gestionar implementaciones» › editar › versión «Nueva».
 * Al pasar de la versión 1 a la 2: pega también el appsscript.json nuevo y vuelve a ejecutar «autorizar».
 */

const CLAVE = 'PEGA-AQUI-LA-CLAVE-DE-LA-APP';
const VERSION = 2;
// Carpeta de las tramitaciones dentro de «Mi unidad» (G:\Mi unidad\...). Dentro van las carpetas de cada año.
const CARPETA_TRAMITACIONES = 'SOLTEC/SOLTEC/SOLTEC/CARLOS SOLTEC/BOLETINES/TRAMITACIONES/Carlos';
// Correos de e-distribución que se revisan (remitentes de distribución y de conexiones)
const BUSQUEDA_CORREOS = 'from:(sc.enel.com OR edistribucion OR conexiones.edistribucion) has:attachment newer_than:10d';
const MAX_ARCHIVO = 25 * 1024 * 1024;
const DIAS = 90;            // los formularios se borran solos pasado este tiempo
const MAX_DATOS = 8500;     // tamaño máximo de unos datos (límite de Google: 9 KB por valor)

/** Ejecútala una vez desde el editor (botón «Ejecutar») para dar los permisos de enviar correos. */
function autorizar() {
  Logger.log('Permisos correctos. Correos que puedes enviar hoy: ' + MailApp.getRemainingDailyQuota());
  Logger.log('Carpeta de tramitaciones: ' + carpetaBase().getName());
  instalarRevisionCorreos();
  Logger.log('Revisión de correos de e-distribución programada cada 15 minutos.');
}

/** Programa revisarCorreos cada 15 minutos (sin duplicar). */
function instalarRevisionCorreos() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'revisarCorreos') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('revisarCorreos').timeBased().everyMinutes(15).create();
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const props = PropertiesService.getScriptProperties();
  if (p.id) {
    const v = props.getProperty('f_' + limpiarId(p.id));
    if (!v) return json({ ok: false, error: 'caducado' });
    return json({ ok: true, datos: JSON.parse(v).d });
  }
  if (p.logo) return json({ ok: true, logo: props.getProperty('logo') || '' });
  return json({ ok: true, servicio: 'SOLTEC Formularios', version: VERSION });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'datos' }); }
  if (!CLAVE || CLAVE.indexOf('PEGA-AQUI') === 0 || b.clave !== CLAVE) return json({ ok: false, error: 'clave' });
  const props = PropertiesService.getScriptProperties();
  try {
    if (b.accion === 'prueba') {
      return json({ ok: true, cuenta: Session.getEffectiveUser().getEmail(), correosHoy: MailApp.getRemainingDailyQuota(), version: VERSION });
    }
    if (b.accion === 'archivo') {
      return json(Object.assign({ ok: true }, guardarArchivo(b)));
    }
    if (b.accion === 'drive') {
      const base = carpetaBase(), anio = String(new Date().getFullYear());
      return json({ ok: true, carpeta: CARPETA_TRAMITACIONES, anio: anio, existeAnio: base.getFoldersByName(anio).hasNext(), version: VERSION });
    }
    if (b.accion === 'logo') {
      if (String(b.logo || '').length > MAX_DATOS) return json({ ok: false, error: 'logo grande' });
      props.setProperty('logo', String(b.logo || ''));
      return json({ ok: true });
    }
    if (b.accion === 'guardar') {
      const datos = String(b.datos || '');
      if (!datos || datos.length > MAX_DATOS) return json({ ok: false, error: 'tamaño' });
      limpiarCaducados(props);
      let id;
      do { id = nuevoId(); } while (props.getProperty('f_' + id));
      props.setProperty('f_' + id, JSON.stringify({ d: datos, t: Date.now() }));
      return json({ ok: true, id: id });
    }
    if (b.accion === 'correo') {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.para || ''))) return json({ ok: false, error: 'destinatario' });
      const op = { htmlBody: String(b.html || ''), name: String(b.nombre || 'SOLTEC') };
      if (b.responder) op.replyTo = String(b.responder);
      const logo = props.getProperty('logo');
      if (logo && op.htmlBody.indexOf('cid:logo') >= 0) {
        const m = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(logo);
        if (m) op.inlineImages = { logo: Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], 'logo') };
      }
      MailApp.sendEmail(String(b.para), String(b.asunto || ''), String(b.texto || ''), op);
      return json({ ok: true });
    }
    return json({ ok: false, error: 'accion' });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------------------------------------------------------------- Google Drive: carpetas por dirección
/** Tipos de vía que no cuentan para comparar direcciones («CL PADRE MANJON 16» = «padre manjon 16»). */
const TIPOS_VIA = ['C', 'CL', 'CALLE', 'CALL', 'AV', 'AVD', 'AVDA', 'AVENIDA', 'PZ', 'PZA', 'PL', 'PLAZA', 'PS', 'PSO', 'PASEO', 'CR', 'CTRA', 'CARRETERA',
  'CM', 'CMNO', 'CAMINO', 'UR', 'URB', 'URBANIZACION', 'PG', 'POL', 'POLIGONO', 'TR', 'TRAV', 'TRAVESIA', 'RD', 'RONDA', 'GV', 'GLORIETA', 'PJ', 'PASAJE', 'BO', 'BARRIO', 'PARTIDA', 'PDA'];

/** Palabras de una dirección: mayúsculas, sin acentos, sin signos. */
function palabras(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}
/** Clave de una carpeta o dirección: sin el tipo de vía del principio. */
function claveDireccion(t) {
  const p = palabras(t);
  while (p.length > 1 && TIPOS_VIA.indexOf(p[0]) >= 0) p.shift();
  return p;
}
/** ¿Las palabras de la carpeta están seguidas dentro de la dirección? (la carpeta debe llevar un número) */
function coincide(carpeta, direccion) {
  const c = claveDireccion(carpeta), d = palabras(direccion);
  if (!c.length || !c.some(function (x) { return /\d/.test(x); })) return false;
  for (let i = 0; i + c.length <= d.length; i++) {
    let ok = true;
    for (let j = 0; j < c.length && ok; j++) ok = d[i + j] === c[j];
    if (ok) return true;
  }
  return false;
}
/** De una lista de nombres de carpeta, la que corresponde a la dirección; null si ninguna o si hay dudas. */
function elegirCarpeta(nombres, direccion) {
  const buenas = nombres.filter(function (n) { return coincide(n, direccion); });
  if (!buenas.length) return null;
  const largo = function (n) { return claveDireccion(n).length; };
  const max = Math.max.apply(null, buenas.map(largo));
  const mejores = buenas.filter(function (n) { return largo(n) === max; });
  const distintas = mejores.map(function (n) { return claveDireccion(n).join(' '); }).filter(function (k, i, a) { return a.indexOf(k) === i; });
  return distintas.length === 1 ? mejores[0] : null;
}
/** Carpeta exacta de la app (misma calle y número), aunque esté escrita en minúsculas o con espacios de más. */
function mismaCarpeta(nombres, carpeta) {
  const k = claveDireccion(carpeta).join(' ');
  return nombres.filter(function (n) { return claveDireccion(n).join(' ') === k; })[0] || null;
}

function carpetaBase() {
  let f = DriveApp.getRootFolder();
  CARPETA_TRAMITACIONES.split('/').filter(Boolean).forEach(function (n) {
    const it = f.getFoldersByName(n);
    if (!it.hasNext()) throw new Error('No encuentro la carpeta «' + n + '» de ' + CARPETA_TRAMITACIONES + ' en Mi unidad');
    f = it.next();
  });
  return f;
}
function hijas(f) { const out = [], it = f.getFolders(); while (it.hasNext()) out.push(it.next()); return out; }
/** Carpetas de obra donde buscar: las del año en curso y las del año anterior (también dentro de «… TERMINADAS»). */
function carpetasObra(base) {
  const anio = new Date().getFullYear(), out = [];
  [String(anio), String(anio - 1)].forEach(function (a) {
    const it = base.getFoldersByName(a);
    if (!it.hasNext()) return;
    hijas(it.next()).forEach(function (h) {
      if (/TERMINAD/i.test(h.getName())) hijas(h).forEach(function (x) { out.push({ f: x, anio: a }); });
      else out.push({ f: h, anio: a });
    });
  });
  return out;
}
function carpetaAnio(base) {
  const anio = String(new Date().getFullYear()), it = base.getFoldersByName(anio);
  return it.hasNext() ? it.next() : base.createFolder(anio);
}
function limpiarNombre(n) { return String(n || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150); }

/** La app manda un PDF: va a año › carpeta de la dirección (la existente si coincide; si no, se crea). */
function guardarArchivo(b) {
  const carpeta = limpiarNombre(b.carpeta);
  const nombre = limpiarNombre(b.nombre);
  if (!carpeta || !claveDireccion(carpeta).length) throw new Error('Falta la dirección del aviso');
  if (!nombre) throw new Error('Falta el nombre del archivo');
  const bytes = Utilities.base64Decode(String(b.datos || ''));
  if (!bytes.length || bytes.length > MAX_ARCHIVO) throw new Error('Archivo vacío o demasiado grande');
  const base = carpetaBase(), lista = carpetasObra(base);
  const nombres = lista.map(function (x) { return x.f.getName(); });
  const igual = mismaCarpeta(nombres, carpeta);
  let destino = igual ? lista[nombres.indexOf(igual)] : null;
  if (!destino) { const a = carpetaAnio(base); destino = { f: a.createFolder(carpeta), anio: a.getName(), nueva: true }; }
  const viejos = destino.f.getFilesByName(nombre);
  while (viejos.hasNext()) viejos.next().setTrashed(true); // la versión nueva sustituye a la anterior
  destino.f.createFile(Utilities.newBlob(bytes, String(b.mime || 'application/pdf'), nombre));
  return { anio: destino.anio, carpeta: destino.f.getName(), nueva: !!destino.nueva, url: destino.f.getUrl() };
}

// ---------------------------------------------------------------- Gmail: adjuntos de e-distribución
/** Dirección del correo: «… sita en CL PADRE MANJON 16, BJO 50010, ZARAGOZA, ZARAGOZA.» */
function direccionDeCorreo(texto) {
  const m = /sita en\s+([^.\n]+?)\s*\./i.exec(String(texto || ''));
  return m ? m[1].trim() : '';
}
/** Número de expediente o solicitud del asunto o del texto (para los correos que no traen la dirección). */
function expedientesDeCorreo(asunto, texto) {
  const out = [], re = /(?:Expediente|Solicitud(?: de Suministro)?(?: n[ºo°.]*)?)\s*(\d{6,})/gi;
  [asunto, texto].forEach(function (t) { let m; while ((m = re.exec(String(t || '')))) if (out.indexOf(m[1]) < 0) out.push(m[1]); });
  return out;
}

/** Cada 15 minutos (activador): guarda los adjuntos de los correos de e-distribución en la carpeta de su dirección. */
function revisarCorreos() {
  const props = PropertiesService.getScriptProperties();
  const base = carpetaBase(), lista = carpetasObra(base), nombres = lista.map(function (x) { return x.f.getName(); });
  const etqOk = GmailApp.getUserLabelByName('SOLTEC/Guardado en Drive') || GmailApp.createLabel('SOLTEC/Guardado en Drive');
  const etqNo = GmailApp.getUserLabelByName('SOLTEC/Sin carpeta') || GmailApp.createLabel('SOLTEC/Sin carpeta');
  GmailApp.search(BUSQUEDA_CORREOS, 0, 50).forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      const clave = 'm_' + m.getId();
      if (props.getProperty(clave)) return;
      if (!/enel\.com|edistribucion/i.test(m.getFrom())) return;
      const adjuntos = m.getAttachments({ includeInlineImages: false });
      if (!adjuntos.length) { props.setProperty(clave, String(Date.now())); return; }
      const texto = m.getPlainBody(), exps = expedientesDeCorreo(m.getSubject(), texto);
      const dir = direccionDeCorreo(texto);
      let nombre = dir ? elegirCarpeta(nombres, dir) : null;
      let destino = nombre ? lista[nombres.indexOf(nombre)].f : null;
      if (!destino) { // sin dirección: el expediente ya visto en otro correo
        exps.some(function (e) { const id = props.getProperty('exp_' + e); if (!id) return false; try { destino = DriveApp.getFolderById(id); } catch (err) { destino = null; } return !!destino; });
      }
      if (!destino) { hilo.addLabel(etqNo); props.setProperty(clave, String(Date.now())); return; }
      adjuntos.forEach(function (a) { if (!destino.getFilesByName(a.getName()).hasNext()) destino.createFile(a.copyBlob()); });
      exps.forEach(function (e) { props.setProperty('exp_' + e, destino.getId()); });
      hilo.addLabel(etqOk);
      props.setProperty(clave, String(Date.now()));
    });
  });
  limpiarRevisados(props);
}
function limpiarRevisados(props) {
  const limite = Date.now() - 30 * 86400000, todo = props.getProperties();
  Object.keys(todo).forEach(function (k) { if (k.indexOf('m_') === 0 && Number(todo[k]) < limite) props.deleteProperty(k); });
}

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function limpiarId(s) { return String(s).replace(/[^A-Za-z0-9]/g, '').slice(0, 16); }
function nuevoId() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += a.charAt(Math.floor(Math.random() * a.length));
  return s;
}
function limpiarCaducados(props) {
  const limite = Date.now() - DIAS * 86400000, todo = props.getProperties();
  Object.keys(todo).forEach(function (k) {
    if (k.indexOf('f_') !== 0) return;
    try { if (JSON.parse(todo[k]).t < limite) props.deleteProperty(k); } catch (err) { props.deleteProperty(k); }
  });
}
