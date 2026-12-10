// SOLTEC V2 · PDF del aviso a Google Drive (a través del servicio de Google de la empresa).
// Funciones puras: qué PDF faltan por subir y cómo se llama la carpeta de la obra.
// En Drive: TRAMITACIONES › Carlos › <año en curso> › <CALLE NÚMERO> (el servicio reutiliza la carpeta si ya existe).

/** PDF que genera la app y van a la carpeta de la obra. */
export const TIPOS_DRIVE = ['memoria', 'autorizacion', 'unifilar', 'cuadro-chint', 'plano_a5', 'cert_tierra', 'ficha_cliente', 'ficha_firmada', 'parte'];

/** Tipos de vía que no se ponen en el nombre de la carpeta (como las carpetas que ya hay: «PADRE MANJON 16»). */
const TIPOS_VIA = ['C', 'CL', 'CALLE', 'CALL', 'AV', 'AVD', 'AVDA', 'AVENIDA', 'PZ', 'PZA', 'PL', 'PLAZA', 'PS', 'PSO', 'PASEO', 'CR', 'CTRA', 'CARRETERA',
  'CM', 'CMNO', 'CAMINO', 'UR', 'URB', 'URBANIZACION', 'PG', 'POL', 'POLIGONO', 'TR', 'TRAV', 'TRAVESIA', 'RD', 'RONDA', 'GV', 'GLORIETA', 'PJ', 'PASAJE', 'BO', 'BARRIO', 'PARTIDA', 'PDA'];
const sinAcento = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Nombre de la carpeta de la obra: calle (sin «CALLE», «AV»…) y número, en mayúsculas. '' si no hay dirección. */
export function carpetaDeAviso(aviso) {
  const s = aviso?.suministro || {};
  const p = String(s.direccion || '').toUpperCase().replace(/[\\/:*?"<>|.,]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  while (p.length > 1 && TIPOS_VIA.includes(sinAcento(p[0]))) p.shift();
  const calle = p.join(' ');
  if (!calle) return '';
  return [calle, String(s.numero || '').toUpperCase().trim()].filter(Boolean).join(' ');
}

/**
 * PDF del aviso que faltan por subir: de los tipos de la app, añadidos desde que se activó y no subidos ya.
 * @param hechos  { [hash]: {...} } ya subidos desde este dispositivo
 * @param desde   ISO: solo los añadidos después (los de antes no se suben)
 */
export function pendientesDrive(aviso, hechos = {}, desde = '') {
  return (aviso?.archivos || []).filter((f) => f?.hash && TIPOS_DRIVE.includes(f.tipo)
    && (!f.mime || f.mime === 'application/pdf') && !hechos[f.hash] && (!desde || String(f.addedAt || '') >= desde));
}

/** Texto del historial. */
export const textoSubida = (r, nombre) => `PDF guardado en Google Drive: ${r.anio} › ${r.carpeta}${r.nueva ? ' (carpeta nueva)' : ''} › ${nombre}`;
