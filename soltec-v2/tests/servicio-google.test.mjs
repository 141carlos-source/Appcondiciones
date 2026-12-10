// Funciones del servicio de Google (Apps Script): carpetas por dirección y correos de e-distribución.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.runInNewContext(readFileSync(new URL('../servicio-google/SOLTEC_Formularios.gs', import.meta.url), 'utf8') + '\n;this.f={claveDireccion,coincide,elegirCarpeta,mismaCarpeta,direccionDeCorreo,expedientesDeCorreo};', ctx);
const { claveDireccion, coincide, elegirCarpeta, mismaCarpeta, direccionDeCorreo, expedientesDeCorreo } = ctx.f;

const CARPETAS = ['FERNANDO EL CATOLICO 38', 'padre manjon  16', 'BARBOLES', 'APP', 'CONSTITUCION 2 ES4 PL 01', 'san pascual bailon 10', 'Sagasta 72', 'Luis del valle 7-9', 'LUIS DEL VALLE 7-9', 'TEMPLE 7', 'PEÑA OROEL 17 B', 'ALTA 44', '2026 TERMINADAS'];

test('dirección del correo de e-distribución y expediente', () => {
  const t = 'Desde EDISTRIBUCIÓN ... las condiciones técnico-económicas del expediente 0001287583 sita en CL PADRE MANJON 16, BJO 50010, ZARAGOZA, ZARAGOZA.\nPueden proceder a la aceptación ... en la dirección Conexiones.edistribucion@enel.com.';
  assert.equal(direccionDeCorreo(t), 'CL PADRE MANJON 16, BJO 50010, ZARAGOZA, ZARAGOZA');
  assert.equal(direccionDeCorreo('el estado de su Solicitud 122980210 sita en .Si no puede ver el documento ... Conexiones.edistribucion@enel.com.'), '', 'sin dirección');
  assert.deepEqual([...expedientesDeCorreo('Comunicación CUPS Contratables - Expediente 0001239712', 'su Solicitud 122980210 sita en .')], ['0001239712', '122980210']);
});

test('la carpeta del año que coincide con la dirección', () => {
  assert.equal(elegirCarpeta(CARPETAS, 'CL PADRE MANJON 16, BJO 50010, ZARAGOZA, ZARAGOZA'), 'padre manjon  16');
  assert.equal(elegirCarpeta(CARPETAS, 'AV FERNANDO EL CATÓLICO 38, 3 IZ, ZARAGOZA'), 'FERNANDO EL CATOLICO 38');
  assert.equal(elegirCarpeta(CARPETAS, 'CL ALTA 4, ZARAGOZA'), null, 'ALTA 44 no es ALTA 4');
  assert.equal(elegirCarpeta(CARPETAS, 'CL TEMPLE 71, ZARAGOZA'), null, 'TEMPLE 7 no es TEMPLE 71');
  assert.equal(elegirCarpeta(CARPETAS, 'CL MAYOR 1, BARBOLES'), null, 'las carpetas sin número no se usan');
  assert.match(elegirCarpeta(CARPETAS, 'CL LUIS DEL VALLE 7-9, ZARAGOZA'), /luis del valle 7-9/i, 'dos carpetas iguales: vale cualquiera');
  assert.equal(elegirCarpeta(CARPETAS, 'CL CONSTITUCION 2, ES 4, PL 01, PT B'), null, 'la carpeta lleva «ES4», el correo «ES 4»: no se adivina');
  assert.equal(elegirCarpeta(['CONSTITUCION 2', 'CONSTITUCION 2 ES4 PL 01'], 'CL CONSTITUCION 2 ES4 PL 01'), 'CONSTITUCION 2 ES4 PL 01', 'la más concreta');
  assert.ok(coincide('PEÑA OROEL 17 B', 'CL PENA OROEL 17 B, HUESCA'));
});

test('la app encuentra la carpeta ya creada aunque esté en minúsculas', () => {
  assert.deepEqual([...claveDireccion('CALLE PADRE MANJÓN 16')], ['PADRE', 'MANJON', '16']);
  assert.equal(mismaCarpeta(CARPETAS, 'PADRE MANJÓN 16'), 'padre manjon  16');
  assert.equal(mismaCarpeta(CARPETAS, 'CALLE SAGASTA 72'), 'Sagasta 72');
  assert.equal(mismaCarpeta(CARPETAS, 'MAYOR 3'), null);
});
