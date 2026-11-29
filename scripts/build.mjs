/**
 * @file Stage 2+ build, governance-gate, provenance, attribution, font/licence copy, and external-request enforcement script.
 * Zero external dependencies. Supports --mode=test|release and --out=<dir>.
 * Supports both individual entry files and multi-entry bundle files ({ entries: [...] }) with inline senses.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const VALID_CLASSES = new Set([
  'original',
  'wiktionary',
  'wordnet',
  'tatoeba',
  'oewn',
  'fixture'
]);

const EXTERNAL_CLASSES = new Set(['wiktionary', 'wordnet', 'tatoeba', 'oewn']);

const SENSE_CONTENT_FIELDS = [
  'definition_en',
  'explanation_bn',
  'translations',
  'examples',
  'relations',
  'phrases',
  'usage_note'
];

function assertReleaseGovernance(rootDir) {
  const govPath = path.join(rootDir, 'docs', 'governance.json');
  if (!fs.existsSync(govPath)) {
    throw new Error('Release blocked: missing docs/governance.json');
  }
  const gov = JSON.parse(fs.readFileSync(govPath, 'utf8'));
  if (gov.D1_data_source_approved !== true) {
    throw new Error('Release blocked: D1 (data source & LA-1 audit) is not approved');
  }
  if (gov.D5_style_guide_approved !== true) {
    throw new Error('Release blocked: D5 (Bengali style guide SG-0.1) is not approved');
  }
  if (gov.D7_reviewers_registered !== true) {
    throw new Error('Release blocked: D7 (qualified reviewers) is not registered');
  }
  if (gov.D10_licences_approved !== true) {
    throw new Error('Release blocked: D10 (code/data licences) is not approved');
  }
  if (gov.release_enabled !== true) {
    throw new Error('Release blocked: release_enabled is false in docs/governance.json');
  }
  if (!fs.existsSync(path.join(rootDir, 'LICENSE'))) {
    throw new Error('Release blocked: LICENSE file missing (D10/G6)');
  }
}

function validateRights(rights, contextLabel, auditMap, mode) {
  if (!rights || typeof rights !== 'object') {
    throw new Error(`Missing rights on ${contextLabel}`);
  }
  if (!VALID_CLASSES.has(rights.class)) {
    throw new Error(`Invalid rights class "${rights.class}" on ${contextLabel}`);
  }
  if (mode === 'release' && rights.class === 'fixture') {
    throw new Error(`Fixture rights class is forbidden in release mode (${contextLabel})`);
  }

  if (rights.class === 'original') {
    if (!rights.author_id || typeof rights.author_id !== 'string') {
      throw new Error(`Original field missing author_id on ${contextLabel}`);
    }
    if (rights.authoring_method !== 'independent') {
      throw new Error(
        `Original field must have authoring_method "independent" (got "${rights.authoring_method}") on ${contextLabel}`
      );
    }
    if (rights.origin !== 'human' && rights.origin !== 'ai_assisted') {
      throw new Error(`Original field has invalid origin "${rights.origin}" on ${contextLabel}`);
    }
    if (rights.origin === 'ai_assisted' && (!rights.ai_model || !rights.prompt_id)) {
      throw new Error(`AI-assisted original field missing ai_model or prompt_id on ${contextLabel}`);
    }
    if (rights.contributor_permission !== true) {
      throw new Error(`Original field missing contributor_permission: true on ${contextLabel}`);
    }
  }

  if (EXTERNAL_CLASSES.has(rights.class)) {
    const audit = auditMap.get(rights.source_id);
    if (!audit) {
      throw new Error(`Unknown source_id "${rights.source_id}" on ${contextLabel}`);
    }
    if (audit.status !== 'approved' && audit.status !== 'approved_with_conditions') {
      throw new Error(
        `Source "${rights.source_id}" has status "${audit.status}" (must be approved) on ${contextLabel}`
      );
    }
    if (!rights.audit_ref) {
      throw new Error(`Missing audit_ref on external field ${contextLabel}`);
    }
    if (!rights.attribution_text && !rights.licence_id) {
      throw new Error(`Missing attribution_text and licence_id on external field ${contextLabel}`);
    }
  }
}

function recordAttribution(resolved, attributions) {
  if (EXTERNAL_CLASSES.has(resolved.class)) {
    attributions.set(resolved.source_id, resolved.attribution_text || resolved.licence_id);
  }
}

function resolveExplicitOrFallbackRights(obj, fallbackRights) {
  if (obj && typeof obj === 'object' && Object.hasOwn(obj, 'rights') && obj.rights !== undefined) {
    return obj.rights;
  }
  return fallbackRights;
}

function validateAndRecordFieldValue(value, fallbackRights, contextLabel, auditMap, mode, classesUsed, attributions) {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      validateRights(fallbackRights, contextLabel, auditMap, mode);
      classesUsed.add(fallbackRights.class);
      recordAttribution(fallbackRights, attributions);
    } else {
      value.forEach((item, idx) => {
        const resolved = resolveExplicitOrFallbackRights(item, fallbackRights);
        validateRights(resolved, `${contextLabel}[${idx}]`, auditMap, mode);
        classesUsed.add(resolved.class);
        recordAttribution(resolved, attributions);
      });
    }
  } else {
    const resolved = resolveExplicitOrFallbackRights(value, fallbackRights);
    validateRights(resolved, contextLabel, auditMap, mode);
    classesUsed.add(resolved.class);
    recordAttribution(resolved, attributions);
  }
}

function loadEntryRecords(entriesDir) {
  const entryFiles = fs.existsSync(entriesDir)
    ? fs.readdirSync(entriesDir).filter((f) => f.endsWith('.json')).sort()
    : [];

  const records = [];
  for (const file of entryFiles) {
    const parsed = JSON.parse(fs.readFileSync(path.join(entriesDir, file), 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Invalid entry file root in ${file}`);
    }
    if (Object.hasOwn(parsed, 'entries')) {
      if (!Array.isArray(parsed.entries)) {
        throw new Error(`Invalid bundle "entries" field in ${file} (must be an array)`);
      }
      parsed.entries.forEach((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new Error(`Invalid entry object at ${file}[${idx}]`);
        }
        records.push({ file: `${file}[${idx}]`, skeleton: item });
      });
    } else {
      records.push({ file, skeleton: parsed });
    }
  }
  return records;
}

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

export function checkNoExternalRequests(outDir) {
  const inspectExts = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);
  const urlPattern = /https?:\/\//i;

  for (const fullPath of walkFiles(outDir)) {
    const ext = path.extname(fullPath).toLowerCase();
    if (!inspectExts.has(ext)) continue;

    const relPath = path.relative(outDir, fullPath).replace(/\\/g, '/');
    let content = fs.readFileSync(fullPath, 'utf8');

    if (ext === '.js' || ext === '.mjs' || ext === '.css') {
      content = stripComments(content);
    } else if (ext === '.svg') {
      content = content.replace(/http:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink)/g, '');
    } else if (relPath === 'data/dictionary.json' || relPath === 'data/attributions.json') {
      content = content.replace(/"source_url"\s*:\s*"https?:\/\/[^"]*"/g, '"source_url": ""');
    }

    if (urlPattern.test(content)) {
      throw new Error(`External URL reference found in built asset: ${relPath}`);
    }
  }
}

export function buildSite({ rootDir, outDir, mode, copyStatic = true }) {
  if (mode !== 'test' && mode !== 'release') {
    throw new Error(`Invalid build mode: ${mode}`);
  }

  if (mode === 'release') {
    assertReleaseGovernance(rootDir);
  }

  const auditPath = path.join(rootDir, 'licenses', 'audit-register.json');
  const auditData = JSON.parse(fs.readFileSync(auditPath, 'utf8'));
  const auditMap = new Map(auditData.sources.map((s) => [s.source_id, s]));

  const layersRoot = path.join(rootDir, 'data', 'layers');
  const activeLayers = fs.existsSync(layersRoot)
    ? fs.readdirSync(layersRoot).filter((name) =>
        fs.statSync(path.join(layersRoot, name)).isDirectory()
      )
    : [];

  for (const layerName of activeLayers) {
    if (EXTERNAL_CLASSES.has(layerName)) {
      const hasApproved = auditData.sources.some(
        (s) =>
          (s.status === 'approved' || s.status === 'approved_with_conditions') &&
          s.name.toLowerCase().includes(layerName)
      );
      if (!hasApproved) {
        throw new Error(`External layer folder "/data/layers/${layerName}" exists without audit approval`);
      }
    }
  }

  const entriesDir = path.join(rootDir, 'data', 'entries');
  const entryRecords = loadEntryRecords(entriesDir);

  const builtEntries = [];
  const attributions = new Map();
  const seenEntryIds = new Set();

  for (const { file, skeleton } of entryRecords) {
    const entryId = skeleton.id;
    if (!entryId || typeof entryId !== 'string') {
      throw new Error(`Entry missing valid string id in ${file}`);
    }
    if (seenEntryIds.has(entryId)) {
      throw new Error(`Duplicate entry id "${entryId}" in ${file}`);
    }
    seenEntryIds.add(entryId);

    if (mode === 'release' && skeleton.status !== 'published') {
      throw new Error(`Non-published entry "${entryId}" (status: ${skeleton.status}) forbidden in release mode`);
    }

    const merged = structuredClone(skeleton);
    const entryDefaultRights = Object.hasOwn(skeleton, 'rights_default') ? skeleton.rights_default : null;
    if (mode === 'release' && entryDefaultRights?.class === 'fixture') {
      throw new Error(`Fixture rights class is forbidden in release mode (${entryId}.rights_default)`);
    }

    const classesUsed = new Set();
    const fieldOwners = new Map();

    // Validate inline top-level fields (ipa, forms) if present in entry file
    for (const topField of ['ipa', 'forms']) {
      if (merged[topField] !== undefined) {
        fieldOwners.set(topField, 'inline');
        validateAndRecordFieldValue(
          merged[topField],
          entryDefaultRights,
          `${entryId}.${topField}`,
          auditMap,
          mode,
          classesUsed,
          attributions
        );
      }
    }

    // Validate inline sense content fields if present in entry file
    for (const sense of merged.senses || []) {
      const senseDefault = resolveRightsFallback(sense, entryDefaultRights);
      for (const fieldName of SENSE_CONTENT_FIELDS) {
        if (sense[fieldName] === undefined) continue;
        const fieldKey = `${sense.key}.${fieldName}`;
        fieldOwners.set(fieldKey, 'inline');
        validateAndRecordFieldValue(
          sense[fieldName],
          senseDefault,
          `${entryId}.${fieldKey}`,
          auditMap,
          mode,
          classesUsed,
          attributions
        );
      }
    }

    // Merge and validate external/overlay layer files
    for (const layerName of activeLayers) {
      const layerFile = path.join(layersRoot, layerName, `${entryId}.json`);
      if (!fs.existsSync(layerFile)) continue;

      const layerData = JSON.parse(fs.readFileSync(layerFile, 'utf8'));

      for (const topField of ['ipa', 'forms']) {
        if (layerData[topField] !== undefined) {
          if (fieldOwners.has(topField)) {
            throw new Error(
              `Field conflict on "${entryId}.${topField}" between "${fieldOwners.get(topField)}" and "${layerName}"`
            );
          }
          fieldOwners.set(topField, layerName);
          merged[topField] = layerData[topField];
          validateAndRecordFieldValue(
            layerData[topField],
            entryDefaultRights,
            `${entryId}.${topField}`,
            auditMap,
            mode,
            classesUsed,
            attributions
          );
        }
      }

      for (const sense of merged.senses || []) {
        const layerSense = layerData[sense.key];
        if (!layerSense) continue;
        const senseDefault = resolveRightsFallback(sense, entryDefaultRights);

        for (const fieldName of SENSE_CONTENT_FIELDS) {
          if (layerSense[fieldName] === undefined) continue;
          const fieldKey = `${sense.key}.${fieldName}`;
          if (fieldOwners.has(fieldKey)) {
            throw new Error(
              `Field conflict on "${entryId}.${fieldKey}" between "${fieldOwners.get(fieldKey)}" and "${layerName}"`
            );
          }
          fieldOwners.set(fieldKey, layerName);
          sense[fieldName] = layerSense[fieldName];
          validateAndRecordFieldValue(
            layerSense[fieldName],
            senseDefault,
            `${entryId}.${fieldKey}`,
            auditMap,
            mode,
            classesUsed,
            attributions
          );
        }
      }
    }

    merged.entry_rights_summary = { classes: [...classesUsed].sort() };
    builtEntries.push(merged);
  }

  // Stage output on the same filesystem as outDir, validate, then swap atomically with rollback
  const outParent = path.dirname(outDir);
  fs.mkdirSync(outParent, { recursive: true });
  const stageDir = fs.mkdtempSync(path.join(outParent, '.shobdo-stage-'));
  let backupDir = null;

  try {
    fs.mkdirSync(path.join(stageDir, 'data'), { recursive: true });
    fs.writeFileSync(
      path.join(stageDir, 'data', 'dictionary.json'),
      JSON.stringify({ mode, entries: builtEntries }, null, 2)
    );
    fs.writeFileSync(
      path.join(stageDir, 'data', 'attributions.json'),
      JSON.stringify({ sources: [...attributions.entries()] }, null, 2)
    );

    if (copyStatic) {
      for (const staticFile of ['index.html', 'manifest.json', 'sw.js']) {
        const src = path.join(rootDir, staticFile);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(stageDir, staticFile));
        }
      }
      if (mode === 'release') {
        const outManifest = path.join(stageDir, 'manifest.json');
        if (fs.existsSync(outManifest)) {
          const manifest = JSON.parse(fs.readFileSync(outManifest, 'utf8'));
          manifest.name = 'SHOBDO (শব্দ)';
          manifest.description = 'Offline English-Bengali Learner\'s Dictionary';
          fs.writeFileSync(outManifest, JSON.stringify(manifest, null, 2));
        }
        const outHtml = path.join(stageDir, 'index.html');
        if (fs.existsSync(outHtml)) {
          let html = fs.readFileSync(outHtml, 'utf8');
          html = html
            .replace('<title>SHOBDO (শব্দ) — Test Build</title>', '<title>SHOBDO (শব্দ)</title>')
            .replace('<div id="test-banner" class="test-banner" role="alert">', '<div id="test-banner" class="test-banner" role="alert" hidden>');
          fs.writeFileSync(outHtml, html);
        }
      }
      const srcFolder = path.join(rootDir, 'src');
      if (fs.existsSync(srcFolder)) {
        fs.cpSync(srcFolder, path.join(stageDir, 'src'), { recursive: true });
      }
      const fontsFolder = path.join(rootDir, 'fonts');
      if (fs.existsSync(fontsFolder)) {
        fs.cpSync(fontsFolder, path.join(stageDir, 'fonts'), { recursive: true });
      }
      const oflSrc = path.join(rootDir, 'licenses', 'src-bn-font', 'OFL-1.1.txt');
      if (fs.existsSync(oflSrc)) {
        const oflDestDir = path.join(stageDir, 'licenses', 'src-bn-font');
        fs.mkdirSync(oflDestDir, { recursive: true });
        fs.copyFileSync(oflSrc, path.join(oflDestDir, 'OFL-1.1.txt'));
      }
      checkNoExternalRequests(stageDir);
    }

    if (fs.existsSync(outDir)) {
      backupDir = path.join(outParent, `.shobdo-backup-${process.pid}-${Date.now()}`);
      fs.renameSync(outDir, backupDir);
    }
    try {
      fs.renameSync(stageDir, outDir);
    } catch (swapErr) {
      if (backupDir && fs.existsSync(backupDir) && !fs.existsSync(outDir)) {
        fs.renameSync(backupDir, outDir);
      }
      throw swapErr;
    }
    if (backupDir) {
      fs.rmSync(backupDir, { recursive: true, force: true });
      backupDir = null;
    }
  } finally {
    if (fs.existsSync(stageDir)) {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }

  return { entryCount: builtEntries.length, attributionCount: attributions.size };
}

function resolveRightsFallback(sense, entryDefaultRights) {
  if (sense && typeof sense === 'object' && Object.hasOwn(sense, 'rights_default') && sense.rights_default !== undefined) {
    return sense.rights_default;
  }
  return entryDefaultRights;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Map(
    process.argv.slice(2).map((arg) => {
      const [k, v] = arg.replace(/^--/, '').split('=');
      return [k, v];
    })
  );
  const mode = args.get('mode') || 'test';
  const outDir = path.resolve(args.get('out') || '_site');
  const rootDir = process.cwd();

  const result = buildSite({ rootDir, outDir, mode, copyStatic: true });
  console.log(`Build succeeded (${mode}): ${result.entryCount} entries.`);
          }
  
