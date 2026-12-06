'use strict';
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { compileRunner } = require('./assets/runner-source.js');

const [designFile, outputDir] = process.argv.slice(2);
if (!designFile || !outputDir) {
  console.error('Usage: node AI-Game-Builder/export-runner.cjs design.json output-dir');
  process.exitCode = 2;
} else {
  try {
    const config = JSON.parse(readFileSync(designFile, 'utf8'));
    if (!config || Array.isArray(config) || typeof config !== 'object') {
      throw new Error('The design must be a JSON object.');
    }
    const files = compileRunner(config);
    mkdirSync(outputDir, {recursive: true});
    for (const [name, source] of Object.entries(files)) {
      writeFileSync(join(outputDir, name), source, {flag:'wx'});
    }
    console.log('Wrote index.html, style.css and game.js.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
