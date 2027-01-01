import { useEffect, useState } from 'react';

export function CountdownTimer({ targetDate }: { targetDate: string }) {
  const [remaining, setRemaining] = useState(() => calcRemaining(targetDate));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemaining(calcRemaining(targetDate));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [targetDate]);

  if (!remaining) {
    return <span className="font-mono text-xs text-[#F5B82E] tabular-nums">Started</span>;
  }

  return (
    <span className="font-mono text-xs text-[#F5B82E] tabular-nums">
      {remaining.days}d {String(remaining.hours).padStart(2, '0')}h {String(remaining.minutes).padStart(2, '0')}m{' '}
      {String(remaining.seconds).padStart(2, '0')}s
    </span>
  );
}

function calcRemaining(targetDate: string) {
  const target = new Date(targetDate).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - Date.now();
  if (diff <= 0) return null;
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff % 86_400_000) / 3_600_000),
    minutes: Math.floor((diff % 3_600_000) / 60_000),
    seconds: Math.floor((diff % 60_000) / 1000),
  };
}
