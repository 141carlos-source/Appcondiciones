import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carpetaDeAviso, pendientesDrive, textoSubida } from '../core/archivoDrive.js';

test('carpeta de la obra: calle sin el tipo de vía y número', () => {
  assert.equal(carpetaDeAviso({ suministro: { direccion: 'Calle Padre Manjón', numero: '16' } }), 'PADRE MANJÓN 16');
  assert.equal(carpetaDeAviso({ suministro: { direccion: 'AV. FERNANDO EL CATÓLICO', numero: '38' } }), 'FERNANDO EL CATÓLICO 38');
  assert.equal(carpetaDeAviso({ suministro: { direccion: 'CL ALTA', numero: '44' } }), 'ALTA 44');
  assert.equal(carpetaDeAviso({ suministro: { direccion: 'PLAZA', numero: '' } }), 'PLAZA', 'si solo pone el tipo, se deja');
  assert.equal(carpetaDeAviso({ suministro: {} }), '');
});

test('PDF pendientes: los de la app, desde que se activó y no subidos', () => {
  const a = { archivos: [
    { tipo: 'memoria', hash: 'm', mime: 'application/pdf', addedAt: '2026-12-10T10:00:00Z' },
    { tipo: 'autorizacion', hash: 'a', mime: 'application/pdf', addedAt: '2026-12-10T11:00:00Z' },
    { tipo: 'boletin', hash: 'b', mime: 'application/pdf', addedAt: '2026-12-10T11:00:00Z' },
    { tipo: 'unifilar', hash: 'u', mime: 'application/pdf', addedAt: '2026-11-01T11:00:00Z' },
    { tipo: 'foto-cuadro', hash: 'f', mime: 'image/jpeg', addedAt: '2026-12-10T11:00:00Z' },
  ] };
  assert.deepEqual(pendientesDrive(a, { m: {} }, '2026-12-01T00:00:00Z').map((f) => f.hash), ['a']);
  assert.deepEqual(pendientesDrive(a).map((f) => f.hash), ['m', 'a', 'u']);
  assert.equal(textoSubida({ anio: '2026', carpeta: 'PADRE MANJON 16' }, 'MEMORIA_X.pdf'), 'PDF guardado en Google Drive: 2026 › PADRE MANJON 16 › MEMORIA_X.pdf');
});
