/**
 * Teste isolado dos rótulos do titular (João / Bia / Casal).
 *
 * Roda sem framework e sem React: compila só este arquivo + owner
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/owner-label.test.ts \
 *     --outDir /tmp/ol-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/ol-test/lib/__tests__/owner-label.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ownerLabel, ownerLabels } from '../owner.js';

describe('ownerLabel', () => {
  it('usa os nomes configurados: João, Bia e Casal', () => {
    const names = { eu: 'João', conjuge: 'Bia' };
    assert.equal(ownerLabel('eu', names), 'João');
    assert.equal(ownerLabel('conjuge', names), 'Bia');
    assert.equal(ownerLabel('casal', names), 'Casal');
  });

  it('sem nomes configurados (placeholders do seed) volta para Meu/Cônjuge', () => {
    const names = { eu: 'Eu', conjuge: 'Cônjuge' };
    assert.equal(ownerLabel('eu', names), 'Meu');
    assert.equal(ownerLabel('conjuge', names), 'Cônjuge');
    assert.equal(ownerLabel('casal', names), 'Casal');
  });

  it('nomes vazios ou ausentes também voltam para o padrão', () => {
    assert.equal(ownerLabel('eu', { eu: '   ', conjuge: '' }), 'Meu');
    assert.equal(ownerLabel('conjuge', { eu: '', conjuge: '' }), 'Cônjuge');
    assert.equal(ownerLabel('eu', null), 'Meu');
    assert.equal(ownerLabel('conjuge', undefined), 'Cônjuge');
  });

  it('nomes com espaços em branco são aparados', () => {
    assert.equal(ownerLabel('eu', { eu: '  João  ', conjuge: 'Bia' }), 'João');
  });

  it('acompanha a troca de nomes nas configurações', () => {
    assert.equal(ownerLabel('eu', { eu: 'Carlos', conjuge: 'Ana' }), 'Carlos');
    assert.equal(ownerLabel('conjuge', { eu: 'Carlos', conjuge: 'Ana' }), 'Ana');
  });
});

describe('ownerLabels', () => {
  it('devolve os três rótulos de uma vez', () => {
    assert.deepEqual(ownerLabels({ eu: 'João', conjuge: 'Bia' }), {
      eu: 'João',
      conjuge: 'Bia',
      casal: 'Casal',
    });
  });
});
