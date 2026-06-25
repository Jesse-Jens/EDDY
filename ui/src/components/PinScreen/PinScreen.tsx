import React, { useState, useCallback } from 'react';

interface PinScreenProps {
  correctPin: string;
  onSuccess: () => void;
  onCancel: () => void;
}

const ERROR_MESSAGES = [
  'Echt? Probeer het nog eens.',
  'Nee. Gewoon nee.',
  'Dat was het niet. Verrassing.',
  'Nog steeds fout. Blijf proberen, held.',
  'Je maakt het me wel makkelijk zo.',
];

export default function PinScreen({ correctPin, onSuccess, onCancel }: PinScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [attempts, setAttempts] = useState(0);

  const handleDigit = useCallback((digit: string) => {
    if (pin.length >= 6) return;

    const next = pin + digit;
    setPin(next);
    setError('');

    if (next.length === correctPin.length) {
      if (next === correctPin) {
        onSuccess();
      } else {
        setShake(true);
        setTimeout(() => {
          setShake(false);
          setPin('');
          const msg = ERROR_MESSAGES[attempts % ERROR_MESSAGES.length];
          setError(msg);
          setAttempts((a) => a + 1);
        }, 500);
      }
    }
  }, [pin, correctPin, onSuccess, attempts]);

  const handleBackspace = () => {
    setPin((p) => p.slice(0, -1));
    setError('');
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.container}>
        <button onClick={onCancel} style={styles.closeBtn}>✕</button>

        <div style={styles.header}>
          <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--accent)', letterSpacing: 2 }}>
            EDDY
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Voer PIN in voor toegang
          </div>
        </div>

        {/* PIN dots */}
        <div style={{
          ...styles.dotsRow,
          animation: shake ? 'pinShake 0.4s ease' : 'none',
        }}>
          {Array.from({ length: correctPin.length }).map((_, i) => (
            <div key={i} style={{
              ...styles.dot,
              background: i < pin.length ? 'var(--accent)' : 'var(--bg-hover)',
              boxShadow: i < pin.length ? '0 0 8px var(--accent)' : 'none',
            }} />
          ))}
        </div>

        {/* Error message */}
        <div style={{
          ...styles.errorText,
          opacity: error ? 1 : 0,
        }}>
          {error}
        </div>

        {/* Keypad */}
        <div style={styles.keypad}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((key) => {
            if (key === '') return <div key="empty" style={styles.keyEmpty} />;

            return (
              <button
                key={key}
                onClick={() => key === '⌫' ? handleBackspace() : handleDigit(key)}
                style={key === '⌫' ? styles.keySpecial : styles.key}
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>

      <style>{`
        @keyframes pinShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-12px); }
          40% { transform: translateX(10px); }
          60% { transform: translateX(-8px); }
          80% { transform: translateX(6px); }
        }
      `}</style>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(5, 5, 8, 0.97)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  container: {
    position: 'relative',
    width: 320,
    padding: '32px 24px',
    textAlign: 'center',
  },
  closeBtn: {
    position: 'absolute',
    top: 0, right: 0,
    background: 'transparent',
    border: 'none',
    color: 'var(--text-muted)',
    fontSize: 20,
    padding: 8,
    cursor: 'pointer',
  },
  header: {
    marginBottom: 32,
  },
  dotsRow: {
    display: 'flex',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 12,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: '50%',
    border: '2px solid var(--border)',
    transition: 'all 0.15s ease',
  },
  errorText: {
    fontSize: 13,
    color: 'var(--danger)',
    height: 28,
    lineHeight: '28px',
    transition: 'opacity 0.2s ease',
    marginBottom: 8,
  },
  keypad: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 10,
    maxWidth: 260,
    margin: '0 auto',
  },
  key: {
    padding: '16px 0',
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    color: 'var(--text-primary)',
    fontSize: 22,
    fontWeight: 500,
    cursor: 'pointer',
  },
  keySpecial: {
    padding: '16px 0',
    background: 'transparent',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    color: 'var(--text-muted)',
    fontSize: 18,
    cursor: 'pointer',
  },
  keyEmpty: {
    padding: '16px 0',
  },
};
