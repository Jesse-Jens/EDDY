const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `API fout: ${res.status}`);
  }
  return res.json();
}

// --- Status ---
export const getStatus = () => request<any>('/status');
export const getHaStatus = () => request<any>('/ha/status');
export const getOllamaStatus = () => request<any>('/ollama/status');

// --- Entities ---
export const getEntities = (domain?: string) =>
  request<{ entities: any[]; count: number }>(
    `/ha/entities${domain ? `?domain=${domain}` : ''}`
  );

export const getEntityState = (entityId: string) =>
  request<any>(`/ha/entities/${entityId}`);

export const getDomains = () =>
  request<{ domains: string[] }>('/ha/domains');

// --- Service calls ---
export const callService = (data: {
  domain: string;
  service: string;
  entity_id?: string;
  parameters?: Record<string, any>;
}) => request<any>('/ha/service', { method: 'POST', body: JSON.stringify(data) });

// --- Mappings ---
export const getMappings = () =>
  request<{ mappings: any[]; count: number }>('/mappings');

export const createMapping = (data: {
  commands: string[];
  entity_id: string;
  service: string;
  parameters?: Record<string, any>;
  room_name?: string;
}) => request<any>('/mappings', { method: 'POST', body: JSON.stringify(data) });

export const deleteMapping = (id: number) =>
  request<any>(`/mappings/${id}`, { method: 'DELETE' });

export const resolveCommand = (command: string, room?: string) =>
  request<any>(`/mappings/resolve?command=${encodeURIComponent(command)}${room ? `&room=${encodeURIComponent(room)}` : ''}`);

// --- Rooms ---
export const getRooms = () =>
  request<{ rooms: any[]; count: number }>('/rooms');

export const createRoom = (data: {
  name: string;
  default_entities?: string[];
  climate_entity?: string;
}) => request<any>('/rooms', { method: 'POST', body: JSON.stringify(data) });

export const getRoom = (name: string) =>
  request<any>(`/rooms/${encodeURIComponent(name)}`);

// --- Chat ---
export const sendChat = (message: string, room_context?: string) =>
  request<{ response: string; model: string }>('/chat', {
    method: 'POST',
    body: JSON.stringify({ message, room_context }),
  });
