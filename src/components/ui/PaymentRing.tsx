import React from 'react';

interface PaymentRingProps {
  percent: number;
  gatePercent: number;
  size?: number;
  strokeWidth?: number;
  hasOverride?: boolean;
}

export const PaymentRing: React.FC<PaymentRingProps> = ({
  percent,
  gatePercent,
  size = 112,
  strokeWidth = 10,
  hasOverride = false,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;

  // Marker position for the gate (starts at -90deg top)
  const angleRad = ((gatePercent / 100) * 360 - 90) * (Math.PI / 180);
  const innerR = r - strokeWidth * 0.75;
  const outerR = r + strokeWidth * 0.75;
  const x1 = cx + innerR * Math.cos(angleRad);
  const y1 = cy + innerR * Math.sin(angleRad);
  const x2 = cx + outerR * Math.cos(angleRad);
  const y2 = cy + outerR * Math.sin(angleRad);

  const met = percent >= gatePercent || hasOverride;
  const ringColor = percent >= gatePercent ? '#16a34a' : hasOverride ? '#d97706' : '#dc2626';

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`Payment received ${percent.toFixed(1)} percent, gate at ${gatePercent} percent`}>
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${cx} ${cy})`}
          className="transition-all duration-300"
        />
        {/* Gate marker tick */}
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="var(--text-primary)"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono-num text-lg font-bold leading-none text-[var(--text-primary)]">
          {percent.toFixed(0)}%
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">
          {met ? (hasOverride && percent < gatePercent ? 'Overridden' : 'Gate met') : `Gate ${gatePercent}%`}
        </span>
      </div>
    </div>
  );
};
