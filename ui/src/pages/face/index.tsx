import React, { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import EddyFace, { EddyState } from '@/components/EddyFace/EddyFace';
import { LipSyncController } from '@/components/LipSync/LipSync';
import PinScreen from '@/components/PinScreen/PinScreen';
import { getTabletId, getTabletRoom, setTabletRoom } from '@/lib/tablet';
import { getRooms, sendChat } from '@/lib/api';
import { MicrophoneStream } from '@/lib/audio';

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000';
const PIN_CODE = process.env.NEXT_PUBLIC_PIN || '1234';

export default function FacePage() {
  const router = useRouter();

  // Core state
  const [state, setState] = useState<EddyState>('idle');
  const [room, setRoom] = useState('');
  const [tabletId, setTabletId] = useState('');
  const [mouthAmp, setMouthAmp] = useState(0);
  const [micActive, setMicActive] = useState(false);

  // UI state
  const [showRoomSelect, setShowRoomSelect] = useState(false);
  const [rooms, setRooms] = useState<{ name: string }[]>([]);
  const [response, setResponse] = useState('');
  const [showResponse, setShowResponse] = useState(false);
  const [transcription, setTranscription] = useState('');
  const [inputText, setInputText] = useState('');
  const [showInput, setShowInput] = useState(false);
  const [showPin, setShowPin] = useState(false);

  // Startup intro
  const [introPhase, setIntroPhase] = useState<'hidden' | 'sliding' | 'complete'>('hidden');

  // Refs
  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicrophoneStream | null>(null);
  const lipSyncRef = useRef<LipSyncController | null>(null);
  const responseTimeout = useRef<NodeJS.Timeout>();
  const longPressTimer = useRef<NodeJS.Timeout>();

  // --- Init ---
  useEffect(() => {
    const id = getTabletId();
    const savedRoom = getTabletRoom();
    setTabletId(id);

    lipSyncRef.current = new LipSyncController((amp) => setMouthAmp(amp));

    if (savedRoom) {
      setRoom(savedRoom);
    } else {
      setShowRoomSelect(true);
    }

    getRooms().then((res) => setRooms(res.rooms)).catch(() => {});

    // Startup animatie
    setTimeout(() => setIntroPhase('sliding'), 300);
    setTimeout(() => setIntroPhase('complete'), 1800);

    return () => {
      micRef.current?.stop();
      lipSyncRef.current?.destroy();
    };
  }, []);

  // --- WebSocket ---
  useEffect(() => {
    if (!tabletId || !room) return;

    const ws = new WebSocket(`${WS_BASE}/ws/tablet/${tabletId}`);

    ws.onopen = () => {
      ws.send(JSON.stringify({
        room_name: room,
        display_name: `Tablet ${tabletId.slice(0, 8)}`,
      }));
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'state') {
          setState(data.state as EddyState);
          if (data.state === 'listening') setMicActive(true);
          else if (data.state === 'idle' || data.state === 'error') setMicActive(false);
        } else if (data.type === 'event') {
          if (data.event === 'wake_detected') {
            setState('listening');
            setTranscription('');
            setShowResponse(false);
          } else if (data.event === 'transcription') {
            setTranscription(data.text || '');
          }
        } else if (data.type === 'response') {
          setState('speaking');
          setResponse(data.text || data.response || '');
          setShowResponse(true);
          setTranscription('');

          // Lipsync audio afspelen
          if (data.audio && lipSyncRef.current) {
            try {
              await lipSyncRef.current.playWithSync(data.audio, data.timing || []);
            } catch (e) {
              console.error('Lipsync fout:', e);
            }
          }

          if (responseTimeout.current) clearTimeout(responseTimeout.current);
          responseTimeout.current = setTimeout(() => {
            setShowResponse(false);
            setState('idle');
            setMouthAmp(0);
          }, 6000);
        } else if (data.type === 'registered') {
          setState('idle');
        }
      } catch {}
    };

    ws.onclose = () => {
      setState('error');
      setMicActive(false);
      setTimeout(() => setState('idle'), 3000);
    };

    wsRef.current = ws;
    return () => { ws.close(); wsRef.current = null; };
  }, [tabletId, room]);

  // --- Microfoon ---
  useEffect(() => {
    if (micActive && wsRef.current?.readyState === WebSocket.OPEN) {
      const mic = new MicrophoneStream();
      mic.start((chunk) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(chunk);
        }
      });
      micRef.current = mic;
    } else {
      micRef.current?.stop();
      micRef.current = null;
    }
  }, [micActive]);

  // --- Handlers ---
  const selectRoom = (name: string) => {
    setRoom(name);
    setTabletRoom(name);
    setShowRoomSelect(false);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'set_room', room_name: name }));
    }
  };

  const handleTouchStart = () => {
    longPressTimer.current = setTimeout(() => {
      setShowInput(true);
    }, 600);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
    }
  };

  const handleTap = () => {
    if (state !== 'idle') return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'activate' }));
      setMicActive(true);
    } else {
      setShowInput(true);
    }
  };

  const handleSend = async () => {
    const msg = inputText.trim();
    if (!msg) return;
    setShowInput(false);
    setInputText('');
    setState('thinking');

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat', message: msg }));
    } else {
      try {
        const res = await sendChat(msg, room);
        setState('speaking');
        setResponse(res.response);
        setShowResponse(true);
        if (responseTimeout.current) clearTimeout(responseTimeout.current);
        responseTimeout.current = setTimeout(() => {
          setShowResponse(false);
          setState('idle');
        }, 8000);
      } catch {
        setState('error');
        setResponse('Kan geen verbinding maken met EDDY.');
        setShowResponse(true);
        setTimeout(() => setState('idle'), 3000);
      }
    }
  };

  const handlePortalAccess = () => {
    setShowPin(true);
  };

  const handlePinSuccess = () => {
    setShowPin(false);
    router.push('/portal/entities');
  };

  // --- Kamer selectie ---
  if (showRoomSelect) {
    return (
      <>
        <Head>
          <title>EDDY — Kamer selectie</title>
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no" />
        </Head>
        <div style={S.fullscreen}>
          <div style={S.roomSelectContainer}>
            <div style={S.introLogo}>EDDY</div>
            <p style={{ color: 'var(--text-muted)', marginBottom: 32, fontSize: 14 }}>
              Selecteer de kamer voor deze tablet
            </p>
            {rooms.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                Geen kamers geconfigureerd. Ga naar het portaal.
              </div>
            ) : (
              <div style={S.roomButtons}>
                {rooms.map((r) => (
                  <button key={r.name} onClick={() => selectRoom(r.name)} style={S.roomButton}>
                    {r.name}
                  </button>
                ))}
              </div>
            )}
            <button onClick={() => selectRoom('algemeen')}
              style={{ ...S.roomButton, marginTop: 24, opacity: 0.4 }}>
              Overslaan
            </button>
          </div>
        </div>
      </>
    );
  }

  // --- State label ---
  const stateLabels: Record<EddyState, string> = {
    idle: 'Stand-by',
    listening: 'Luisteren...',
    thinking: 'Nadenken...',
    speaking: 'Spreekt',
    error: 'Fout',
  };

  return (
    <>
      <Head>
        <title>EDDY</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no" />
      </Head>

      <div style={S.fullscreen}>
        {/* Startup intro achtergrond flits */}
        {introPhase !== 'complete' && (
          <div style={{
            ...S.introFlash,
            opacity: introPhase === 'sliding' ? 1 : 0,
          }} />
        )}

        {/* Kamer indicator — linksboven */}
        <div style={S.topLeft}>
          <span onClick={() => setShowRoomSelect(true)} style={{ cursor: 'pointer' }}>
            {room}
          </span>
        </div>

        {/* Status indicator — rechtsboven */}
        <div style={S.topRight}>
          <span style={{
            width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
            background: state === 'idle' ? '#34d399' : state === 'error' ? '#f87171' : '#fbbf24',
            marginRight: 6,
          }} />
          <span>{stateLabels[state]}</span>
          {micActive && <span style={{ color: '#f87171', marginLeft: 6 }}>●</span>}
        </div>

        {/* EDDY Face — gecentreerd */}
        <div
          style={{
            ...S.faceContainer,
            // Startup: slide in animatie
            transform: introPhase === 'hidden' ? 'scale(0.3) translateY(60px)' :
                       introPhase === 'sliding' ? 'scale(1.05)' : 'scale(1)',
            opacity: introPhase === 'hidden' ? 0 : 1,
            transition: 'transform 1.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.8s ease',
          }}
          onClick={handleTap}
          onMouseDown={handleTouchStart}
          onMouseUp={handleTouchEnd}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <EddyFace
            state={state}
            mouthAmp={mouthAmp}
            introComplete={introPhase === 'complete'}
          />
        </div>

        {/* Transcriptie preview */}
        {transcription && state === 'thinking' && (
          <div style={S.transcriptionBox}>"{transcription}"</div>
        )}

        {/* Response text */}
        {showResponse && (
          <div style={S.responseBox}>{response}</div>
        )}

        {/* Text input overlay */}
        {showInput && (
          <div style={S.inputOverlay}>
            <div style={S.inputRow}>
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="Vraag EDDY iets..."
                autoFocus
                style={S.textInput}
              />
              <button onClick={handleSend} style={S.sendBtn}>Stuur</button>
              <button onClick={() => setShowInput(false)} style={S.cancelBtn}>✕</button>
            </div>
          </div>
        )}

        {/* Bottom hint */}
        {state === 'idle' && !showInput && !showResponse && introPhase === 'complete' && (
          <div style={S.bottomHint}>
            Tik om te praten · Lang indrukken voor tekst
          </div>
        )}

        {/* Portaal button — linkonder */}
        <div style={S.bottomLeft}>
          <button onClick={handlePortalAccess} style={S.portalBtn}>
            Portaal
          </button>
        </div>
      </div>

      {/* PIN overlay */}
      {showPin && (
        <PinScreen
          correctPin={PIN_CODE}
          onSuccess={handlePinSuccess}
          onCancel={() => setShowPin(false)}
        />
      )}
    </>
  );
}

const S: Record<string, React.CSSProperties> = {
  fullscreen: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    background: '#050508',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    userSelect: 'none',
  },
  introFlash: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    background: 'radial-gradient(circle at center, rgba(74,108,247,0.08) 0%, transparent 70%)',
    transition: 'opacity 1.5s ease',
    pointerEvents: 'none',
  },
  introLogo: {
    fontSize: 32,
    fontWeight: 700,
    color: 'var(--accent)',
    letterSpacing: 4,
    marginBottom: 8,
  },
  topLeft: {
    position: 'absolute',
    top: 20, left: 24,
    fontSize: 13,
    color: 'var(--text-muted)',
    textTransform: 'capitalize',
    letterSpacing: 1,
  },
  topRight: {
    position: 'absolute',
    top: 20, right: 24,
    fontSize: 11,
    color: 'var(--text-muted)',
    display: 'flex',
    alignItems: 'center',
  },
  faceContainer: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 420,
    cursor: 'pointer',
  },
  transcriptionBox: {
    position: 'absolute',
    bottom: 130, left: 30, right: 30,
    padding: '10px 16px',
    background: 'rgba(20, 20, 30, 0.85)',
    border: '1px solid rgba(74,108,247,0.2)',
    borderRadius: 8,
    color: 'var(--text-muted)',
    fontSize: 13,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  responseBox: {
    position: 'absolute',
    bottom: 80, left: 24, right: 24,
    padding: '18px 22px',
    background: 'rgba(20, 20, 35, 0.95)',
    border: '1px solid rgba(74,108,247,0.15)',
    borderRadius: 12,
    color: 'var(--text-primary)',
    fontSize: 15,
    lineHeight: 1.7,
    maxHeight: '30vh',
    overflowY: 'auto',
    textAlign: 'center',
    backdropFilter: 'blur(8px)',
  },
  inputOverlay: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    padding: '16px 20px',
    background: 'rgba(8, 8, 12, 0.97)',
    borderTop: '1px solid var(--border)',
  },
  inputRow: {
    display: 'flex',
    gap: 8,
    maxWidth: 560,
    margin: '0 auto',
  },
  textInput: {
    flex: 1,
    padding: '14px 18px',
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text-primary)',
    fontSize: 16,
    outline: 'none',
  },
  sendBtn: {
    padding: '14px 24px',
    background: 'var(--accent)',
    border: 'none',
    borderRadius: 10,
    color: '#fff',
    fontSize: 14,
    fontWeight: 600,
  },
  cancelBtn: {
    padding: '14px 18px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text-muted)',
    fontSize: 14,
  },
  bottomHint: {
    position: 'absolute',
    bottom: 36,
    fontSize: 12,
    color: 'var(--text-muted)',
    opacity: 0.4,
    letterSpacing: 0.5,
  },
  bottomLeft: {
    position: 'absolute',
    bottom: 20, left: 24,
  },
  portalBtn: {
    padding: '6px 14px',
    background: 'transparent',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 6,
    color: 'var(--text-muted)',
    fontSize: 11,
    cursor: 'pointer',
    letterSpacing: 0.5,
  },
  roomSelectContainer: {
    textAlign: 'center',
    padding: 40,
  },
  roomButtons: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    alignItems: 'center',
  },
  roomButton: {
    padding: '14px 40px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text-primary)',
    fontSize: 16,
    fontWeight: 500,
    textTransform: 'capitalize' as const,
    minWidth: 200,
    cursor: 'pointer',
  },
};
