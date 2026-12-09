import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSeedRecords } from '../server/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dbJsonPath = path.join(rootDir, 'data', 'sim-records.json');
const outDir = path.join(rootDir, 'src', 'data');
const outFile = path.join(outDir, 'initialRecords.json');

let records = [];
if (fs.existsSync(dbJsonPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(dbJsonPath, 'utf8'));
    if (parsed.schemaVersion === 2 && Array.isArray(parsed.records) && parsed.records.length > 0) {
      records = parsed.records;
    }
  } catch {
    records = [];
  }
}

if (records.length === 0) {
  records = loadSeedRecords();
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  outFile,
  JSON.stringify(
    {
      seedTotal: records.length,
      generatedAt: new Date().toISOString(),
      records,
    },
    null,
    2
  ),
  'utf8'
);

console.log(`Synced ${records.length} records to src/data/initialRecords.json for static builds.`);
