const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const rate = 44100;
const assetTable = 0x64610;
const trackTable = 0x7cf90;
const regionTable = 0x7d6a0;
const colors = ['ff209b83', 'ff347cc4', 'ffa465d3', 'ffe17a3b', 'ffcb577d', 'ffaa962c'];
const escapeXml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
}[char]));
const times = samples => (samples / rate).toFixed(12);
const waveName = id => 'Audio-' + String(id + 1).padStart(3, '0') + '.wav';

function requireFormat(condition, message) {
  if (!condition) throw new Error(message);
}

function safeName(title, fallback) {
  const clean = value => value.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[ .]+$/g, '').trim();
  const name = clean(title) || clean(fallback) || 'Proyecto Korg';
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? '_' + name : name;
}

function parseBackup(source, fallbackName) {
  requireFormat(source.length >= 0x1ea200 &&
    source.toString('ascii', 0, 11) === 'KORGDRSBKUP', 'El archivo no es un DBK compatible de la Korg D3200.');
  requireFormat(source.readUInt32BE(0x108900) === 88200 && source[0x10890c] === 120,
    'Mapa de tempo o frecuencia sin verificar. Esta versión admite el formato comprobado a 44,1 kHz con mapa de 120 BPM.');
  const title = safeName(source.toString('ascii', 0x53f74, 0x53f84).split('\0', 1)[0].trim(), fallbackName);
  const assetCount = source.readUInt16BE(assetTable - 6);
  requireFormat(assetCount > 0 && assetCount <= 256, 'Número de bloques de audio fuera del rango comprobado (1–256).');
  const assets = [];
  let nextOffset = 0x1ea200;
  for (let id = 0; id < assetCount; id++) {
    const record = assetTable + id * 20;
    const assetId = source.readUInt16BE(record);
    requireFormat(assetId === id + 1 || (id === assetCount - 1 && assetId === 0xffff), 'Tabla de audio incompatible.');
    requireFormat(source.readUInt16BE(record + 8) === 2, 'Solo se admite audio PCM de 16 bits.');
    const samples = source.readUInt32BE(record + 12);
    const offset = source.readUInt32BE(record + 16);
    requireFormat(samples > 0 && offset + samples * 2 <= source.length && offset === nextOffset, 'El bloque de audio está truncado o desordenado.');
    nextOffset = offset + Math.ceil(samples * 2 / 512) * 512;
    assets.push({samples, offset});
  }
  requireFormat(nextOffset === source.length, 'El tamaño no coincide con un respaldo completo de un solo archivo.');
  const tracks = [];
  for (let track = 0; track < 34; track++) {
    for (let virtual = 0; virtual < 8; virtual++) {
      const record = trackTable + track * 48 + virtual * 6;
      const oldest = source.readUInt16BE(record);
      const count = source.readUInt16BE(record + 4);
      if (!count) continue;
      requireFormat(count <= 0x1000, 'Número de regiones de pista fuera de rango.');
      const visited = new Set();
      let region = source.readUInt16BE(record + 2);
      let newer = 0xffff;
      const clips = [];
      for (let i = 0; i < count; i++) {
        requireFormat(region < 0x1000 && !visited.has(region), 'Cadena de regiones inválida.');
        visited.add(region);
        const item = regionTable + region * 20;

        const start = source.readUInt32BE(item + 4);
        const end = source.readUInt32BE(item + 8);
        const offset = source.readUInt32BE(item + 12);
        const asset = source.readUInt16BE(item + 16);
        requireFormat(assets[asset] && start < end && end - start + offset <= assets[asset].samples,
          'Una región apunta fuera de su bloque de audio.');
        requireFormat(!clips.length || end <= clips.at(-1).start, 'Hay regiones solapadas o fuera de orden.');
        clips.push({start, end, offset, asset});
        newer = region;
        region = source.readUInt16BE(item + 2);
      }
      requireFormat(newer === oldest && region === 0xffff, 'Cadena de regiones incompleta.');
      tracks.push({number: track + 1, virtual, clips: clips.reverse()});
    }
  }

  requireFormat(tracks.length > 0, 'El respaldo no contiene pistas con audio.');
  const masterLeft = tracks.find(track => track.number === 33 && track.virtual === 0);
  const masterRight = tracks.find(track => track.number === 34 && track.virtual === 0);
  const left = masterLeft?.clips[0];
  const right = masterRight?.clips[0];
  const stereo = masterLeft?.clips.length === 1 && masterRight?.clips.length === 1 &&
    left.start === right.start && left.end === right.end && left.offset === 0 && right.offset === 0 &&
    assets[left.asset].samples === left.end - left.start && assets[right.asset].samples === right.end - right.start;
  const combinedMaster = stereo ? { left, right, tracks: [masterLeft, masterRight] } : null;
  const separateTracks = tracks.filter(track => !combinedMaster?.tracks.includes(track));
  const separateAssets = new Set(separateTracks.flatMap(track => track.clips.map(clip => clip.asset)));
  const combinedAssets = new Set(combinedMaster ? [left.asset, right.asset] : []);
  const monoAssets = assets.map((_, id) => id).filter(id => !combinedAssets.has(id) || separateAssets.has(id));
  return { title, assets, tracks: separateTracks, master: combinedMaster, monoAssets };
}

function wavHeader(samples, channels) {
  const size = samples * channels * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(size + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(size, 40);
  return header;
}

function writeAudio(source, project, media) {
  for (const id of project.monoAssets) {
    const asset = project.assets[id];
    const pcm = Buffer.from(source.subarray(asset.offset, asset.offset + asset.samples * 2)).swap16();
    fs.writeFileSync(path.join(media, waveName(id)), Buffer.concat([wavHeader(asset.samples, 1), pcm]), {flag: 'wx'});
  }
  if (!project.master) return;
  const left = project.assets[project.master.left.asset];
  const right = project.assets[project.master.right.asset];
  const stereo = Buffer.allocUnsafe(left.samples * 4);
  for (let i = 0; i < left.samples; i++) {
    stereo.writeInt16LE(source.readInt16BE(left.offset + i * 2), i * 4);
    stereo.writeInt16LE(source.readInt16BE(right.offset + i * 2), i * 4 + 2);
  }
  fs.writeFileSync(path.join(media, 'Master-estereo.wav'), Buffer.concat([wavHeader(left.samples, 2), stereo]), {flag: 'wx'});
}

function writeEdit(project, folder, finalFolder) {
  const filename = project.title + '.tracktionedit';
  let id = 1100;
  const nextId = () => ++id;
  function trackXml(name, color, muted, clips) {
    const trackId = nextId();
    const clipXml = clips.map(c => {
      const filename = c.filename ?? waveName(c.asset);
      return '    <AUDIOCLIP name="' + escapeXml(c.name ?? name + ' - ' + filename.slice(0, -4))
        + '" start="' + times(c.start) + '" length="' + times(c.end - c.start)
        + '" offset="' + times(c.offset) + '" id="' + nextId()
        + '" source="' + escapeXml(path.join('Imported', filename)) + '" sync="0" elastiqueMode="0" colour="' + color
        + '" proxyAllowed="1" resamplingQuality="lagrange"><AUTOMATIONCURVES/></AUDIOCLIP>';
    });
    return ['  <TRACK id="' + trackId + '" name="' + escapeXml(name) + '" colour="' + color
      + '" mute="' + Number(muted) + '">', '    <MODIFIERS/><CLIPSLOTS/>', ...clipXml,
      '    <PLUGIN type="volume" enabled="1" id="' + nextId() + '"><MODIFIERASSIGNMENTS/></PLUGIN>',
      '    <PLUGIN type="level" enabled="1" id="' + nextId() + '"/>',
      '    <OUTPUTDEVICES><DEVICE name="(default audio output)"/></OUTPUTDEVICES>', '  </TRACK>'].join('\n');
  }
  const tracks = [];
  if (project.master) {
    tracks.push(trackXml('Master estereo Korg', colors[0], false,
      [{ ...project.master.left, name: project.title, filename: 'Master-estereo.wav' }]));
  }
  for (const track of project.tracks) {
    const take = String.fromCharCode(65 + track.virtual);
    const name = track.number <= 32
      ? 'Pista ' + String(track.number).padStart(2, '0')
      : 'Master ' + (track.number === 33 ? 'L' : 'R');
    tracks.push(trackXml(name + ' - ' + take, colors[track.number % colors.length],
      Boolean(project.master) || track.virtual !== 0, track.clips));
  }
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<EDIT appVersion="Waveform 14.1.27" projectID="' + escapeXml(path.join(finalFolder, filename)) +
      '" creationTime="' + Date.now() + '">',
    '  <TRANSPORT position="0.0" endToEnd="1"/>',
    '  <PITCHSEQUENCE><PITCH startBeat="0.0" pitch="60"/></PITCHSEQUENCE>',
    '  <TEMPOSEQUENCE><TEMPO startBeat="0.0" bpm="120.0" curve="1.0"/><TIMESIG numerator="4" denominator="4" startBeat="0.0"/></TEMPOSEQUENCE>',
    '  <MASTERVOLUME><PLUGIN type="volume" enabled="1" id="1001"><MODIFIERASSIGNMENTS/></PLUGIN></MASTERVOLUME>',
    '  <MASTERPLUGINS/><RACKS/><INPUTDEVICES/><TRACKCOMPS/>',
    '  <MARKERTRACK id="1002" name="Marker"/>',
    '  <MASTERTRACK id="1003" name="Master"><MODIFIERS/></MASTERTRACK>',
    ...tracks, '</EDIT>', ''
  ].join('\n');
  fs.writeFileSync(path.join(folder, filename), xml, {flag: 'wx'});
  fs.writeFileSync(path.join(folder, 'project_info.json'), JSON.stringify({
    description: 'Audio recuperado de un respaldo Korg D3200.',
    ['itemDesc:' + filename]: 'Pistas de audio recuperadas de la Korg D3200.'
  }, null, 2), {flag: 'wx'});
}

function convert(inputFile, destination, dryRun = false) {
  const source = fs.readFileSync(inputFile);
  const project = parseBackup(source, path.parse(inputFile).name);
  const outputFolder = path.resolve(destination);
  const finalFolder = path.join(outputFolder, project.title);
  if (fs.existsSync(finalFolder)) {
    throw new Error('Ya existe la carpeta del proyecto: ' + finalFolder);
  }
  if (!dryRun) {
    fs.mkdirSync(outputFolder, { recursive: true });
    const staging = fs.mkdtempSync(path.join(outputFolder, '.korg-export-'));
    try {
      for (const name of ['Imported', 'Recorded', 'Rendered', 'Exported', 'Archived', 'Backups']) {
        fs.mkdirSync(path.join(staging, name));
      }
      writeAudio(source, project, path.join(staging, 'Imported'));
      writeEdit(project, staging, finalFolder);
      if (fs.existsSync(finalFolder)) throw new Error('Ya existe la carpeta del proyecto: ' + finalFolder);
      fs.renameSync(staging, finalFolder);
    } catch (error) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw error;
    }
  }
  return {
    input: path.resolve(inputFile),
    project: finalFolder,
    tracks: project.tracks.length + Number(Boolean(project.master)),
    sourceAudioBlocks: project.assets.length,
    stereoMaster: Boolean(project.master),
    inputSha256: crypto.createHash('sha256').update(source).digest('hex'),
    dryRun
  };
}

module.exports = { convert };
