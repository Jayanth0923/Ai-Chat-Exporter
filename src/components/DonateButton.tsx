import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import QRCode from 'qrcode';

const UPI_ID = (import.meta.env.VITE_DONATE_UPI_ID ?? '').trim();

/**
 * Checks whether module (row, col) belongs to one of the 3 QR finder pattern squares (7x7).
 */
function isFinderModule(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

/**
 * Checks whether module (row, col) lies inside the reserved center logo cutout.
 */
function isCenterLogoZone(row: number, col: number, size: number): boolean {
  const center = size / 2;
  const half = size * 0.14;
  return Math.abs(row + 0.5 - center) < half && Math.abs(col + 0.5 - center) < half;
}

function ModernUpiQr({ uri }: { uri: string }) {
  const matrix = useMemo(() => {
    const qr = QRCode.create(uri, { errorCorrectionLevel: 'H' });
    const size = qr.modules.size;
    const data = qr.modules.data;
    const dots: Array<{ r: number; c: number }> = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!data[r * size + c]) continue;
        if (isFinderModule(r, c, size)) continue;
        if (isCenterLogoZone(r, c, size)) continue;
        dots.push({ r, c });
      }
    }
    return { size, dots };
  }, [uri]);

  const { size, dots } = matrix;
  const pad = 2.5;
  const viewSize = size + pad * 2;
  const logoSize = size * 0.24;
  const logoPos = (viewSize - logoSize) / 2;

  const finders: Array<{ x: number; y: number }> = [
    { x: pad, y: pad },
    { x: pad + size - 7, y: pad },
    { x: pad, y: pad + size - 7 },
  ];

  return (
    <svg
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      width="176"
      height="176"
      role="img"
      aria-label="UPI donation QR code"
      className="block h-[176px] w-[176px]"
    >
      <rect width={viewSize} height={viewSize} rx="2" fill="#FFFFFF" />

      {/* Modern rounded data modules */}
      <g fill="#1E293B">
        {dots.map(({ r, c }) => (
          <circle key={`${r}-${c}`} cx={pad + c + 0.5} cy={pad + r + 0.5} r="0.41" />
        ))}
      </g>

      {/* Modern rounded finder eyes accented in #2563EB */}
      {finders.map(({ x, y }, idx) => (
        <g key={idx}>
          <rect
            x={x + 0.5}
            y={y + 0.5}
            width="6"
            height="6"
            rx="1.8"
            fill="none"
            stroke="#1E293B"
            strokeWidth="1"
          />
          <rect x={x + 2} y={y + 2} width="3" height="3" rx="1" fill="#2563EB" />
        </g>
      ))}

      {/* Clean center emblem protected by Level-H error correction */}
      <rect
        x={logoPos - 0.5}
        y={logoPos - 0.5}
        width={logoSize + 1}
        height={logoSize + 1}
        rx="2"
        fill="#FFFFFF"
      />
      <image
        href="/ferrypot-icon.png"
        x={logoPos}
        y={logoPos}
        width={logoSize}
        height={logoSize}
        preserveAspectRatio="xMidYMid slice"
      />
    </svg>
  );
}

export function DonateButton() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const upiUri = useMemo(() => {
    if (!UPI_ID) return '';
    return `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent('FerryPot Studio')}&cu=INR`;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  if (!upiUri) return null;

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Donate via UPI"
        title="Donate"
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#1E293B] shadow-2xs transition hover:border-[#1E293B] hover:bg-[#F7F8FA] sm:h-auto sm:w-auto sm:gap-2 sm:px-3.5 sm:py-2"
      >
        <Heart className="h-4 w-4 shrink-0 text-[#2563EB]" />
        <span className="hidden sm:inline">Donate</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="UPI donation QR code"
          className="cp-panel-enter absolute right-0 top-full z-40 pt-2"
        >
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-2.5 shadow-[0_20px_44px_-14px_rgba(30,41,59,0.24)]">
            <ModernUpiQr uri={upiUri} />
          </div>
        </div>
      )}
    </div>
  );
}
