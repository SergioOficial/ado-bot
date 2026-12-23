/** SPDX-License-Identifier: AGPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolverTelefonoPairing as resolver, telefonoEscrito, telefonoDesdeJid } from '../lib/pairing-telefono.js';

const lid = '987654321098765@lid';
const pn = '15551234567@s.whatsapp.net';
const consulta = (fn) => ({ signalRepository: { lidMapping: { getPNForLID: fn } } });

test('acepta PN real sin modificar prefijos y descarta LID o dominios no telefónicos', async () => {
  assert.equal(telefonoDesdeJid('123456789012345:2@s.whatsapp.net'), '123456789012345');
  assert.equal(telefonoDesdeJid(lid), '');
  assert.equal(telefonoDesdeJid('15551234567@g.us'), '');
  assert.deepEqual(await resolver({ key: { remoteJid: pn } }), { telefono: '15551234567', origen: 'mensaje' });
});
test('utiliza el alternativo explícito del chat privado', async () => {
  assert.deepEqual(await resolver({ key: { remoteJid: lid, remoteJidAlt: pn } }), { telefono: '15551234567', origen: 'alternativo' });
  assert.equal((await resolver({ key: { remoteJid: lid, participantAlt: pn } })).telefono, '');
});
test('espera el mapa del socket correcto y no acepta entradas no PN', async () => {
  let resolverConsulta;
  const promesa = new Promise((resolve) => { resolverConsulta = resolve; });
  let terminado = false;
  const pendiente = resolver({ key: { remoteJid: lid }, sock: consulta(() => promesa) }).then((r) => { terminado = true; return r; });
  await Promise.resolve();
  assert.equal(terminado, false);
  resolverConsulta(pn);
  assert.deepEqual(await pendiente, { telefono: '15551234567', origen: 'sesion' });
  assert.equal((await resolver({ key: { remoteJid: lid }, sock: consulta(async () => lid) })).telefono, '');
  assert.equal((await resolver({ key: { remoteJid: lid }, sock: consulta(async () => { throw Error('sin mapa'); }) })).telefono, '');
  assert.equal((await resolver({ key: { remoteJid: lid }, sock: consulta(async () => null) })).telefono, '');
});
test('no confunde el LID con teléfono ni confía en datos ajenos o mensajes propios', async () => {
  assert.equal((await resolver({ key: { remoteJid: lid }, sender: pn })).telefono, '');
  assert.equal((await resolver({ key: { remoteJid: '12345678@g.us', participantAlt: pn } })).telefono, '');
  assert.equal((await resolver({ key: { remoteJid: pn, fromMe: true } })).telefono, '');
});
test('entrada manual sin inferir país, sin caracteres extraños, 8 a 15 dígitos', async () => {
  assert.equal(telefonoEscrito('+52 (55) 1234-5678'), '525512345678');
  assert.equal(telefonoEscrito('123456789012345'), '123456789012345');
  assert.equal(telefonoEscrito('0123456789'), '');
  assert.equal(telefonoEscrito('15551234567@lid'), '');
  assert.equal(telefonoEscrito('abc15551234567'), '');
  assert.equal(telefonoEscrito('1234567890123456'), '');
  assert.deepEqual(await resolver({ key: { remoteJid: lid }, escrito: '+1 555 123 4567' }), { telefono: '15551234567', origen: 'manual' });
});

test('comando code conserva el destino privado y no atribuye identidad al número escrito', async () => {
  const plugin = (await import('../plugins/subbots/jadibot.js')).default;
  const llamadas = [];
  const avisos = [];
  const base = { comando: 'code', sender: lid, from: lid, isGroup: false, args: [], m: { key: { remoteJid: lid } }, sock: consulta(async () => pn), enviartexto: async (t) => avisos.push(t), startSubbot: async (...a) => llamadas.push(a), config: { prefix: ['.'] } };
  await plugin.execute(base);
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0][1], pn);
  assert.equal(llamadas[0][2], lid);
  assert.equal(llamadas[0][5], '15551234567');
  await plugin.execute({ ...base, args: ['+1', '555', '123', '4567'] });
  assert.equal(llamadas[1][5], null);
  assert.equal(llamadas[1][6].noRegistrarDueno, true);
  await plugin.execute({ ...base, from: '12345678@g.us', isGroup: true });
  assert.equal(llamadas.length, 2);
  assert.match(avisos.at(-1), /privado/);
  await plugin.execute({ ...base, sock: consulta(async () => null) });
  assert.equal(llamadas.length, 2);
  assert.match(avisos.at(-1), /detectar/);
});

test('gestor rechaza LID sin quitarle el dominio y rechaza código a grupos antes de tocar sesiones', async () => {
  const { crearGestorSubbots } = await import('../boot/subbots.js');
  const avisos = [];
  const gestor = crearGestorSubbots({ obtenerPadre: () => null, registrar: () => {} });
  await gestor.startSubbot(null, lid, lid, async (t) => avisos.push(t), 'code');
  await gestor.startSubbot(null, pn, '12345678@g.us', async (t) => avisos.push(t), 'code');
  assert.match(avisos[0], /inválido/i);
  assert.match(avisos[1], /privado/i);
  assert.equal(gestor.getActiveSubbots().size, 0);
});
