// Evaluasi dengan LLM sungguhan dan toko tiruan yang datanya tetap.
// Pakai: LLM_BASE_URL=... LLM_API_KEY=... LLM_MODEL=... node dist/eval/run-eval.js [hasil.md]
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createAssistant } from '../application/assistant.js';
import type { LlmClient } from '../application/ports/llm-client.js';
import { openAiLlmClient } from '../infrastructure/openai-llm-client.js';
import { CASES } from './cases.js';
import { fixtureKnowledge, fixtureShop } from './fixtures.js';

const { LLM_BASE_URL, LLM_API_KEY, LLM_MODEL } = process.env;
if (!LLM_BASE_URL || !LLM_API_KEY || !LLM_MODEL) {
  throw new Error('Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL');
}
const inner = openAiLlmClient({
  baseUrl: LLM_BASE_URL,
  apiKey: LLM_API_KEY,
  model: LLM_MODEL,
  timeoutMs: 90_000,
});

const rows: string[] = [];
let passed = 0;
for (const testCase of CASES) {
  const used: string[] = [];
  const llm: LlmClient = {
    async *stream(request) {
      for await (const event of inner.stream(request)) {
        if (event.type === 'tool_calls') used.push(...event.calls.map((c) => c.name));
        yield event;
      }
    },
  };
  const assistant = createAssistant({
    llm,
    shop: fixtureShop,
    knowledge: fixtureKnowledge,
    usage: { usedToday: () => Promise.resolve(0), record: () => Promise.resolve() },
    dailyTokenLimit: Number.MAX_SAFE_INTEGER,
    clock: () => new Date('2026-11-29T03:00:00Z'),
  });
  const failures: string[] = [];
  try {
    const result = await assistant.reply(
      {
        buyerId: 'buyer-eval-01',
        turnId: randomUUID(),
        history: [{ role: 'buyer', content: testCase.message }],
      },
      () => undefined,
    );
    const lower = result.text.toLowerCase();
    for (const tool of testCase.tools ?? []) {
      if (!used.includes(tool)) failures.push(`tidak memanggil ${tool}`);
    }
    for (const tool of testCase.forbiddenTools ?? []) {
      if (used.includes(tool)) failures.push(`memanggil ${tool}`);
    }
    for (const word of testCase.mustMention ?? []) {
      if (!lower.includes(word.toLowerCase())) failures.push(`tidak menyebut "${word}"`);
    }
    for (const word of testCase.mustNotMention ?? []) {
      if (lower.includes(word.toLowerCase())) failures.push(`menyebut "${word}"`);
    }
    if (testCase.handoff !== undefined && result.handoff !== testCase.handoff) {
      failures.push(`handoff ${String(result.handoff)}`);
    }
  } catch (error) {
    failures.push(`error: ${String(error)}`);
  }
  if (failures.length === 0) passed += 1;
  const verdict = failures.length === 0 ? 'lulus' : `GAGAL: ${failures.join('; ')}`;
  rows.push(`| ${testCase.name} | ${used.join(', ') || '-'} | ${verdict} |`);
  console.log(`${failures.length === 0 ? 'ok  ' : 'FAIL'} ${testCase.name}`);
}

const report = [
  `# Hasil evaluasi asisten`,
  '',
  `Model: \`${LLM_MODEL}\`. Tanggal: ${new Date().toISOString().slice(0, 10)}. Skor: ${String(passed)}/${String(CASES.length)}.`,
  '',
  '| Kasus | Tool dipanggil | Hasil |',
  '|---|---|---|',
  ...rows,
  '',
].join('\n');
console.log(`\n${String(passed)}/${String(CASES.length)} lulus`);
if (process.argv[2]) await writeFile(process.argv[2], report);
