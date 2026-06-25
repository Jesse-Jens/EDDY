import React, { useState, useEffect, useCallback } from 'react';
import PortalLayout from '@/components/PortalLayout';
import { getEntities, getDomains, getMappings, createMapping, deleteMapping } from '@/lib/api';

const DOMAIN_ICONS: Record<string, string> = {
  light: '💡',
  switch: '🔌',
  lock: '🔒',
  climate: '🌡️',
  sensor: '📊',
  binary_sensor: '⚡',
  cover: '🪟',
  fan: '🌀',
  media_player: '🔊',
  camera: '📷',
};

interface Entity {
  entity_id: string;
  state: string;
  friendly_name: string;
  domain: string;
  attributes: Record<string, any>;
}

interface Mapping {
  id: number;
  commands: string[];
  entity_id: string;
  service: string;
  parameters: Record<string, any>;
  room_name: string;
}

export default function EntitiesPage() {
  const [entities, setEntities] = useState<Entity[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [search, setSearch] = useState('');
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [selectedEntity, setSelectedEntity] = useState<Entity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Mapping form state
  const [commands, setCommands] = useState<string[]>(['']);
  const [service, setService] = useState('');
  const [roomName, setRoomName] = useState('');
  const [params, setParams] = useState('{}');
  const [saving, setSaving] = useState(false);

  const loadEntities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [entRes, mapRes] = await Promise.all([
        getEntities(selectedDomain || undefined),
        getMappings(),
      ]);
      setEntities(entRes.entities);
      setMappings(mapRes.mappings);
    } catch (e: any) {
      setError(e.message || 'Kan entities niet laden');
    }
    setLoading(false);
  }, [selectedDomain]);

  useEffect(() => {
    getDomains().then((res) => setDomains(res.domains)).catch(() => {});
    loadEntities();
  }, [loadEntities]);

  const filtered = entities.filter((e) =>
    e.friendly_name.toLowerCase().includes(search.toLowerCase()) ||
    e.entity_id.toLowerCase().includes(search.toLowerCase())
  );

  const entityMappings = mappings.filter(
    (m) => m.entity_id === selectedEntity?.entity_id
  );

  const guessService = (entity: Entity) => {
    const domain = entity.domain;
    if (domain === 'light') return 'light.toggle';
    if (domain === 'switch') return 'switch.toggle';
    if (domain === 'lock') return 'lock.lock';
    if (domain === 'climate') return 'climate.set_temperature';
    if (domain === 'cover') return 'cover.toggle';
    if (domain === 'fan') return 'fan.toggle';
    if (domain === 'media_player') return 'media_player.toggle';
    return `${domain}.toggle`;
  };

  const selectEntity = (entity: Entity) => {
    setSelectedEntity(entity);
    setService(guessService(entity));
    setCommands(['']);
    setRoomName('');
    setParams('{}');
  };

  const handleSave = async () => {
    if (!selectedEntity) return;
    const validCommands = commands.filter((c) => c.trim());
    if (!validCommands.length) return;

    setSaving(true);
    try {
      let parsedParams = {};
      try { parsedParams = JSON.parse(params); } catch {}

      await createMapping({
        commands: validCommands,
        entity_id: selectedEntity.entity_id,
        service,
        parameters: parsedParams,
        room_name: roomName,
      });
      await loadEntities();
      setCommands(['']);
      setParams('{}');
    } catch (e: any) {
      setError(e.message);
    }
    setSaving(false);
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteMapping(id);
      await loadEntities();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <PortalLayout>
      <h1 style={styles.title}>Entity Browser</h1>

      {error && (
        <div style={styles.error}>{error}</div>
      )}

      <div style={styles.controls}>
        <input
          type="text"
          placeholder="Zoek entity..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={styles.searchInput}
        />
        <select
          value={selectedDomain}
          onChange={(e) => setSelectedDomain(e.target.value)}
          style={styles.domainSelect}
        >
          <option value="">Alle domeinen</option>
          {domains.map((d) => (
            <option key={d} value={d}>{DOMAIN_ICONS[d] || '📦'} {d}</option>
          ))}
        </select>
        <button onClick={loadEntities} style={styles.refreshBtn}>
          ↻ Vernieuwen
        </button>
      </div>

      <div style={styles.layout}>
        {/* Entity lijst */}
        <div style={styles.entityList}>
          <div style={styles.listHeader}>
            {loading ? 'Laden...' : `${filtered.length} entities`}
          </div>
          <div style={styles.listScroll}>
            {filtered.map((entity) => {
              const hasMappings = mappings.some((m) => m.entity_id === entity.entity_id);
              const isSelected = selectedEntity?.entity_id === entity.entity_id;
              return (
                <div
                  key={entity.entity_id}
                  onClick={() => selectEntity(entity)}
                  style={{
                    ...styles.entityItem,
                    background: isSelected ? 'var(--bg-hover)' : 'transparent',
                    borderLeft: isSelected ? '3px solid var(--accent)' : '3px solid transparent',
                  }}
                >
                  <div style={styles.entityRow}>
                    <span style={styles.entityIcon}>
                      {DOMAIN_ICONS[entity.domain] || '📦'}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={styles.entityName}>{entity.friendly_name}</div>
                      <div style={styles.entityId}>{entity.entity_id}</div>
                    </div>
                    <div style={{
                      ...styles.stateBadge,
                      background: entity.state === 'on' ? 'var(--success)' :
                                  entity.state === 'off' ? 'var(--text-muted)' :
                                  'var(--warning)',
                    }}>
                      {entity.state}
                    </div>
                    {hasMappings && <span style={styles.mappedDot} title="Heeft mappings">●</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Detail + mapping panel */}
        <div style={styles.detailPanel}>
          {selectedEntity ? (
            <>
              <div style={styles.detailHeader}>
                <span style={{ fontSize: 24 }}>{DOMAIN_ICONS[selectedEntity.domain] || '📦'}</span>
                <div>
                  <h2 style={styles.detailTitle}>{selectedEntity.friendly_name}</h2>
                  <div style={styles.detailId}>{selectedEntity.entity_id}</div>
                </div>
              </div>

              <div style={styles.detailState}>
                Status: <strong>{selectedEntity.state}</strong>
              </div>

              {/* Bestaande mappings */}
              {entityMappings.length > 0 && (
                <div style={styles.section}>
                  <h3 style={styles.sectionTitle}>Bestaande mappings</h3>
                  {entityMappings.map((m) => (
                    <div key={m.id} style={styles.mappingItem}>
                      <div style={{ flex: 1 }}>
                        <div style={styles.mappingCmds}>
                          {m.commands.map((c, i) => (
                            <span key={i} style={styles.cmdTag}>{c}</span>
                          ))}
                        </div>
                        <div style={styles.mappingService}>
                          → {m.service}
                          {m.room_name && <span style={styles.roomTag}>{m.room_name}</span>}
                        </div>
                      </div>
                      <button
                        onClick={() => handleDelete(m.id)}
                        style={styles.deleteBtn}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Nieuwe mapping formulier */}
              <div style={styles.section}>
                <h3 style={styles.sectionTitle}>Nieuwe mapping toevoegen</h3>

                <label style={styles.label}>Spraakcommando's</label>
                {commands.map((cmd, i) => (
                  <div key={i} style={styles.cmdInputRow}>
                    <input
                      type="text"
                      value={cmd}
                      placeholder={i === 0 ? 'bijv. "woonkamer licht aan"' : 'alias...'}
                      onChange={(e) => {
                        const next = [...commands];
                        next[i] = e.target.value;
                        setCommands(next);
                      }}
                      style={styles.input}
                    />
                    {i > 0 && (
                      <button
                        onClick={() => setCommands(commands.filter((_, j) => j !== i))}
                        style={styles.removeCmdBtn}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
                <button
                  onClick={() => setCommands([...commands, ''])}
                  style={styles.addCmdBtn}
                >
                  + Alias toevoegen
                </button>

                <label style={styles.label}>Service</label>
                <input
                  type="text"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  placeholder="light.turn_on"
                  style={styles.input}
                />

                <label style={styles.label}>Kamer (optioneel)</label>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="woonkamer"
                  style={styles.input}
                />

                <label style={styles.label}>Parameters (JSON)</label>
                <textarea
                  value={params}
                  onChange={(e) => setParams(e.target.value)}
                  rows={3}
                  style={{ ...styles.input, resize: 'vertical' }}
                />

                <button
                  onClick={handleSave}
                  disabled={saving || !commands.some((c) => c.trim())}
                  style={{
                    ...styles.saveBtn,
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  {saving ? 'Opslaan...' : 'Mapping opslaan'}
                </button>
              </div>
            </>
          ) : (
            <div style={styles.placeholder}>
              ← Selecteer een entity om mappings te beheren
            </div>
          )}
        </div>
      </div>
    </PortalLayout>
  );
}

const styles: Record<string, React.CSSProperties> = {
  title: { fontSize: 20, fontWeight: 600, marginBottom: 20 },
  error: {
    background: '#2d1518',
    border: '1px solid var(--danger)',
    color: 'var(--danger)',
    padding: '10px 14px',
    borderRadius: 'var(--radius-sm)',
    marginBottom: 16,
    fontSize: 13,
  },
  controls: { display: 'flex', gap: 10, marginBottom: 20 },
  searchInput: {
    flex: 1,
    padding: '8px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    outline: 'none',
  },
  domainSelect: {
    padding: '8px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    outline: 'none',
    minWidth: 160,
  },
  refreshBtn: {
    padding: '8px 16px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
  },
  layout: { display: 'flex', gap: 24, height: 'calc(100vh - 160px)' },
  entityList: {
    width: 420,
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
  },
  listHeader: {
    padding: '10px 16px',
    fontSize: 12,
    color: 'var(--text-muted)',
    borderBottom: '1px solid var(--border)',
  },
  listScroll: { flex: 1, overflowY: 'auto' },
  entityItem: { padding: '10px 16px', cursor: 'pointer' },
  entityRow: { display: 'flex', alignItems: 'center', gap: 10 },
  entityIcon: { fontSize: 18, flexShrink: 0 },
  entityName: { fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  entityId: { fontSize: 11, color: 'var(--text-muted)' },
  stateBadge: {
    fontSize: 10,
    padding: '2px 8px',
    borderRadius: 10,
    color: '#000',
    fontWeight: 600,
    flexShrink: 0,
  },
  mappedDot: { color: 'var(--accent)', fontSize: 10, flexShrink: 0 },
  detailPanel: {
    flex: 1,
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: 24,
    overflowY: 'auto',
  },
  detailHeader: { display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 },
  detailTitle: { fontSize: 18, fontWeight: 600 },
  detailId: { fontSize: 12, color: 'var(--text-muted)' },
  detailState: {
    fontSize: 13,
    color: 'var(--text-secondary)',
    padding: '8px 12px',
    background: 'var(--bg-card)',
    borderRadius: 'var(--radius-sm)',
    marginBottom: 20,
  },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 14, fontWeight: 600, marginBottom: 12, color: 'var(--text-secondary)' },
  mappingItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 12px',
    background: 'var(--bg-card)',
    borderRadius: 'var(--radius-sm)',
    marginBottom: 8,
  },
  mappingCmds: { display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 4 },
  cmdTag: {
    fontSize: 11,
    padding: '2px 8px',
    background: 'var(--bg-hover)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text-primary)',
  },
  mappingService: { fontSize: 12, color: 'var(--text-muted)' },
  roomTag: {
    fontSize: 10,
    padding: '1px 6px',
    background: 'var(--accent)',
    color: '#fff',
    borderRadius: 8,
    marginLeft: 6,
  },
  deleteBtn: {
    padding: '4px 8px',
    background: 'transparent',
    border: '1px solid var(--danger)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--danger)',
    fontSize: 12,
    flexShrink: 0,
  },
  label: { display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4, marginTop: 12 },
  input: {
    width: '100%',
    padding: '8px 12px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-primary)',
    outline: 'none',
  },
  cmdInputRow: { display: 'flex', gap: 6, marginBottom: 6 },
  removeCmdBtn: {
    padding: '4px 8px',
    background: 'transparent',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-muted)',
    fontSize: 12,
  },
  addCmdBtn: {
    padding: '4px 12px',
    background: 'transparent',
    border: '1px dashed var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-muted)',
    fontSize: 12,
    marginTop: 4,
  },
  saveBtn: {
    marginTop: 16,
    padding: '10px 24px',
    background: 'var(--accent)',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13,
    width: '100%',
  },
  placeholder: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    color: 'var(--text-muted)',
    fontSize: 14,
  },
};
