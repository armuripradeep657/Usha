import { useMemo } from 'react';
import { encodeCode128B } from '../utils/barcode';

interface BarcodeGraphicProps {
  value: string;
  height?: number;
  className?: string;
  label?: string;
  showValue?: boolean;
}

export function BarcodeGraphic({
  value,
  height = 46,
  className = '',
  label,
  showValue = true,
}: BarcodeGraphicProps) {
  const { bars, fullWidth, cleanValue } = useMemo(() => {
    const encoded = encodeCode128B(value);
    const quiet = 10;
    const rects: Array<{ x: number; w: number }> = [];
    let cursor = quiet;
    for (let i = 0; i < encoded.widths.length; i++) {
      const w = encoded.widths[i];
      if (i % 2 === 0) {
        rects.push({ x: cursor, w });
      }
      cursor += w;
    }
    return {
      bars: rects,
      fullWidth: encoded.totalModules + quiet * 2,
      cleanValue: encoded.value,
    };
  }, [value]);

  return (
    <div className={`inline-flex flex-col items-center bg-white rounded-lg px-2 py-1.5 ${className}`}>
      {label && (
        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
          {label}
        </span>
      )}
      <svg
        viewBox={`0 0 ${fullWidth} ${height}`}
        className="w-full max-w-[240px] h-auto"
        role="img"
        aria-label={`Barcode ${cleanValue}`}
        preserveAspectRatio="none"
      >
        <rect x={0} y={0} width={fullWidth} height={height} fill="#FFFFFF" />
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={0} width={b.w} height={height} fill="#000000" />
        ))}
      </svg>
      {showValue && (
        <span className="text-[10px] font-mono font-bold tracking-widest text-slate-900 mt-1">
          {cleanValue}
        </span>
      )}
    </div>
  );
}
