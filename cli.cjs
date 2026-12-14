#!/usr/bin/env node
const { parseArgs } = require('node:util');
const { convert } = require('./converter.cjs');
const { version } = require('./package.json');

const help = `Uso: dbk-to-waveform [opciones] <archivo.DBK> [otros.DBK...]

  -o, --output <carpeta>  Destino. Por defecto: ./proyectos-waveform
      --dry-run          Valida y muestra qué se crearía sin escribir archivos
      --json             Devuelve resultados y errores en JSON
  -h, --help             Muestra esta ayuda
  -v, --version          Muestra la versión
`;

function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        output: { type: 'string', short: 'o', default: 'proyectos-waveform' },
        'dry-run': { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' }
      }
    });
  } catch (error) {
    console.error(error.message + '\n' + help);
    process.exitCode = 2;
    return;
  }
  const { values, positionals } = args;
  if (values.help || values.version) {
    console.log(values.help ? help.trimEnd() : version);
    return;
  }
  if (!positionals.length || !values.output.trim()) {
    console.error(help.trimEnd());
    process.exitCode = 2;
    return;
  }
  const results = [];
  const errors = [];
  for (const input of positionals) {
    try {
      const result = convert(input, values.output, values['dry-run']);
      results.push(result);
      if (!values.json) {
        const action = result.dryRun ? 'Validado' : 'Creado';
        console.log(action + ': ' + result.project + ' (' + result.tracks + ' pistas)');
      }
    } catch (error) {
      errors.push({ input, error: error.message });
      if (!values.json) console.error(input + ': ' + error.message);
    }
  }
  if (values.json) console.log(JSON.stringify({ results, errors }, null, 2));
  if (errors.length) process.exitCode = 1;
}

main();
