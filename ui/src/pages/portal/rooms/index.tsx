import React, { useState, useEffect } from 'react';
import PortalLayout from '@/components/PortalLayout';
import { getRooms, createRoom, getEntities, getStatus } from '@/lib/api';

interface Room {
  id: number;
  name: string;
  default_entities: string[];
  climate_entity: string;
}

interface TabletInfo {
  tablet_uuid: string;
  room_name?: string;
}

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [tablets, setTablets] = useState<string[]>([]);
  const [allEntities, setAllEntities] = useState<{ entity_id: string; friendly_name: string; domain: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // New room form
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newClimate, setNewClimate] = useState('');
  const [selectedEntities, setSelectedEntities] = useState<string[]>([]);
  const [entitySearch, setEntitySearch] = useState('');
  const [saving, setSaving] = useState(false);

  const [expandedRoom, setExpandedRoom] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [roomRes, statusRes, entRes] = await Promise.all([
        getRooms(),
        getStatus().catch(() => ({ connected_tablets: [] })),
        getEntities().catch(() => ({ entities: [] })),
      ]);
      setRooms(roomRes.rooms);
      setTablets(statusRes.connected_tablets || []);
      setAllEntities(entRes.entities?.map((e: any) => ({
        entity_id: e.entity_id,
        friendly_name: e.friendly_name,
        domain: e.domain,
      })) || []);
    } catch (e: any) {
      setError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await createRoom({
        name: newName.trim().toLowerCase(),
        default_entities: selectedEntities,
        climate_entity: newClimate,
      });
      setNewName('');
      setNewClimate('');
      setSelectedEntities([]);
      setShowForm(false);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
    setSaving(false);
  };

  const toggleEntity = (entityId: string) => {
    setSelectedEntities((prev) =>
      prev.includes(entityId)
        ? prev.filter((e) => e !== entityId)
        : [...prev, entityId]
    );
  };

  const filteredEntities = allEntities.filter(
    (e) =>
      e.friendly_name.toLowerCase().includes(entitySearch.toLowerCase()) ||
      e.entity_id.toLowerCase().includes(entitySearch.toLowerCase())
  );

  const climateEntities = allEntities.filter((e) => e.domain === 'climate');

  return (
    <PortalLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>Kamers</h1>
        <button onClick={() => setShowForm(!showForm)} style={styles.addBtn}>
          {showForm ? 'Annuleren' : '+ Kamer toevoegen'}
        </button>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {/* Nieuwe kamer formulier */}
      {showForm && (
        <div style={styles.formCard}>
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Nieuwe kamer</h3>

          <label style={styles.label}>Kamernaam</label>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="bijv. woonkamer"
            style={styles.input}
          />

          <label style={styles.label}>Klimaat entity (optioneel)</label>
          <select
            value={newClimate}
            onChange={(e) => setNewClimate(e.target.value)}
            style={styles.input}
          >
            <option value="">Geen</option>
            {climateEntities.map((e) => (
              <option key={e.entity_id} value={e.entity_id}>
                {e.friendly_name} ({e.entity_id})
              </option>
            ))}
          </select>

          <label style={styles.label}>
            Default entities ({selectedEntities.length} geselecteerd)
          </label>
          <input
            type="text"
            value={entitySearch}
            onChange={(e) => setEntitySearch(e.target.value)}
            placeholder="Zoek entities..."
            style={{ ...styles.input, marginBottom: 8 }}
          />
          <div style={styles.entityPicker}>
            {filteredEntities.slice(0, 50).map((e) => {
              const checked = selectedEntities.includes(e.entity_id);
              return (
                <div
                  key={e.entity_id}
                  onClick={() => toggleEntity(e.entity_id)}
                  style={{
                    ...styles.entityPickerItem,
                    background: checked ? 'var(--bg-hover)' : 'transparent',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    readOnly
                    style={{ marginRight: 8, accentColor: 'var(--accent)' }}
                  />
                  <span style={{ fontSize: 12 }}>{e.friendly_name}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                    {e.entity_id}
                  </span>
                </div>
              );
            })}
          </div>

          <button
            onClick={handleCreate}
            disabled={saving || !newName.trim()}
            style={{ ...styles.saveBtn, opacity: saving ? 0.6 : 1 }}
          >
            {saving ? 'Opslaan...' : 'Kamer aanmaken'}
          </button>
        </div>
      )}

      {/* Kamers overzicht */}
      {loading ? (
        <div style={styles.placeholder}>Laden...</div>
      ) : rooms.length === 0 ? (
        <div style={styles.placeholder}>
          Geen kamers geconfigureerd. Klik op "+ Kamer toevoegen" om te beginnen.
        </div>
      ) : (
        <div style={styles.roomGrid}>
          {rooms.map((room) => {
            const roomTablets = tablets.filter(() => false); // TODO: match via API
            const expanded = expandedRoom === room.id;

            return (
              <div
                key={room.id}
                style={styles.roomCard}
                onClick={() => setExpandedRoom(expanded ? null : room.id)}
              >
                <div style={styles.roomHeader}>
                  <h3 style={{ fontSize: 16, fontWeight: 600, textTransform: 'capitalize' }}>
                    {room.name}
                  </h3>
                  <span style={styles.entityCount}>
                    {room.default_entities.length} entities
                  </span>
                </div>

                {room.climate_entity && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    🌡️ {room.climate_entity}
                  </div>
                )}

                {expanded && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                      Gekoppelde entities:
                    </div>
                    {room.default_entities.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        Geen entities gekoppeld
                      </div>
                    ) : (
                      room.default_entities.map((eid) => (
                        <div key={eid} style={styles.entityTag}>{eid}</div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Verbonden tablets */}
      <div style={{ marginTop: 32 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>
          Verbonden tablets ({tablets.length})
        </h2>
        {tablets.length === 0 ? (
          <div style={styles.placeholder}>
            Geen tablets verbonden. Open EDDY op een tablet om te registreren.
          </div>
        ) : (
          <div style={styles.roomGrid}>
            {tablets.map((tid) => (
              <div key={tid} style={styles.tabletCard}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>📱 {tid.slice(0, 8)}...</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  UUID: {tid}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PortalLayout>
  );
}

const styles: Record<string, React.CSSProperties> = {
  addBtn: {
    padding: '8px 16px',
    background: 'var(--accent)',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    color: '#fff',
    fontSize: 13,
    fontWeight: 600,
  },
  error: {
    background: '#2d1518',
    border: '1px solid var(--danger)',
    color: 'var(--danger)',
    padding: '10px 14px',
    borderRadius: 'var(--radius-sm)',
    marginBottom: 16,
    fontSize: 13,
  },
  formCard: {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: 24,
    marginBottom: 24,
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
  entityPicker: {
    maxHeight: 200,
    overflowY: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--bg-input)',
  },
  entityPickerItem: {
    display: 'flex',
    alignItems: 'center',
    padding: '6px 10px',
    cursor: 'pointer',
    borderBottom: '1px solid var(--border)',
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
  roomGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: 12,
  },
  roomCard: {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: 16,
    cursor: 'pointer',
  },
  roomHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  entityCount: {
    fontSize: 11,
    padding: '2px 8px',
    background: 'var(--bg-card)',
    borderRadius: 10,
    color: 'var(--text-muted)',
  },
  entityTag: {
    display: 'inline-block',
    fontSize: 11,
    padding: '2px 8px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text-secondary)',
    marginRight: 4,
    marginBottom: 4,
  },
  tabletCard: {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: 16,
  },
  placeholder: {
    padding: 40,
    textAlign: 'center',
    color: 'var(--text-muted)',
    fontSize: 14,
  },
};
