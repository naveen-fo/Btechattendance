import { getPercentageStatus } from '../../shared/attendanceMath.ts';

interface ProgressRingProps {
  percentage: number | null;
  size?: number;
  strokeWidth?: number;
  showLabel?: boolean;
}

export function ProgressRing({
  percentage,
  size = 112,
  strokeWidth = 9,
  showLabel = true,
}: ProgressRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = percentage === null ? 0 : Math.max(0, Math.min(100, percentage));
  const offset = circumference - (clamped / 100) * circumference;
  const status = getPercentageStatus(percentage);

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={status.strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
          {percentage === null ? '—' : `${percentage.toFixed(1)}%`}
        </span>
        {showLabel && (
          <span className={`mt-0.5 text-[11px] font-medium ${status.textClass}`}>
            {status.label}
          </span>
        )}
      </div>
    </div>
  );
}
