const express = require('express');
const cors = require('cors');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const Papa = require('papaparse');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: 'uploads/' });

// Database initialization
const db = new sqlite3.Database('./database.sqlite');
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    data_json TEXT
  )`);
  
  db.run(`DROP TABLE IF EXISTS command_queue`);
  db.run(`CREATE TABLE IF NOT EXISTS command_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    migration_id INTEGER,
    player TEXT,
    commands TEXT,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
});

const RESOURCE_NAMES = ['food', 'wood', 'stone', 'ore', 'gold'];

const formatNumber = (num) => {
  if (num === 0) return '0';
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return num.toString();
};

const parseCSV = (filePath) => {
  return new Promise((resolve, reject) => {
    const fileContent = fs.readFileSync(filePath, 'utf8');
    Papa.parse(fileContent, {
      complete: (results) => {
        const dataMap = {};
        results.data.forEach(row => {
          if (row.length >= 6) {
            const playerName = row[0].trim();
            if (playerName) {
              dataMap[playerName] = [
                parseInt(row[1]) || 0,
                parseInt(row[2]) || 0,
                parseInt(row[3]) || 0,
                parseInt(row[4]) || 0,
                parseInt(row[5]) || 0
              ];
            }
          }
        });
        resolve(dataMap);
      },
      error: reject
    });
  });
};

app.post('/api/upload', upload.fields([{ name: 'oldBank' }, { name: 'newBank' }]), async (req, res) => {
  try {
    const oldFile = req.files['oldBank'][0];
    const newFile = req.files['newBank'][0];
    
    const title = req.body.title || `Migrasi ${new Date().toLocaleString()}`;

    const oldData = await parseCSV(oldFile.path);
    const newData = await parseCSV(newFile.path);

    const players = new Set([...Object.keys(oldData), ...Object.keys(newData)]);
    const result = [];

    players.forEach(player => {
      const oldVals = oldData[player] || [0, 0, 0, 0, 0];
      const newVals = newData[player] || [0, 0, 0, 0, 0];
      const totals = oldVals.map((val, idx) => val + newVals[idx]);
      
      const commands = [];
      totals.forEach((total, idx) => {
        if (total > 0) {
          commands.push(`asetbal ${player.replace(/\s+/g, '_')} ${RESOURCE_NAMES[idx]} ${formatNumber(total)}`);
        }
      });

      result.push({ player, oldVals, newVals, totals, commands });
    });

    result.sort((a, b) => a.player.localeCompare(b.player));

    // Save to DB
    const dataStr = JSON.stringify(result);
    db.run('INSERT INTO migrations (title, data_json) VALUES (?, ?)', [title, dataStr], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      const migrationId = this.lastID;
      
      // Insert into command_queue
      db.serialize(() => {
        const insertCmd = db.prepare('INSERT INTO command_queue (migration_id, player, commands) VALUES (?, ?, ?)');
        result.forEach(row => {
          if (row.commands.length > 0) {
            insertCmd.run(migrationId, row.player, JSON.stringify(row.commands));
          }
        });
        insertCmd.finalize();
      });
      
      // Cleanup files
      fs.unlinkSync(oldFile.path);
      fs.unlinkSync(newFile.path);
      
      res.json({ id: migrationId, title, data: result });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/history', (req, res) => {
  db.all('SELECT id, title, created_at FROM migrations ORDER BY id DESC', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/migration/:id', (req, res) => {
  db.get('SELECT * FROM migrations WHERE id = ?', [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Not found' });
    
    row.data = JSON.parse(row.data_json);
    delete row.data_json;
    res.json(row);
  });
});

app.delete('/api/migration/:id', (req, res) => {
    db.run('DELETE FROM migrations WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      
      // Hapus juga antrean commands dari migrasi yang bersangkutan
      db.run('DELETE FROM command_queue WHERE migration_id = ?', [req.params.id]);
      
      res.json({ success: true });
    });
});

// ==========================================
// API UNTUK EXECUTION QUEUE (AUTOMATION BOT)
// ==========================================

// Ambil 1 command (kode) yang masih pending
app.get('/api/queue/next', (req, res) => {
  db.get('SELECT id, player, commands FROM command_queue WHERE status = "pending" ORDER BY id ASC LIMIT 1', (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.json(null); // Jika tidak ada antrean lagi
    
    const cmds = JSON.parse(row.commands);
    res.json({
      id: row.id,
      player: row.player,
      command: cmds.join('\n')
    });
  });
});

// Tandai command (kode) sudah dijalankan (dipakai Bot)
app.post('/api/queue/done/:id', (req, res) => {
  db.run('UPDATE command_queue SET status = "done" WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, message: 'Berhasil ditandai selesai' });
  });
});

// Ubah status manual dari UI (bisa ubah kembali ke pending)
app.post('/api/queue/status/:id', (req, res) => {
  const { status } = req.body;
  db.run('UPDATE command_queue SET status = ? WHERE id = ?', [status, req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.get('/api/migration/:id/queue', (req, res) => {
  db.all('SELECT id, player, commands, status FROM command_queue WHERE migration_id = ? ORDER BY id ASC', [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const formattedRows = rows.map(r => ({
      id: r.id,
      player: r.player,
      command: JSON.parse(r.commands).join('\n'),
      status: r.status
    }));
    res.json(formattedRows);
  });
});

// ==========================================
// API DUMMY UNTUK TESTING BOT (TIDAK MASUK DATABASE/UI)
// ==========================================

let dummyQueueStatus = 'pending';

app.get('/api/dummy-queue/next', (req, res) => {
  if (dummyQueueStatus === 'pending') {
    res.json({ id: 9999, player: 'Player_Test', command: "asetbal Player_Test gold 5M\nasetbal Player_Test wood 2M" });
  } else {
    res.json(null); // Return null jika sudah di-post done
  }
});

app.post('/api/dummy-queue/done/:id', (req, res) => {
  if (req.params.id === '9999') {
    dummyQueueStatus = 'done';
  }
  res.json({ success: true, message: 'Dummy command berhasil diselesaikan' });
});

app.get('/api/dummy-queue/status', (req, res) => {
  res.json({
    id: 9999,
    player: 'Player_Test',
    command: "asetbal Player_Test gold 5M\nasetbal Player_Test wood 2M",
    status: dummyQueueStatus
  });
});

app.post('/api/dummy-queue/reset', (req, res) => {
  dummyQueueStatus = 'pending';
  res.json({ success: true, message: 'Dummy reset ke pending' });
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`Backend API running on http://localhost:${PORT}`);
});
