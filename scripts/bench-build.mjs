/**
 * @file Reproducible local benchmark for buildSite() at 1,000, 5,000, and 10,000 bundled entries.
 * Zero external dependencies. Writes only to OS temp directories and cleans up afterward.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { buildSite } from './build.mjs';

const RIGHTS = {
  class: 'original',
  author_id: 'afrajul-ai',
  authoring_method: 'independent',
  origin: 'ai_assisted',
  ai_model: 'gemini',
  prompt_id: 'bench',
  contributor_permission: true
};

function makeEntry(i) {
  return {
    id: `orig-${String(i).padStart(5, '0')}`,
    headword: `word${i}`,
    status: 'draft',
    rights_default: RIGHTS,
    senses: [
      {
        key: 's1',
        pos: 'noun',
        definition_en: { text: 'A clear everyday learner definition of moderate length for benchmarking.' },
        translations: [{ text: 'নমুনা অর্থ' }, { text: 'দ্বিতীয় অর্থ' }],
        explanation_bn: { text: 'সহজ চলিত বাংলায় এই শব্দের একটি পরিষ্কার ব্যাখ্যা।' },
        examples: [{ en: 'Use this word in a simple everyday sentence.', bn: 'প্রতিদিনের সাধারণ বাক্যে এই শব্দটি ব্যবহার করুন।' }]
      },
      {
        key: 's2',
        pos: 'verb',
        definition_en: { text: 'To perform a second common action related to this word.' },
        translations: [{ text: 'কাজ করা' }],
        explanation_bn: { text: 'কোনো একটি সাধারণ কাজ করা বা সম্পন্ন করা।' },
        examples: [{ en: 'Students practise this every day in class.', bn: 'ছাত্রছাত্রীরা রোজ ক্লাসে এটি অভ্যাস করে।' }]
      }
    ]
  };
}

console.log(`Node ${process.version} | ${process.platform} ${process.arch}`);
for (const count of [1000, 5000, 10000]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shobdo-bench-${count}-`));
  try {
    fs.mkdirSync(path.join(dir, 'licenses'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'data', 'entries'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'licenses', 'audit-register.json'), JSON.stringify({ schema_version: 'LA-1', sources: [] }));

    const bundlePath = path.join(dir, 'data', 'entries', 'original-dictionary.json');
    const bundleJson = JSON.stringify({ entries: Array.from({ length: count }, (_, i) => makeEntry(i + 1)) });
    fs.writeFileSync(bundlePath, bundleJson);

    const outDir = path.join(dir, '_site');
    const t0 = performance.now();
    const res = buildSite({ rootDir: dir, outDir, mode: 'test', copyStatic: false });
    const elapsedMs = performance.now() - t0;

    const outSizeMB = fs.statSync(path.join(outDir, 'data', 'dictionary.json')).size / 1048576;
    const inSizeMB = bundleJson.length / 1048576;
    const rssMB = process.memoryUsage().rss / 1048576;
    console.log(`${count} entries | in(compact)=${inSizeMB.toFixed(2)} MB | out(pretty)=${outSizeMB.toFixed(2)} MB | buildSite=${elapsedMs.toFixed(1)} ms | RSS=${rssMB.toFixed(1)} MB | count=${res.entryCount}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  }
  
