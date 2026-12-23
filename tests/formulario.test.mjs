import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarCargo, normalizarSku, estadoConsultaSku } from '../src/app/utils/formulario.ts';

test('corrige cordinador sin cambiar otro cargo o la capitalización', () => {
  assert.equal(normalizarCargo('Cordinador Logístico'), 'Coordinador Logístico');
  assert.equal(normalizarCargo('CORDINADOR LOGÍSTICO'), 'COORDINADOR LOGÍSTICO');
  assert.equal(normalizarCargo('cordinadora de logística'), 'coordinadora de logística');
  assert.equal(normalizarCargo('Cordinadores'), 'Coordinadores');
  assert.equal(normalizarCargo('Coordinador logístico'), 'Coordinador logístico');
  assert.equal(normalizarCargo('Gerente Comercial'), 'Gerente Comercial');
  assert.equal(normalizarCargo(null), '');
});

test('compara SKU sin distinguir espacios exteriores ni mayúsculas', () => {
  assert.equal(normalizarSku('  L80-ABC '), 'l80-abc');
  assert.equal(normalizarSku(null), '');
});

test('la validación de catálogo solo pertenece al SKU consultado', () => {
  assert.equal(estadoConsultaSku(' L80 ', { sku: 'l80', estado: 'encontrado' }), 'encontrado');
  assert.equal(estadoConsultaSku('L90', { sku: 'l80', estado: 'encontrado' }), undefined);
  assert.equal(estadoConsultaSku('L90'), undefined);
  for (const estado of ['buscando', 'no-encontrado', 'error']) {
    assert.equal(estadoConsultaSku('L90', { sku: 'l90', estado }), estado);
  }
});
