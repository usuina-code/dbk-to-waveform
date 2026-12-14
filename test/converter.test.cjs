const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { convert } = require('../converter.cjs');

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dbk-to-waveform-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const audioStart = 0x1ea200;
  const bytes = Buffer.alloc(audioStart + 512);
  bytes.write('KORGDRSBKUP');
  bytes.write('PISTA DE PRUEBA', 0x53f74);
  bytes.writeUInt32BE(88200, 0x108900);
  bytes[0x10890c] = 120;
  bytes.writeUInt16BE(1, 0x6460a);
  bytes.writeUInt16BE(1, 0x64610);
  bytes.writeUInt16BE(2, 0x64618);
  bytes.writeUInt32BE(2, 0x6461c);
  bytes.writeUInt32BE(audioStart, 0x64620);
  bytes.writeUInt16BE(1, 0x7cf94);
  bytes.writeUInt16BE(0xffff, 0x7d6a2);
  bytes.writeUInt32BE(44100, 0x7d6a4);
  bytes.writeUInt32BE(44102, 0x7d6a8);
  bytes.writeInt16BE(-42, audioStart);
  bytes.writeInt16BE(17, audioStart + 2);
  const input = path.join(temp, 'input.DBK');
  fs.writeFileSync(input, bytes);
  return { input, output: path.join(temp, 'out'), bytes };
}

test('crea un proyecto sin máster y conserva tiempo, PCM y estado audible', t => {
  const { input, output, bytes } = fixture(t);
  const result = convert(input, output);
  assert.equal(result.stereoMaster, false);
  assert.equal(result.tracks, 1);
  const edit = fs.readFileSync(path.join(result.project, 'PISTA DE PRUEBA.tracktionedit'), 'utf8');
  assert.match(edit, /name="Pista 01 - A"[^>]+mute="0"/);
  assert.match(edit, /start="1\.000000000000"/);
  const wav = fs.readFileSync(path.join(result.project, 'Imported', 'Audio-001.wav'));
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.deepEqual([...wav.subarray(44)], [214, 255, 17, 0]);
  assert.deepEqual(fs.readFileSync(input), bytes);
  assert.throws(() => convert(input, output), /ya existe/i);
});

test('dry-run y archivos truncados no crean la carpeta de salida', t => {
  const { input, output, bytes } = fixture(t);
  assert.equal(convert(input, output, true).dryRun, true);
  assert(!fs.existsSync(output));
  fs.writeFileSync(input, bytes.subarray(0, -1));
  assert.throws(() => convert(input, output), /respaldo completo/);
  assert(!fs.existsSync(output));
});
