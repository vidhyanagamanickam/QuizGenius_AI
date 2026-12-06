import { useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';

interface ChocolateShowerProps {
  tier: 'chocolate' | 'stars' | 'encourage';
  grade: string;
  active: boolean;
}

interface FallingPiece {
  id: number;
  leftPct: number;
  delaySec: number;
  durationSec: number;
  sizePx: number;
  kind: 'bar' | 'candy' | 'star' | 'heart';
}

export function ChocolateShower({ tier, grade, active }: ChocolateShowerProps) {
  const pieces = useMemo<FallingPiece[]>(() => {
    const count = tier === 'chocolate' ? 38 : tier === 'stars' ? 22 : 14;
    const kinds: FallingPiece['kind'][] =
      tier === 'chocolate'
        ? ['bar', 'candy', 'star', 'bar', 'heart']
        : tier === 'stars'
        ? ['star', 'heart', 'star']
        : ['star', 'heart'];

    return Array.from({ length: count }, (_, i) => ({
      id: i,
      leftPct: (i * 2.7 + ((i * 17) % 13)) % 96,
      delaySec: (i % 9) * 0.25,
      durationSec: 3.1 + (i % 5) * 0.55,
      sizePx: 22 + (i % 4) * 6,
      kind: kinds[i % kinds.length],
    }));
  }, [tier]);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    if (tier === 'chocolate') {
      confetti({
        particleCount: 95,
        spread: 80,
        origin: { y: 0.55 },
        colors: ['#6B3E26', '#E9DDFB', '#FFDDE8', '#DDF5E5', '#F59E0B', '#39334D'],
      });
      const timer = setTimeout(() => {
        confetti({
          particleCount: 55,
          angle: 60,
          spread: 60,
          origin: { x: 0.1, y: 0.6 },
          colors: ['#6B3E26', '#FBBF24', '#FFDDE8', '#DDEEFF'],
        });
        confetti({
          particleCount: 55,
          angle: 120,
          spread: 60,
          origin: { x: 0.9, y: 0.6 },
          colors: ['#6B3E26', '#FBBF24', '#DDF5E5', '#E9DDFB'],
        });
      }, 450);
      return () => clearTimeout(timer);
    }

    if (tier === 'stars') {
      confetti({
        particleCount: 45,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#F59E0B', '#DDEEFF', '#DDF5E5', '#E9DDFB'],
      });
    }
  }, [active, tier, grade]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden select-none"
    >
      {pieces.map((p) => (
        <div
          key={p.id}
          className="animate-chocolate-fall absolute -top-12"
          style={{
            left: `${p.leftPct}%`,
            animationDelay: `${p.delaySec}s`,
            animationDuration: `${p.durationSec}s`,
            width: p.sizePx,
            height: p.sizePx,
          }}
        >
          {p.kind === 'bar' && (
            <svg viewBox="0 0 36 36" className="h-full w-full drop-shadow-sm">
              <rect x="4" y="6" width="28" height="24" rx="4" fill="#5B331F" stroke="#3B1E10" strokeWidth="1.5" />
              <rect x="7" y="9" width="10" height="8" rx="1.5" fill="#7A462C" />
              <rect x="19" y="9" width="10" height="8" rx="1.5" fill="#7A462C" />
              <rect x="7" y="19" width="10" height="8" rx="1.5" fill="#7A462C" />
              <rect x="19" y="19" width="10" height="8" rx="1.5" fill="#7A462C" />
            </svg>
          )}
          {p.kind === 'candy' && (
            <svg viewBox="0 0 36 36" className="h-full w-full drop-shadow-sm">
              <polygon points="3,18 9,12 9,24" fill="#F4A7C1" />
              <polygon points="33,18 27,12 27,24" fill="#F4A7C1" />
              <circle cx="18" cy="18" r="9" fill="#6F3D25" stroke="#452212" strokeWidth="1.5" />
              <path d="M14 14 Q18 11 22 14" stroke="#E9DDFB" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
          )}
          {p.kind === 'star' && (
            <svg viewBox="0 0 36 36" className="h-full w-full drop-shadow-sm">
              <polygon
                points="18,3 22.4,12.2 32.5,13.6 25.1,20.7 26.9,30.8 18,26 9.1,30.8 10.9,20.7 3.5,13.6 13.6,12.2"
                fill="#FBBF24"
                stroke="#D97706"
                strokeWidth="1.2"
              />
            </svg>
          )}
          {p.kind === 'heart' && (
            <svg viewBox="0 0 36 36" className="h-full w-full drop-shadow-sm">
              <path
                d="M18 31 C18 31 5 22.5 5 13.5 C5 9.4 8.2 6.5 12 6.5 C14.6 6.5 16.9 7.9 18 10 C19.1 7.9 21.4 6.5 24 6.5 C27.8 6.5 31 9.4 31 13.5 C31 22.5 18 31 18 31 Z"
                fill={tier === 'encourage' ? '#B9D9FF' : '#F48FB1'}
              />
            </svg>
          )}
        </div>
      ))}
    </div>
  );
}
