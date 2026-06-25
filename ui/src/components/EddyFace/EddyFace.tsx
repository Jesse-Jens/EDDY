import React, { useState, useEffect, useRef, useMemo } from 'react';

export type EddyState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

interface EddyFaceProps {
  state: EddyState;
  onClick?: () => void;
  mouthAmp?: number;
  introComplete?: boolean;
}

export default function EddyFace({ state, onClick, mouthAmp = 0, introComplete = true }: EddyFaceProps) {
  const [blinkPhase, setBlinkPhase] = useState(false);
  const [thinkOffset, setThinkOffset] = useState(0);
  const [errorFlash, setErrorFlash] = useState(0);
  const thinkRef = useRef<number>(0);
  const errorRef = useRef<number>(0);

  // Idle: langzaam knipperen elke 3-5 seconden
  useEffect(() => {
    if (state !== 'idle') return;
    const blink = () => {
      setBlinkPhase(true);
      setTimeout(() => setBlinkPhase(false), 180);
    };
    const interval = setInterval(blink, 3000 + Math.random() * 2000);
    return () => clearInterval(interval);
  }, [state]);

  // Thinking: ogen bewegen zijwaarts
  useEffect(() => {
    if (state !== 'thinking') {
      setThinkOffset(0);
      return;
    }
    let frame: number;
    const start = performance.now();
    const animate = (now: number) => {
      const t = (now - start) / 1000;
      setThinkOffset(Math.sin(t * 2.5) * 18);
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [state]);

  // Error: snelle flits animatie
  useEffect(() => {
    if (state !== 'error') {
      setErrorFlash(0);
      return;
    }
    let count = 0;
    const interval = setInterval(() => {
      count++;
      setErrorFlash(count % 2);
      if (count >= 6) {
        clearInterval(interval);
        setErrorFlash(1);
      }
    }, 120);
    return () => clearInterval(interval);
  }, [state]);

  // Eye berekeningen
  const eyeRy = useMemo(() => {
    if (state === 'error') return 0;
    if (blinkPhase) return 0.1;
    if (state === 'speaking') return 0.6 + mouthAmp * 0.4;
    if (state === 'thinking') return 0.65;
    if (state === 'listening') return 1;
    return 0.85; // idle
  }, [state, blinkPhase, mouthAmp]);

  const eyeColor = STATE_COLORS[state].eye;
  const bodyColor = STATE_COLORS[state].body;
  const glowColor = STATE_COLORS[state].glow;
  const dimmed = state === 'idle' ? 0.7 : 1.0;

  // Mouth berekeningen
  const mouthH = state === 'speaking' ? 4 + mouthAmp * 34 : 4;
  const mouthW = state === 'speaking' ? 60 + mouthAmp * 50 : 60;
  const mouthOp = state === 'speaking' ? 0.5 + mouthAmp * 0.5 : 0.3;

  // Intro slide offsets
  const introStyle = introComplete ? {} : { opacity: 0 };

  return (
    <div onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', ...introStyle }}>
      <svg
        viewBox="0 0 400 520"
        xmlns="http://www.w3.org/2000/svg"
        style={{ width: '100%', maxWidth: 340, height: 'auto' }}
      >
        <defs>
          <filter id="eyeGlow">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="bodyGlow">
            <feGaussianBlur stdDeviation="10" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="outerGlow">
            <feGaussianBlur stdDeviation="18" result="b" />
            <feComposite in="b" operator="over" />
          </filter>

          {/* Scanline overlay */}
          <pattern id="scanlines" patternUnits="userSpaceOnUse" width="4" height="4">
            <line x1="0" y1="0" x2="4" y2="0" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
          </pattern>
        </defs>

        {/* Outer glow — per state kleur */}
        {state === 'listening' && (
          <ellipse cx="200" cy="260" rx="170" ry="220"
            fill="none" stroke={glowColor} strokeWidth="3"
            opacity="0.15" filter="url(#outerGlow)"
          >
            <animate attributeName="rx" values="165;175;165" dur="2s" repeatCount="indefinite" />
            <animate attributeName="ry" values="215;225;215" dur="2s" repeatCount="indefinite" />
          </ellipse>
        )}

        {/* === BODY: E-shape === */}
        <g filter="url(#bodyGlow)" opacity={dimmed}
          style={{ transition: 'opacity 0.5s ease' }}>

          {/* Breathing animatie bij idle */}
          {state === 'idle' ? (
            <g>
              <animateTransform
                attributeName="transform" type="scale"
                values="1,1;1.012,1.012;1,1" dur="4s"
                repeatCount="indefinite" additive="sum"
              />
              <animateTransform
                attributeName="transform" type="translate"
                values="0,0;-2.4,-2.6;0,0" dur="4s"
                repeatCount="indefinite" additive="sum"
              />
              <EBody color={bodyColor} />
            </g>
          ) : state === 'thinking' ? (
            <g opacity="1">
              <animate attributeName="opacity" values="0.6;1;0.6" dur="1.8s" repeatCount="indefinite" />
              <EBody color={bodyColor} />
            </g>
          ) : (
            <EBody color={bodyColor} />
          )}
        </g>

        {/* === EYES: twee D-vormen === */}
        <g filter="url(#eyeGlow)">
          {state === 'error' && errorFlash ? (
            /* Error X eyes */
            <g stroke={eyeColor} strokeWidth="7" strokeLinecap="round" opacity="0.95">
              <line x1="140" y1="120" x2="185" y2="170" />
              <line x1="185" y1="120" x2="140" y2="170" />
              <line x1="215" y1="120" x2="260" y2="170" />
              <line x1="260" y1="120" x2="215" y2="170" />
            </g>
          ) : (
            <>
              {/* Left eye D */}
              <DEye cx={162 + thinkOffset} cy={148} rx={42} ry={42 * eyeRy}
                color={eyeColor} pupilSize={14} />
              {/* Right eye D */}
              <DEye cx={238 + thinkOffset} cy={148} rx={42} ry={42 * eyeRy}
                color={eyeColor} pupilSize={14} />
            </>
          )}
        </g>

        {/* === MOUTH === */}
        <rect
          x={200 - mouthW / 2} y={320}
          width={mouthW} height={mouthH}
          rx={mouthH / 2}
          fill={eyeColor}
          opacity={mouthOp}
          style={{ transition: 'all 0.04s linear' }}
        />

        {/* Listening: pulserende ring */}
        {state === 'listening' && (
          <g>
            <circle cx="200" cy="260" r="175" fill="none"
              stroke={eyeColor} strokeWidth="1.5" opacity="0.25"
              strokeDasharray="6 8">
              <animateTransform attributeName="transform" type="rotate"
                from="0 200 260" to="360 200 260" dur="6s" repeatCount="indefinite" />
            </circle>
            <circle cx="200" cy="260" r="185" fill="none"
              stroke={eyeColor} strokeWidth="1" opacity="0.12"
              strokeDasharray="4 10">
              <animateTransform attributeName="transform" type="rotate"
                from="360 200 260" to="0 200 260" dur="8s" repeatCount="indefinite" />
            </circle>
          </g>
        )}

        {/* Scanline overlay voor hologram effect */}
        <rect x="60" y="40" width="280" height="440" rx="12"
          fill="url(#scanlines)" opacity="0.5" />
      </svg>
    </div>
  );
}

/* Sub-components */

function EBody({ color }: { color: string }) {
  return (
    <g>
      {/* E vertical spine */}
      <rect x="75" y="55" width="48" height="405" rx="10" fill={color} />
      {/* E top bar */}
      <rect x="75" y="55" width="250" height="42" rx="10" fill={color} />
      {/* E middle bar (shorter) */}
      <rect x="75" y="238" width="210" height="38" rx="10" fill={color} opacity="0.88" />
      {/* E bottom bar */}
      <rect x="75" y="418" width="250" height="42" rx="10" fill={color} />

      {/* Y shape — pak/onderkant below E */}
      {/* Left diagonal */}
      <polygon points="115,460 145,460 200,495 200,510 170,510"
        fill={color} opacity="0.6" />
      {/* Right diagonal */}
      <polygon points="285,460 255,460 200,495 200,510 230,510"
        fill={color} opacity="0.6" />
      {/* Center stem */}
      <rect x="190" y="495" width="20" height="20" rx="4"
        fill={color} opacity="0.5" />
    </g>
  );
}

function DEye({ cx, cy, rx, ry, color, pupilSize }: {
  cx: number; cy: number; rx: number; ry: number;
  color: string; pupilSize: number;
}) {
  const pRy = pupilSize * (ry / (rx || 1));
  return (
    <g>
      {/* D outer — flat left side, rounded right = D shape */}
      <path
        d={`M ${cx - rx * 0.3} ${cy - ry}
            L ${cx + rx * 0.1} ${cy - ry}
            A ${rx * 0.9} ${ry} 0 0 1 ${cx + rx * 0.1} ${cy + ry}
            L ${cx - rx * 0.3} ${cy + ry}
            Z`}
        fill={color}
        style={{ transition: 'all 0.12s ease-out' }}
      />
      {/* Pupil */}
      <ellipse cx={cx + rx * 0.05} cy={cy} rx={pupilSize * 0.7} ry={Math.max(pRy * 0.7, 0.5)}
        fill="#050508"
        style={{ transition: 'all 0.12s ease-out' }}
      />
      {/* Highlight dot */}
      <ellipse cx={cx + rx * 0.2} cy={cy - ry * 0.35}
        rx={4} ry={Math.max(3 * (ry / rx), 0.3)}
        fill="rgba(255,255,255,0.4)"
        style={{ transition: 'all 0.12s ease-out' }}
      />
    </g>
  );
}

const STATE_COLORS: Record<EddyState, { eye: string; body: string; glow: string }> = {
  idle:      { eye: '#5a7fff', body: '#141e3e', glow: '#2a3a7a' },
  listening: { eye: '#34d399', body: '#0d2820', glow: '#1a5040' },
  thinking:  { eye: '#fbbf24', body: '#2d2510', glow: '#5a4a20' },
  speaking:  { eye: '#6a8fff', body: '#1a2a55', glow: '#3050a0' },
  error:     { eye: '#f87171', body: '#2d1015', glow: '#5a2020' },
};
