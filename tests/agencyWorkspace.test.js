import test from 'node:test';
import assert from 'node:assert/strict';
import { getWelcomeModules } from '../src/lib/welcomeContent.js';
import { MODULE_KEYS } from '../src/lib/platformModules.js';
import { readPublicAgency, availableAgencyModules } from '../src/lib/publicAgency.js';

const pilot = { name: 'Agencia Faro', timeZone: 'America/Lima', modules: ['drive', 'gestion'] };
test('el administrador y los miembros ven la intersección del contrato y sus permisos', () => {
  const agency = readPublicAgency(pilot);
  assert.equal(agency.partial, true);
  assert.equal(agency.originalBrand, false);
  assert.deepEqual(availableAgencyModules(agency, {role:'ADMIN'}).map(m => m.key), ['gestion','drive']);
  assert.deepEqual(availableAgencyModules(agency, {role:'EDITOR',modulePermissions:{drive:true,financiero:true}}).map(m => m.key), ['drive']);
  assert.deepEqual(availableAgencyModules(agency, null), []);
});

test('un contrato vacío, el catálogo completo y la instalación histórica se distinguen', () => {
  assert.equal(readPublicAgency({...pilot, modules:[]}).partial, true);
  assert.deepEqual(availableAgencyModules(readPublicAgency({...pilot, modules:[]}), {role:'ADMIN'}), []);
  assert.equal(readPublicAgency({...pilot, modules:MODULE_KEYS}).partial, false);
  const original = readPublicAgency({...pilot, name:'Brainstudio', modules:null});
  assert.equal(original.originalBrand, true);
  assert.equal(availableAgencyModules(original, {role:'ADMIN'}).length, MODULE_KEYS.length);
});

test('una configuración incompleta o inválida impide montar la aplicación', () => {
  for (const invalid of [{}, {...pilot, modules:undefined}, {...pilot, modules: ['foo']}, {...pilot, timeZone:'Inválida'}, {...pilot, name:'   '}]) {
    assert.throws(() => readPublicAgency(invalid));
  }
});

test('la bienvenida explica únicamente los módulos del contrato y conserva los permisos personales', () => {
  const modules = ['equipo', 'crm'];
  assert.deepEqual(getWelcomeModules({ role: 'ADMIN' }, modules).map(item => item.id), ['dashboard', 'crm', 'equipo']);
  assert.deepEqual(getWelcomeModules({ role: 'EDITOR', modulePermissions: { gestion: true, equipo: true } }, modules).map(item => item.id), ['equipo']);
});
