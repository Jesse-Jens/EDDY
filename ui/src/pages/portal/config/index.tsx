import React, { useState, useEffect } from 'react';
import PortalLayout from '@/components/PortalLayout';
import { getHaStatus, getOllamaStatus } from '@/lib/api';

interface ConnectionStatus {
  status: string;
  url?: string;
  host?: string;
  ha_version?: string;
  model?: string;
  available_models?: string[];
  model_loaded?: boolean;
  error?: string;
}

export default function ConfigPage() {
  const [haUrl, setHaUrl] = useState('http://localhost:8123');
  const [haToken, setHaToken] = useState('');
  const [haStatus, setHaStatus] = useState<ConnectionStatus | null>(null);
  const [haTesting, setHaTesting] = useState(false);

  const [ollamaStatus, setOllamaStatus] = useState<ConnectionStatus | null>(null);
  const [ollamaTesting, setOllamaTesting] = useState(false);

  const [wakeWord, setWakeWord] = useState('porcupine');
  const [language, setLanguage] = useState('nl');

  useEffect(() => {
    testOllama();
  }, []);

  const testHa = async () => {
    setHaTesting(true);
    try {
      const status = await getHaStatus();
      setHaStatus(status);
    } catch (e: any) {
      setHaStatus({ status: 'error', error: e.message });
    }
    setHaTesting(false);
  };

  const testOllama = async () => {
    setOllamaTesting(true);
    try {
      const status = await getOllamaStatus();
      setOllamaStatus(status);
    } catch (e: any) {
      setOllamaStatus({ status: 'error', error: e.message });
    }
    setOllamaTesting(false);
  };

  return (
    <PortalLayout>
      <h1 style={{ fontSize: 20, fontWeight: 600, marginBottom: 24 }}>Instellingen</h1>

      {/* Home Assistant */}
      <div style={styles.card}>
        <h2 style={styles.cardTitle}>Home Assistant</h2>

        <label style={styles.label}>URL</label>
        <input
          type="text"
          value={haUrl}
          onChange={(e) => setHaUrl(e.target.value)}
          placeholder="http://192.168.1.x:8123"
          style={styles.input}
        />

        <label style={styles.label}>Long-Lived Access Token</label>
        <input
          type="password"
          value={haToken}
          onChange={(e) => setHaToken(e.target.value)}
          placeholder="Token uit HA → Profiel → Long-Lived Access Tokens"
          style={styles.input}
        />
        <div style={styles.hint}>
          Open Home Assistant → Profiel (linksonder) → Long-Lived Access Tokens → Token aanmaken
        </div>

        <div style={styles.buttonRow}>
          <button onClick={testHa} disabled={haTesting} style={styles.testBtn}>
            {haTesting ? 'Testen...' : 'Verbinding testen'}
          </button>
          {haStatus && (
            <div style={{
              ...styles.statusBadge,
              background: haStatus.status === 'connected' ? '#0d2818' : '#2d1518',
              borderColor: haStatus.status === 'connected' ? 'var(--success)' : 'var(--danger)',
              color: haStatus.status === 'connected' ? 'var(--success)' : 'var(--danger)',
            }}>
              {haStatus.status === 'connected'
                ? `✓ Verbonden — HA v${haStatus.ha_version}`
                : `✕ ${haStatus.error || 'Niet bereikbaar'}`}
            </div>
          )}
        </div>
      </div>

      {/* Ollama */}
      <div style={styles.card}>
        <h2 style={styles.cardTitle}>Ollama (LLM)</h2>

        <div style={styles.buttonRow}>
          <button onClick={testOllama} disabled={ollamaTesting} style={styles.testBtn}>
            {ollamaTesting ? 'Testen...' : 'Status ophalen'}
          </button>
          {ollamaStatus && (
            <div style={{
              ...styles.statusBadge,
              background: ollamaStatus.status === 'connected' ? '#0d2818' : '#2d1518',
              borderColor: ollamaStatus.status === 'connected' ? 'var(--success)' : 'var(--danger)',
              color: ollamaStatus.status === 'connected' ? 'var(--success)' : 'var(--danger)',
            }}>
              {ollamaStatus.status === 'connected'
                ? `✓ Verbonden — ${ollamaStatus.host}`
                : `✕ ${ollamaStatus.error || 'Niet bereikbaar'}`}
            </div>
          )}
        </div>

        {ollamaStatus?.status === 'connected' && (
          <div style={{ marginTop: 12 }}>
            <label style={styles.label}>Actief model</label>
            <div style={styles.modelInfo}>
              <span style={{
                fontWeight: 600,
                color: ollamaStatus.model_loaded ? 'var(--success)' : 'var(--warning)',
              }}>
                {ollamaStatus.model}
                {ollamaStatus.model_loaded ? ' ✓' : ' (niet geladen)'}
              </span>
            </div>

            {ollamaStatus.available_models && ollamaStatus.available_models.length > 0 && (
              <>
                <label style={styles.label}>Beschikbare modellen</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {ollamaStatus.available_models.map((m) => (
                    <span key={m} style={styles.modelTag}>
                      {m}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Wake Word */}
      <div style={styles.card}>
        <h2 style={styles.cardTitle}>Wake Word</h2>

        <label style={styles.label}>Engine</label>
        <select
          value={wakeWord}
          onChange={(e) => setWakeWord(e.target.value)}
          style={styles.input}
        >
          <option value="porcupine">Porcupine (Picovoice)</option>
          <option value="openwakeword">openWakeWord (open source)</option>
        </select>

        {wakeWord === 'porcupine' && (
          <>
            <label style={styles.label}>Picovoice Access Key</label>
            <input
              type="password"
              placeholder="Picovoice access key"
              style={styles.input}
            />
            <div style={styles.hint}>
              Verkrijgbaar via picovoice.ai — gratis tier beschikbaar
            </div>
          </>
        )}
      </div>

      {/* Taal */}
      <div style={styles.card}>
        <h2 style={styles.cardTitle}>EDDY Instellingen</h2>

        <label style={styles.label}>Taal</label>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          style={styles.input}
        >
          <option value="nl">Nederlands</option>
          <option value="en">English</option>
        </select>

        <label style={styles.label}>Eigenaar naam</label>
        <input
          type="text"
          defaultValue="Jesse-Jens"
          placeholder="Naam van de eigenaar"
          style={styles.input}
        />
      </div>
    </PortalLayout>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: 24,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 600,
    marginBottom: 16,
    paddingBottom: 12,
    borderBottom: '1px solid var(--border)',
  },
  label: {
    display: 'block',
    fontSize: 12,
    color: 'var(--text-secondary)',
    marginBottom: 4,
    marginTop: 12,
  },
  input: {
    width: '100%',
    padding: '8px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    outline: 'none',
  },
  hint: {
    fontSize: 11,
    color: 'var(--text-muted)',
    marginTop: 4,
  },
  buttonRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
  },
  testBtn: {
    padding: '8px 20px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    fontSize: 13,
    fontWeight: 500,
    flexShrink: 0,
  },
  statusBadge: {
    fontSize: 12,
    padding: '6px 12px',
    borderRadius: 'var(--radius-sm)',
    border: '1px solid',
  },
  modelInfo: {
    padding: '8px 12px',
    background: 'var(--bg-card)',
    borderRadius: 'var(--radius-sm)',
    fontSize: 13,
  },
  modelTag: {
    fontSize: 11,
    padding: '3px 10px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text-secondary)',
  },
};
