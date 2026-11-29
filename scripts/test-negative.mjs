/**
 * @file Stage 2+ negative & gate tests (v0.2.1 Section 3.5 + Release Governance incl. D5 + Provenance + Bundle Support).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite, checkNoExternalRequests } from './build.mjs';

function makeTempProject(name, gov = {
  D1_data_source_approved: false,
  D5_style_guide_approved: false,
  D7_reviewers_registered: false,
  D10_licences_approved: false,
  release_enabled: false
}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shobdo-neg-${name}-`));
  fs.mkdirSync(path.join(dir, 'licenses'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data', 'entries'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data', 'layers', 'fixture'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data', 'layers', 'original'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'licenses', 'audit-register.json'),
    JSON.stringify({
      schema_version: 'LA-1',
      sources: [{ source_id: 'src-wikt', name: 'English Wiktionary', status: 'not_audited' }]
    })
  );
  if (gov) {
    fs.writeFileSync(path.join(dir, 'docs', 'governance.json'), JSON.stringify(gov));
  }
  return dir;
}

function expectFail(label, fn, expectedPattern) {
  let failed = false;
  try {
    fn();
  } catch (err) {
    failed = true;
    if (!expectedPattern.test(err.message)) {
      throw new Error(`[${label}] Failed with unexpected error: ${err.message}`);
    }
    console.log(`PASS (failed as intended): ${label} -> ${err.message}`);
  }
  if (!failed) {
    throw new Error(`[${label}] Expected failure, but succeeded!`);
  }
}

// 1. Missing rights
{
  const dir = makeTempProject('missing-rights');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'e1.json'),
    JSON.stringify({ id: 'e1', headword: 'test', status: 'fixture', senses: [{ key: 's1', pos: 'noun' }] })
  );
  fs.writeFileSync(
    path.join(dir, 'data', 'layers', 'fixture', 'e1.json'),
    JSON.stringify({ s1: { definition_en: { text: 'Missing rights.' } } })
  );
  expectFail('Missing rights', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /Missing rights/i);
}

// 2. Unaudited source
{
  const dir = makeTempProject('unaudited-source');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'e2.json'),
    JSON.stringify({ id: 'e2', headword: 'test', status: 'draft', senses: [{ key: 's1', pos: 'noun' }] })
  );
  fs.writeFileSync(
    path.join(dir, 'data', 'layers', 'original', 'e2.json'),
    JSON.stringify({
      s1: {
        definition_en: {
          text: 'Unaudited external.',
          rights: { class: 'wiktionary', source_id: 'src-wikt', audit_ref: 'LA-1' }
        }
      }
    })
  );
  expectFail('Unaudited source', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /status "not_audited"/i);
}

// 3. Mixed / conflicting layers
{
  const dir = makeTempProject('mixed-classes');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'e3.json'),
    JSON.stringify({ id: 'e3', headword: 'test', status: 'fixture', senses: [{ key: 's1', pos: 'noun' }] })
  );
  fs.writeFileSync(
    path.join(dir, 'data', 'layers', 'fixture', 'e3.json'),
    JSON.stringify({ s1: { definition_en: { text: 'A', rights: { class: 'fixture' } } } })
  );
  fs.writeFileSync(
    path.join(dir, 'data', 'layers', 'original', 'e3.json'),
    JSON.stringify({
      s1: {
        definition_en: {
          text: 'B',
          rights: { class: 'original', author_id: 'a1', authoring_method: 'independent', origin: 'human', contributor_permission: true }
        }
      }
    })
  );
  expectFail('Mixed/conflicting classes', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /Field conflict/i);
}

// 4. Release fails when D1/D5/D7/D10 are unresolved
{
  const dir = makeTempProject('release-blocked-d1');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'e4.json'),
    JSON.stringify({ id: 'e4', headword: 'test', status: 'published', senses: [{ key: 's1', pos: 'noun' }] })
  );
  expectFail('Release blocked by unresolved D1', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'release', copyStatic: false }), /D1/i);
}

// 5. Release fails when D5 is false even if D1, D7, D10 are true
{
  const dir = makeTempProject('release-blocked-d5-false', {
    D1_data_source_approved: true,
    D5_style_guide_approved: false,
    D7_reviewers_registered: true,
    D10_licences_approved: true,
    release_enabled: true
  });
  fs.writeFileSync(path.join(dir, 'LICENSE'), 'Pending');
  expectFail('Release blocked by D5=false', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'release', copyStatic: false }), /D5/i);
}

// 6. Release fails when D5 is missing even if D1, D7, D10 are true
{
  const dir = makeTempProject('release-blocked-d5-missing', {
    D1_data_source_approved: true,
    D7_reviewers_registered: true,
    D10_licences_approved: true,
    release_enabled: true
  });
  fs.writeFileSync(path.join(dir, 'LICENSE'), 'Pending');
  expectFail('Release blocked by missing D5', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'release', copyStatic: false }), /D5/i);
}

// 7. Release fails when D7 is false even if D1, D5, D10 are true
{
  const dir = makeTempProject('release-blocked-d7', {
    D1_data_source_approved: true,
    D5_style_guide_approved: true,
    D7_reviewers_registered: false,
    D10_licences_approved: true,
    release_enabled: true
  });
  expectFail('Release blocked by unresolved D7', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'release', copyStatic: false }), /D7/i);
}

// 8. Fixture in release mode fails
{
  const dir = makeTempProject('fixture-in-release', {
    D1_data_source_approved: true,
    D5_style_guide_approved: true,
    D7_reviewers_registered: true,
    D10_licences_approved: true,
    release_enabled: true
  });
  fs.writeFileSync(path.join(dir, 'LICENSE'), 'Pending');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'e5.json'),
    JSON.stringify({ id: 'e5', headword: 'test', status: 'fixture', senses: [{ key: 's1', pos: 'noun' }], rights_default: { class: 'fixture' } })
  );
  expectFail('Fixture in release mode', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'release', copyStatic: false }), /forbidden in release mode/i);
}

// 9. Original provenance checks
{
  const dir = makeTempProject('original-provenance');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'e6.json'),
    JSON.stringify({ id: 'e6', headword: 'test', status: 'draft', senses: [{ key: 's1', pos: 'noun' }] })
  );
  fs.writeFileSync(
    path.join(dir, 'data', 'layers', 'original', 'e6.json'),
    JSON.stringify({
      s1: {
        definition_en: {
          text: 'Test',
          rights: { class: 'original', author_id: 'a1', authoring_method: 'edited_from_source', origin: 'human', contributor_permission: true }
        }
      }
    })
  );
  expectFail('Original edited_from_source rejected', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /independent/i);
}

// 10. Recursive external-request check catches nested JS fetch, ignores comments
{
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'shobdo-ext-'));
  fs.mkdirSync(path.join(out, 'src', 'nested'), { recursive: true });
  fs.writeFileSync(path.join(out, 'src', 'nested', 'ok.js'), '// Docs: https://example.com\nconst x = 1;');
  checkNoExternalRequests(out);

  fs.writeFileSync(path.join(out, 'src', 'nested', 'bad.js'), 'fetch("https://evil.example/data.json");');
  expectFail('Nested external fetch rejected', () => checkNoExternalRequests(out), /External URL reference found/i);
}

// 11. Bundle parsing + rights precedence (field/item -> sense.rights_default -> entry.rights_default)
{
  const dir = makeTempProject('bundle-inheritance');
  fs.writeFileSync(
    path.join(dir, 'licenses', 'audit-register.json'),
    JSON.stringify({
      schema_version: 'LA-1',
      sources: [
        { source_id: 'src-tatoeba', name: 'Tatoeba', status: 'approved_with_conditions' },
        { source_id: 'src-oewn', name: 'Open English WordNet', status: 'approved_with_conditions' }
      ]
    })
  );
  const origRights = {
    class: 'original',
    author_id: 'afrajul-ai',
    authoring_method: 'independent',
    origin: 'human',
    contributor_permission: true
  };
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'bundle.json'),
    JSON.stringify({
      entries: [
        {
          id: 'b1',
          headword: 'answer',
          status: 'draft',
          rights_default: origRights,
          senses: [
            {
              key: 's1',
              pos: 'verb',
              definition_en: { text: 'To reply to a question.' },
              examples: [
                {
                  en: 'Please answer me.',
                  bn: 'দয়া করে আমাকে উত্তর দিন।',
                  rights: {
                    class: 'tatoeba',
                    source_id: 'src-tatoeba',
                    audit_ref: 'LA-1',
                    licence_id: 'CC-BY-2.0-FR',
                    attribution_text: 'Tatoeba contributor'
                  }
                }
              ]
            },
            {
              key: 's2',
              pos: 'noun',
              rights_default: {
                class: 'oewn',
                source_id: 'src-oewn',
                audit_ref: 'LA-1',
                licence_id: 'CC-BY-4.0',
                attribution_text: 'OEWN 2025'
              },
              definition_en: { text: 'A spoken or written reply.' },
              translations: [{ text: 'উত্তর', rights: origRights }]
            }
          ]
        }
      ]
    })
  );
  const outDir = path.join(dir, '_out');
  const res = buildSite({ rootDir: dir, outDir, mode: 'test', copyStatic: false });
  assert.equal(res.entryCount, 1);
  assert.equal(res.attributionCount, 2);
  const built = JSON.parse(fs.readFileSync(path.join(outDir, 'data', 'dictionary.json'), 'utf8'));
  assert.deepEqual(built.entries[0].entry_rights_summary.classes, ['oewn', 'original', 'tatoeba']);
  console.log('PASS: Bundle parsing & rights precedence (field/item -> sense -> entry)');
}

// 12. Explicitly invalid/null field rights cannot silently inherit default
{
  const dir = makeTempProject('explicit-invalid-rights');
  const origRights = {
    class: 'original',
    author_id: 'afrajul-ai',
    authoring_method: 'independent',
    origin: 'human',
    contributor_permission: true
  };
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'null-rights.json'),
    JSON.stringify({
      id: 'nr1',
      headword: 'test',
      status: 'draft',
      rights_default: origRights,
      senses: [{ key: 's1', pos: 'noun', definition_en: { text: 'Test.', rights: null } }]
    })
  );
  expectFail('Explicit null field rights rejected', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /Missing rights/i);

  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'null-rights.json'),
    JSON.stringify({
      id: 'nr1',
      headword: 'test',
      status: 'draft',
      rights_default: origRights,
      senses: [{ key: 's1', pos: 'noun', definition_en: { text: 'Test.', rights: { class: 'bogus' } } }]
    })
  );
  expectFail('Explicit bogus field rights rejected', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /Invalid rights class/i);
}

// 13. Duplicate entry ID across bundle/files rejected
{
  const dir = makeTempProject('duplicate-id');
  const origRights = {
    class: 'original',
    author_id: 'afrajul-ai',
    authoring_method: 'independent',
    origin: 'human',
    contributor_permission: true
  };
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'bundle.json'),
    JSON.stringify({
      entries: [
        { id: 'dup-1', headword: 'one', status: 'draft', rights_default: origRights, senses: [{ key: 's1', pos: 'noun' }] },
        { id: 'dup-1', headword: 'two', status: 'draft', rights_default: origRights, senses: [{ key: 's1', pos: 'noun' }] }
      ]
    })
  );
  expectFail('Duplicate entry id rejected', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /Duplicate entry id/i);
}

// 14. Inline vs layer field conflict rejected
{
  const dir = makeTempProject('inline-layer-conflict');
  const origRights = {
    class: 'original',
    author_id: 'afrajul-ai',
    authoring_method: 'independent',
    origin: 'human',
    contributor_permission: true
  };
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'c1.json'),
    JSON.stringify({
      id: 'c1',
      headword: 'book',
      status: 'draft',
      rights_default: origRights,
      senses: [{ key: 's1', pos: 'noun', definition_en: { text: 'Inline definition.' } }]
    })
  );
  fs.writeFileSync(
    path.join(dir, 'data', 'layers', 'original', 'c1.json'),
    JSON.stringify({
      s1: { definition_en: { text: 'Layer definition.', rights: origRights } }
    })
  );
  expectFail('Inline vs layer conflict rejected', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'test', copyStatic: false }), /Field conflict/i);
}

// 15. Inline fixture rights_default blocked in release mode even if status is published
{
  const dir = makeTempProject('inline-fixture-release', {
    D1_data_source_approved: true,
    D5_style_guide_approved: true,
    D7_reviewers_registered: true,
    D10_licences_approved: true,
    release_enabled: true
  });
  fs.writeFileSync(path.join(dir, 'LICENSE'), 'MIT');
  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'bundle.json'),
    JSON.stringify({
      entries: [
        {
          id: 'f1',
          headword: 'test',
          status: 'published',
          rights_default: { class: 'fixture' },
          senses: [{ key: 's1', pos: 'noun', definition_en: { text: 'Sample.' } }]
        }
      ]
    })
  );
  expectFail('Inline fixture blocked in release mode', () => buildSite({ rootDir: dir, outDir: path.join(dir, '_out'), mode: 'release', copyStatic: false }), /forbidden in release mode/i);
}

// 16. Malformed JSON, invalid bundle, and failed validation preserve existing outDir atomically
{
  const dir = makeTempProject('atomic-output');
  const outDir = path.join(dir, '_out');
  fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'data', 'dictionary.json'), '{"sentinel":true}');

  fs.writeFileSync(path.join(dir, 'data', 'entries', 'bad.json'), '{not valid json');
  expectFail('Malformed JSON preserves outDir', () => buildSite({ rootDir: dir, outDir, mode: 'test', copyStatic: false }), /JSON|Unexpected/i);
  assert.equal(fs.readFileSync(path.join(outDir, 'data', 'dictionary.json'), 'utf8'), '{"sentinel":true}');

  fs.writeFileSync(path.join(dir, 'data', 'entries', 'bad.json'), JSON.stringify({ entries: 'not-an-array' }));
  expectFail('Invalid bundle shape preserves outDir', () => buildSite({ rootDir: dir, outDir, mode: 'test', copyStatic: false }), /must be an array/i);
  assert.equal(fs.readFileSync(path.join(outDir, 'data', 'dictionary.json'), 'utf8'), '{"sentinel":true}');

  fs.writeFileSync(
    path.join(dir, 'data', 'entries', 'bad.json'),
    JSON.stringify({ id: 'bad1', headword: 'bad', status: 'draft', senses: [{ key: 's1', pos: 'noun', definition_en: { text: 'No rights.' } }] })
  );
  expectFail('Missing rights preserves outDir', () => buildSite({ rootDir: dir, outDir, mode: 'test', copyStatic: false }), /Missing rights/i);
  assert.equal(fs.readFileSync(path.join(outDir, 'data', 'dictionary.json'), 'utf8'), '{"sentinel":true}');
  console.log('PASS: Existing output directory untouched across malformed JSON, invalid bundle, and failed validation');
}

console.log('All 16 negative, governance, and bundle tests passed!');
             
