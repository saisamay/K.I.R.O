'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CONTRACT_VERSION, buildGameInstruction } = require('./mog-game-contract.cjs');
const { generate } = require('./mog-provider.cjs');

test('MOG v2 contract retains creator intent and defines responsive isolated gameplay', () => {
  const prompt = 'Build a wooden 2048 game with carved tiles';
  const instruction = buildGameInstruction(prompt);
  assert.equal(CONTRACT_VERSION, '2.0.0');
  assert.ok(instruction.endsWith(prompt));
  for (const phrase of ['9:16', 'actual available viewport', 'touch-friendly', 'meaningful score or progress', 'in-memory state only', 'no persistent storage', 'wallet operations', '120000-byte', 'raw HTML']) {
    assert.ok(instruction.includes(phrase), phrase);
  }
  assert.ok(!instruction.includes('simple procedural visuals'));
  assert.ok(!instruction.includes('Prefer under 12000 characters'));
});

test('both existing provider adapters use v2 contract and retain refinement source', async () => {
  const env = { MOG_GEMINI_API_KEY: 'test-key', MOG_GEMINI_MODEL: 'gemini-test', MOG_GEMINI_DAILY_CALLS: '5', MOG_JANUS_API_KEY: 'test-key', MOG_JANUS_DAILY_CREDITS: '25' };
  const html = '<html><body><script>let score=0;</script></body></html>';
  const prompt = 'Make a colourful water sort puzzle';
  for (const provider of ['gemini', 'janus-fast', 'janus-pro']) {
    let body;
    const result = await generate(provider, prompt, html, env, async (_url, options) => {
      body = JSON.parse(options.body);
      return { ok: true, text: async () => JSON.stringify(provider === 'gemini' ? { candidates: [{ content: { parts: [{ text: html }] } }] } : { html }) };
    });
    assert.equal(result.html, html);
    if (provider === 'gemini') {
      assert.equal(body.contents[0].parts[0].text, buildGameInstruction(prompt) + '\nExisting HTML to refine:\n' + html);
    } else {
      assert.equal(body.prompt, buildGameInstruction(prompt));
      assert.equal(body.current_html, html);
    }
  }
});
