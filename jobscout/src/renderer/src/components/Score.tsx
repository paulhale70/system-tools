/** The number carries the meaning; the shading only helps the eye find strong matches. */
export function Score({ value }: { value: number | null }) {
  if (value === null)
    return (
      <span className="score none" title="Add a resume to see scores">
        <span aria-hidden="true">–</span>
        <span className="sr">No score</span>
      </span>
    );
  const level = value >= 70 ? 'high' : value >= 45 ? 'mid' : 'low';
  return (
    <span className={`score ${level}`}>
      <span className="sr">Score </span>
      {value}
    </span>
  );
}
