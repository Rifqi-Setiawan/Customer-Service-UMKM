import type { ReactNode } from 'react';

/**
 * Ilustrasi kue sederhana per produk (SVG inline, tanpa file gambar).
 * Produk baru tanpa ilustrasi khusus memakai gambar kue umum.
 */
const ART: Record<string, ReactNode> = {
  'brownies-panggang': (
    <>
      <ellipse cx="60" cy="92" rx="44" ry="8" fill="#000" opacity=".12" />
      <path d="M18 52 60 34l42 18v26L60 96 18 78z" fill="#4a2a1a" />
      <path d="M18 52 60 34l42 18-42 18z" fill="#6b3d24" />
      <path d="M60 70v26L18 78V52z" fill="#3a2014" />
      {[
        [40, 50],
        [56, 44],
        [72, 50],
        [58, 58],
        [76, 58],
        [44, 58],
      ].map(([x, y]) => (
        <ellipse
          key={`${String(x)}-${String(y)}`}
          cx={x}
          cy={y}
          rx="5"
          ry="2.6"
          fill="#e7c08a"
          transform={`rotate(-20 ${String(x)} ${String(y)})`}
        />
      ))}
    </>
  ),
  'bolu-pandan': (
    <>
      <ellipse cx="60" cy="94" rx="44" ry="8" fill="#000" opacity=".12" />
      <path
        d="M16 56c0-14 20-24 44-24s44 10 44 24v22c0 10-20 16-44 16S16 88 16 78z"
        fill="#7fb069"
      />
      <ellipse cx="60" cy="56" rx="44" ry="20" fill="#9cc97f" />
      <ellipse cx="60" cy="56" rx="12" ry="5" fill="#f6efe6" />
      <path d="M22 66c10 8 66 8 76 0" stroke="#6a9a56" strokeWidth="3" fill="none" />
    </>
  ),
  'lapis-legit': (
    <>
      <ellipse cx="60" cy="94" rx="46" ry="8" fill="#000" opacity=".12" />
      <path d="M14 48 60 30l46 18v32L60 98 14 80z" fill="#c98a3c" />
      <path d="M14 48 60 30l46 18-46 18z" fill="#e2a95a" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path
          key={i}
          d={`M14 ${String(52 + i * 5)}l46 18`}
          stroke={i % 2 ? '#7a4a1c' : '#f0c27a'}
          strokeWidth="2.4"
        />
      ))}
      <path d="M60 66v32l46-18V48z" fill="#b97a30" />
    </>
  ),
  nastar: (
    <>
      <ellipse cx="60" cy="96" rx="44" ry="7" fill="#000" opacity=".12" />
      {[
        [38, 72],
        [64, 78],
        [86, 66],
        [50, 52],
        [76, 46],
      ].map(([x, y]) => (
        <g key={`${String(x)}-${String(y)}`}>
          <circle cx={x} cy={y} r="14" fill="#e0a54e" />
          <circle cx={x} cy={y} r="14" fill="url(#glaze)" />
          <circle cx={x} cy={(y ?? 0) - 3} r="4" fill="#c9561e" />
          <path
            d={`M${String((x ?? 0) - 2)} ${String((y ?? 0) - 9)}l4 -4`}
            stroke="#5b3a1a"
            strokeWidth="2"
          />
        </g>
      ))}
      <defs>
        <radialGradient id="glaze" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
    </>
  ),
  kastengel: (
    <>
      <ellipse cx="60" cy="96" rx="44" ry="7" fill="#000" opacity=".12" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`rotate(${String(-24 + i * 6)} 60 70) translate(0 ${String(i * 2)})`}>
          <rect x="22" y={String(46 + i * 9)} width="76" height="11" rx="4" fill="#e9b949" />
          {[30, 44, 58, 72, 86].map((x) => (
            <circle key={x} cx={x} cy={51 + i * 9} r="1.6" fill="#b8832a" />
          ))}
        </g>
      ))}
    </>
  ),
  'putri-salju': (
    <>
      <ellipse cx="60" cy="96" rx="44" ry="7" fill="#000" opacity=".12" />
      {[
        [40, 70, -20],
        [74, 74, 15],
        [56, 50, 5],
        [84, 50, -10],
      ].map(([x, y, r]) => (
        <path
          key={`${String(x)}-${String(y)}`}
          d={`M${String((x ?? 0) - 16)} ${String(y)}a16 16 0 0 0 32 0a16 5 0 0 1 -32 0z`}
          fill="#f7efe2"
          stroke="#c9b08c"
          strokeWidth="2"
          transform={`rotate(${String(r)} ${String(x)} ${String(y)})`}
        />
      ))}
      {[30, 52, 66, 90, 46, 80].map((x, i) => (
        <circle key={x} cx={x} cy={40 + (i % 3) * 22} r="1.4" fill="#fff" />
      ))}
    </>
  ),
};

const FALLBACK = (
  <>
    <ellipse cx="60" cy="96" rx="40" ry="7" fill="#000" opacity=".12" />
    <path d="M34 62h52l-6 32H40z" fill="#c98a3c" />
    <path d="M40 62v32M50 62v32M60 62v32M70 62v32M80 62v32" stroke="#a8702c" strokeWidth="2" />
    <path d="M30 62c0-16 14-26 30-26s30 10 30 26z" fill="#6b3d24" />
    <circle cx="60" cy="32" r="6" fill="#c9561e" />
  </>
);

export function CakeArt({ id, className }: { id: string; className?: string }) {
  return (
    <svg viewBox="0 0 120 110" className={className ?? 'cake-art'} aria-hidden="true">
      {ART[id] ?? FALLBACK}
    </svg>
  );
}
