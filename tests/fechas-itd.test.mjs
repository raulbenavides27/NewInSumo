import test from 'node:test';
import assert from 'node:assert/strict';
import { fechaRecepcionRegistrada, fechaCreacionRegistrada, fechasDocumentoItd, normalizarFechaRecepcion } from '../src/app/utils/fechas-itd.ts';

test('emisión y recepción distintas conservan sus propios campos en el PDF', () => {
  const registro = { fechaCreacion: new Date('2026-12-23T15:00:00Z'), fechaRecepcion: '2026-12-19', fechaDeclarada: '2026-12-21' };
  assert.deepEqual(fechasDocumentoItd(registro), { fechaItd: '23-12-2026', fechaRecepcion: '19-12-2026' });
  assert.deepEqual(fechasDocumentoItd({ ...registro, fechaRecepcion: '2026-12-20' }), { fechaItd: '23-12-2026', fechaRecepcion: '20-12-2026' });
});

test('la fecha civil de recepción no cambia con la zona horaria', () => {
  assert.equal(normalizarFechaRecepcion('2026-12-19'), '2026-12-19');
  assert.equal(normalizarFechaRecepcion('2026-12-19T00:00:00Z'), '2026-12-19');
  assert.equal(normalizarFechaRecepcion('19/12/2026'), '2026-12-19');
  assert.equal(normalizarFechaRecepcion('19-12-2026'), '2026-12-19');
});

test('la fecha de emisión Timestamp se representa en el día chileno', () => {
  assert.equal(fechaCreacionRegistrada({ fechaCreacion: { toDate: () => new Date('2026-12-23T01:30:00Z') } }), '2026-12-22');
});

test('legado: solo fecha declarada es respaldo y no se inventa recepción', () => {
  assert.equal(fechaRecepcionRegistrada({ fechaCreacion: '2026-12-23', fechaDeclarada: '2026-12-18' }), '2026-12-18');
  assert.equal(fechasDocumentoItd({ fechaCreacion: '2026-12-23' }).fechaRecepcion, 'Sin fecha registrada');
  assert.equal(fechasDocumentoItd({ fechaRecepcion: '2026-12-19' }).fechaItd, 'Sin fecha registrada');
});

test('fechas imposibles o inválidas se rechazan, sin recuperar una fecha antigua silenciosamente', () => {
  for (const valor of ['2026-02-30', '31/04/2026', '2026-13-01', '']) assert.equal(normalizarFechaRecepcion(valor), '');
  assert.equal(fechaRecepcionRegistrada({ fechaRecepcion: '2026-02-30', fechaDeclarada: '2026-02-28' }), '');
  assert.equal(normalizarFechaRecepcion('2028-02-29'), '2028-02-29');
});
