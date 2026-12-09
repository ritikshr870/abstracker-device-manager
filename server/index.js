import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readDb,
  createRecord,
  updateRecord,
  bulkUpdateRecords,
  deleteRecord,
  bulkDeleteRecords,
  importRecords,
  resetToSeed,
} from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT) || 4080;

const app = express();
app.use(express.json({ limit: '10mb' }));

// Initialize JSON DB from seed.csv immediately on startup
readDb();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get('/api/records', (_req, res) => {
  const db = readDb();
  res.json({
    records: db.records,
    meta: {
      total: db.records.length,
      seedTotal: db.seedTotal,
      updatedAt: db.updatedAt,
    },
  });
});

app.post('/api/records', (req, res) => {
  try {
    const created = createRecord(req.body ?? {});
    res.status(201).json({ record: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create record' });
  }
});

app.put('/api/records/:id', (req, res) => {
  try {
    const updated = updateRecord(req.params.id, req.body ?? {});
    if (!updated) {
      return res.status(404).json({ error: 'Record not found' });
    }
    return res.json({ record: updated });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update record' });
  }
});

app.patch('/api/records/bulk', (req, res) => {
  try {
    const { ids, patch } = req.body ?? {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Select at least one record.' });
    }
    const result = bulkUpdateRecords(ids, patch ?? {});
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk update failed' });
  }
});

app.delete('/api/records/:id', (req, res) => {
  const deleted = deleteRecord(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Record not found' });
  }
  return res.json({ ok: true });
});

app.post('/api/records/bulk-delete', (req, res) => {
  const { ids } = req.body ?? {};
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one record.' });
  }
  const deleted = bulkDeleteRecords(ids);
  return res.json({ deleted });
});

app.post('/api/records/import', (req, res) => {
  try {
    const { rows, mode } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'No valid rows supplied for import.' });
    }
    const db = importRecords(rows, mode);
    return res.json({
      records: db.records,
      meta: { total: db.records.length, seedTotal: db.seedTotal, updatedAt: db.updatedAt },
    });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Import failed' });
  }
});

app.post('/api/records/reset', (_req, res) => {
  const db = resetToSeed();
  res.json({
    records: db.records,
    meta: { total: db.records.length, seedTotal: db.seedTotal, updatedAt: db.updatedAt },
  });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.use((_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`ABSTracker Management Portal running at http://localhost:${PORT}`);
});
