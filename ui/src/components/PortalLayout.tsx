import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';

const NAV_ITEMS = [
  { href: '/portal/entities', label: 'Entities' },
  { href: '/portal/rooms', label: 'Kamers' },
  { href: '/portal/config', label: 'Instellingen' },
];

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <nav style={{
        width: 220,
        background: 'var(--bg-secondary)',
        borderRight: '1px solid var(--border)',
        padding: '20px 0',
        flexShrink: 0,
      }}>
        <div style={{
          padding: '0 20px 24px',
          borderBottom: '1px solid var(--border)',
          marginBottom: 16,
        }}>
          <Link href="/face" style={{
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--accent)',
            letterSpacing: 2,
          }}>
            EDDY
          </Link>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            Beheerportaal
          </div>
        </div>

        {NAV_ITEMS.map((item) => {
          const active = router.pathname.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} style={{
              display: 'block',
              padding: '10px 20px',
              color: active ? 'var(--accent)' : 'var(--text-secondary)',
              background: active ? 'var(--bg-hover)' : 'transparent',
              borderLeft: active ? '3px solid var(--accent)' : '3px solid transparent',
              fontSize: 13,
              fontWeight: active ? 600 : 400,
            }}>
              {item.label}
            </Link>
          );
        })}

        <div style={{
          position: 'absolute',
          bottom: 20,
          left: 0,
          width: 220,
          padding: '0 20px',
        }}>
          <Link href="/face" style={{
            display: 'block',
            padding: '8px 12px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)',
            color: 'var(--text-secondary)',
            fontSize: 12,
            textAlign: 'center',
          }}>
            ← Terug naar EDDY
          </Link>
        </div>
      </nav>

      <main style={{ flex: 1, padding: 32, overflowY: 'auto' }}>
        {children}
      </main>
    </div>
  );
}
