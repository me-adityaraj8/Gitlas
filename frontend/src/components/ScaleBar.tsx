/** A meter drawn like the scale bar of a printed chart: a ruled bar, filled from the left. */

// `used` ko `max` ke hisaab se bharta hai. Limit chhoti ho (5 wikis) toh har khaana ek cheez hai,
// badi ho toh das barabar hisse. Limit poori ho toh bar poora bhar jaata hai; asli number hamesha
// paas mein likha hota hai.
export function ScaleBar({ used, max, label }: { used: number; max: number; label: string }) {
  const parts = max <= 10 ? max : 10
  const share = Math.min(1, used / max)
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(used, max)}
      className="relative h-2.5 border border-frame bg-canvas"
    >
      <div
        className="h-full bg-ink transition-[width] duration-300"
        style={{ width: `${share * 100}%` }}
      />
      {Array.from({ length: parts - 1 }, (_, index) => (
        <span
          key={index}
          className="absolute inset-y-0 w-px bg-line-strong"
          style={{ left: `${((index + 1) / parts) * 100}%` }}
        />
      ))}
    </div>
  )
}
