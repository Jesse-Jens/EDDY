import { v4 as uuidv4_fallback } from 'uuid';

const TABLET_ID_KEY = 'eddy_tablet_id';
const TABLET_ROOM_KEY = 'eddy_tablet_room';

export function getTabletId(): string {
  if (typeof window === 'undefined') return '';
  let id = localStorage.getItem(TABLET_ID_KEY);
  if (!id) {
    id = crypto.randomUUID?.() || `tablet-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(TABLET_ID_KEY, id);
  }
  return id;
}

export function getTabletRoom(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(TABLET_ROOM_KEY) || '';
}

export function setTabletRoom(room: string) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TABLET_ROOM_KEY, room);
}

export function createTabletWebSocket(
  tabletId: string,
  onMessage: (data: any) => void,
  onClose?: () => void,
): WebSocket | null {
  if (typeof window === 'undefined') return null;

  const wsUrl = (process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000') + `/ws/tablet/${tabletId}`;
  const ws = new WebSocket(wsUrl);

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      onMessage(data);
    } catch {}
  };

  ws.onclose = () => onClose?.();

  return ws;
}
