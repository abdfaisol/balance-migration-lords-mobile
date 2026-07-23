import React, { useState, useEffect, useMemo } from 'react';
import { UploadCloud, Database, Search, Terminal, History, Plus, Trash2, ArrowLeft, Activity, RefreshCw, Copy } from 'lucide-react';
import './index.css';

const RESOURCE_NAMES = ['food', 'wood', 'stone', 'ore', 'gold'];

const formatNumber = (num) => {
  if (num === 0) return '0';
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return num.toString();
};

export default function App() {
  const [view, setView] = useState('new'); // 'new', 'history', 'result'
  
  // New Migration state
  const [oldFile, setOldFile] = useState(null);
  const [newFile, setNewFile] = useState(null);
  const [title, setTitle] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  // Result state
  const [currentResult, setCurrentResult] = useState(null); // { id, title, data }
  const [search, setSearch] = useState('');
  const [queueStatus, setQueueStatus] = useState([]);
  
  // Dummy state
  const [dummyData, setDummyData] = useState(null);

  useEffect(() => {
    let interval;
    if (view === 'result' && currentResult && currentResult.id) {
      fetchQueueStatus(currentResult.id);
      interval = setInterval(() => {
        fetchQueueStatus(currentResult.id);
      }, 3000);
    } else if (view === 'dummy') {
      fetchDummyStatus();
      interval = setInterval(fetchDummyStatus, 2000);
    }
    return () => clearInterval(interval);
  }, [view, currentResult]);

  const fetchDummyStatus = async () => {
    try {
      const res = await fetch('http://localhost:3001/api/dummy-queue/status');
      const data = await res.json();
      setDummyData(data);
    } catch (err) {}
  };

  const handleResetDummy = async () => {
    try {
      await fetch('http://localhost:3001/api/dummy-queue/reset', { method: 'POST' });
      fetchDummyStatus();
    } catch (err) {}
  };

  const fetchQueueStatus = async (id) => {
    try {
      const res = await fetch(`http://localhost:3001/api/migration/${id}/queue`);
      const data = await res.json();
      setQueueStatus(data);
    } catch (err) {
      console.error('Fetch queue error', err);
    }
  };

  const handleToggleQueueStatus = async (cmdId, currentStatus) => {
    try {
      const newStatus = currentStatus === 'done' ? 'pending' : 'done';
      await fetch(`http://localhost:3001/api/queue/status/${cmdId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      // Segera perbarui state lokal agar UI instan merespons
      setQueueStatus(prev => prev.map(q => q.id === cmdId ? { ...q, status: newStatus } : q));
    } catch (err) {
      console.error('Toggle status error', err);
    }
  };

  // History state
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (view === 'history') {
      fetchHistory();
    }
  }, [view]);

  const fetchHistory = async () => {
    try {
      const res = await fetch('http://localhost:3001/api/history');
      const data = await res.json();
      setHistory(data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpload = async () => {
    if (!oldFile || !newFile) return alert('Silakan pilih kedua file CSV.');
    
    setIsUploading(true);
    const formData = new FormData();
    formData.append('oldBank', oldFile);
    formData.append('newBank', newFile);
    formData.append('title', title || `Migrasi ${new Date().toLocaleString()}`);

    try {
      const res = await fetch('http://localhost:3001/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      setCurrentResult(data);
      setView('result');
      setOldFile(null);
      setNewFile(null);
      setTitle('');
    } catch (err) {
      alert('Error upload: ' + err.message);
    }
    setIsUploading(false);
  };

  const loadMigration = async (id) => {
    try {
      const res = await fetch(`http://localhost:3001/api/migration/${id}`);
      const data = await res.json();
      setCurrentResult(data);
      setView('result');
    } catch (err) {
      alert('Error load data: ' + err.message);
    }
  };

  const deleteMigration = async (e, id) => {
    e.stopPropagation();
    if (!confirm('Hapus riwayat ini?')) return;
    try {
      await fetch(`http://localhost:3001/api/migration/${id}`, { method: 'DELETE' });
      fetchHistory();
    } catch (err) {
      alert('Error delete: ' + err.message);
    }
  };

  const filteredData = useMemo(() => {
    if (!currentResult || !currentResult.data) return [];
    if (!search) return currentResult.data;
    return currentResult.data.filter(d => d.player.toLowerCase().includes(search.toLowerCase()));
  }, [currentResult, search]);

  const copyAllCommands = () => {
    const allCommands = filteredData.flatMap(d => d.commands).join('\n');
    navigator.clipboard.writeText(allCommands);
    alert('Semua perintah berhasil disalin!');
  };

  return (
    <div className="container">
      <header>
        <h1>Asetbal Migration Checker</h1>
        <div className="nav-tabs">
          <button className={`tab-btn ${view === 'new' ? 'active' : ''}`} onClick={() => setView('new')}>
            <Plus size={18} /> New Migration
          </button>
          <button className={`tab-btn ${view === 'history' ? 'active' : ''}`} onClick={() => setView('history')}>
            <History size={18} /> History
          </button>
          <button className={`tab-btn ${view === 'dummy' ? 'active' : ''}`} onClick={() => setView('dummy')}>
            <Activity size={18} /> Bot Simulator
          </button>
        </div>
      </header>

      {view === 'new' && (
        <div className="upload-section">
          <div className="input-group">
            <label>Judul Migrasi (Opsional)</label>
            <input 
              type="text" 
              className="text-input" 
              placeholder="Contoh: Migrasi Season 4" 
              value={title} 
              onChange={e => setTitle(e.target.value)} 
            />
          </div>
          
          <div className="upload-grid">
            <div className={`upload-card ${oldFile ? 'active' : ''}`}>
              <input type="file" className="file-input" accept=".csv" onChange={e => setOldFile(e.target.files[0])} />
              {oldFile ? <CheckCircleIcon /> : <UploadCloud className="upload-icon" />}
              <div className="upload-title">Data Bank Lama</div>
              <div className="upload-desc">{oldFile ? oldFile.name : 'Pilih CSV Bank Lama'}</div>
            </div>

            <div className={`upload-card ${newFile ? 'active' : ''}`}>
              <input type="file" className="file-input" accept=".csv" onChange={e => setNewFile(e.target.files[0])} />
              {newFile ? <CheckCircleIcon /> : <Database className="upload-icon" />}
              <div className="upload-title">Data Bank Baru</div>
              <div className="upload-desc">{newFile ? newFile.name : 'Pilih CSV Bank Baru'}</div>
            </div>
          </div>
          
          <button className="btn btn-primary btn-large" onClick={handleUpload} disabled={isUploading || !oldFile || !newFile}>
            {isUploading ? 'Memproses...' : 'Proses & Generate Commands'}
          </button>
        </div>
      )}

      {view === 'history' && (
        <div className="history-list">
          {history.length === 0 ? (
            <div className="empty-state">Belum ada riwayat migrasi.</div>
          ) : (
            history.map(h => (
              <div key={h.id} className="history-card" onClick={() => loadMigration(h.id)}>
                <div>
                  <div className="history-title">{h.title}</div>
                  <div className="history-date">{new Date(h.created_at).toLocaleString()}</div>
                </div>
                <button className="btn-icon" onClick={(e) => deleteMigration(e, h.id)}>
                  <Trash2 size={18} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {view === 'dummy' && dummyData && (
        <div className="results-card" style={{ maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
          <h2>Dummy Bot Simulator</h2>
          <p className="upload-desc" style={{ marginBottom: '2rem' }}>Panggil API dari bot otomasimu ke <code>/api/dummy-queue/next</code> dan <code>/api/dummy-queue/done/9999</code> untuk mensimulasikan perubahan status.</p>
          
          <div style={{ padding: '2rem', background: 'var(--background)', borderRadius: '8px', marginBottom: '1.5rem', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '1.25rem', fontFamily: 'monospace', color: '#A78BFA', marginBottom: '1.5rem' }}>
              {dummyData.command.split('\n').map((cmd, i) => (
                <div key={i}>{cmd}</div>
              ))}
            </div>
            
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '50px', background: dummyData.status === 'done' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(251, 191, 36, 0.2)', color: dummyData.status === 'done' ? '#10B981' : '#FBBF24', fontWeight: 600 }}>
              {dummyData.status === 'done' ? '✅ DONE (Bot Berhasil)' : '⏳ PENDING (Menunggu Bot...)'}
            </div>
          </div>

          <button className="btn btn-secondary" onClick={handleResetDummy}>
            <RefreshCw size={18} /> Reset Status ke Pending
          </button>
        </div>
      )}

      {view === 'result' && currentResult && (
        <div className="results-card">
          <div className="results-header">
            <div>
              <button className="btn-text" onClick={() => setView('history')}>
                <ArrowLeft size={18} /> Kembali
              </button>
              <div className="results-title" style={{ marginTop: '0.5rem' }}>
                <Terminal size={24} color="var(--primary)" />
                Hasil: {currentResult.title}
              </div>
            </div>
            
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <input 
                type="text" 
                className="search-input" 
                placeholder="Cari nama player..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button className="btn" onClick={copyAllCommands}>
                Copy Semua Commands
              </button>
            </div>
          </div>

          <div style={{ marginBottom: '3rem', paddingBottom: '2rem', borderBottom: '1px solid var(--border)' }}>
            <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Activity size={20} color="var(--primary)" />
              Live Execution Queue
            </h3>
            
            <div style={{ marginBottom: '1.5rem', background: 'var(--background)', padding: '1rem', borderRadius: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                <span>Progress Eksekusi Bot</span>
                <span>{queueStatus.filter(q => q.status === 'done').length} / {queueStatus.length} Selesai</span>
              </div>
              <div style={{ width: '100%', height: '8px', background: 'var(--border)', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ 
                  width: `${queueStatus.length === 0 ? 0 : (queueStatus.filter(q => q.status === 'done').length / queueStatus.length) * 100}%`, 
                  height: '100%', 
                  background: 'var(--primary)',
                  transition: 'width 0.3s ease'
                }}></div>
              </div>
            </div>

            <div style={{ maxHeight: '350px', overflowY: 'auto', background: 'var(--background)', border: '1px solid var(--border)', borderRadius: '8px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 1 }}>
                  <tr>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', borderBottom: '1px solid var(--border)', width: '10%' }}>No. Antrean</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', borderBottom: '1px solid var(--border)', width: '15%' }}>Player</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', borderBottom: '1px solid var(--border)', width: '40%' }}>Commands</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center', borderBottom: '1px solid var(--border)', width: '15%' }}>Status</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center', borderBottom: '1px solid var(--border)', width: '20%' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {queueStatus.map((q, idx) => (
                    <tr key={q.id} style={{ opacity: q.status === 'done' ? 0.6 : 1 }}>
                      <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', verticalAlign: 'top' }}>#{q.id}</td>
                      <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', fontWeight: 500, verticalAlign: 'top' }}>{q.player}</td>
                      <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', fontFamily: 'monospace', color: q.status === 'done' ? 'var(--text-muted)' : '#A78BFA', textDecoration: q.status === 'done' ? 'line-through' : 'none' }}>
                        {q.command.split('\n').map((cmd, i) => (
                          <div key={i}>{cmd}</div>
                        ))}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', textAlign: 'center', verticalAlign: 'top' }}>
                        {q.status === 'done' ? (
                          <span style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#10B981', padding: '0.25rem 0.75rem', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 600 }}>✅ DONE</span>
                        ) : (
                          <span style={{ background: 'rgba(251, 191, 36, 0.2)', color: '#FBBF24', padding: '0.25rem 0.75rem', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 600 }}>⏳ PENDING</span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', textAlign: 'center', verticalAlign: 'top' }}>
                        <button 
                          onClick={() => handleToggleQueueStatus(q.id, q.status)}
                          style={{
                            background: 'transparent',
                            border: '1px solid ' + (q.status === 'done' ? '#FBBF24' : '#10B981'),
                            color: q.status === 'done' ? '#FBBF24' : '#10B981',
                            padding: '0.35rem 0.75rem',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            fontWeight: 500
                          }}
                        >
                          {q.status === 'done' ? 'Ubah Pending' : 'Ubah Done'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {queueStatus.length === 0 && (
                    <tr>
                      <td colSpan="4" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Tidak ada antrean command.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="table-container">
            <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Rincian Perubahan Saldo
            </h3>
            <table>
              <thead>
                <tr>
                  <th>Player Name</th>
                  <th>Food</th>
                  <th>Wood</th>
                  <th>Stone</th>
                  <th>Ore</th>
                  <th>Gold</th>
                  <th>Generated Commands</th>
                </tr>
              </thead>
              <tbody>
                {filteredData.map((row, idx) => (
                  <tr key={idx}>
                    <td className="player-name">{row.player}</td>
                    {RESOURCE_NAMES.map((_, rIdx) => (
                      <td key={rIdx}>
                        <div className="val-old">Old: {formatNumber(row.oldVals[rIdx])}</div>
                        <div className="val-new">New: {formatNumber(row.newVals[rIdx])}</div>
                        <div className="val-total">Tot: {formatNumber(row.totals[rIdx])}</div>
                      </td>
                    ))}
                    <td>
                      <div className="command-cell" style={{ position: 'relative' }}>
                        {row.commands.length > 0 ? (
                          <>
                            <button 
                              onClick={() => navigator.clipboard.writeText(row.commands.join('\n'))}
                              style={{
                                position: 'absolute',
                                top: '4px',
                                right: '4px',
                                background: 'var(--surface)',
                                border: '1px solid var(--border)',
                                color: 'var(--text-muted)',
                                padding: '0.25rem',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                              title="Copy commands"
                            >
                              <Copy size={14} />
                            </button>
                            {row.commands.map((cmd, i) => {
                              const qItem = queueStatus.find(q => q.player === row.player);
                              const isDone = qItem && qItem.status === 'done';
                              return (
                                <div key={i} style={{ 
                                  color: isDone ? '#10B981' : '#FBBF24',
                                  textDecoration: isDone ? 'line-through' : 'none',
                                  marginBottom: '4px',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  paddingRight: '2rem'
                                }}>
                                  <span>{cmd}</span>
                                  <span>{isDone ? '✓' : '⏳'}</span>
                                </div>
                              );
                            })}
                          </>
                        ) : 'Tidak ada saldo'}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function CheckCircleIcon() {
  return (
    <svg className="upload-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
      <polyline points="22 4 12 14.01 9 11.01"></polyline>
    </svg>
  );
}
