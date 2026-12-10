import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSeedRecords } from '../server/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'src', 'data');
const outFile = path.join(outDir, 'initialRecords.json');

const records = loadSeedRecords();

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

console.log(`Synced ${records.length} canonical seed records to src/data/initialRecords.json.`);
