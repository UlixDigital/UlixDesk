/** A round axis maximum that splits into four whole-number steps. */
export function axisMax(value: number) {
  if (value <= 4) return 4;
  const step = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const unit = step / magnitude;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return Math.ceil(nice * magnitude) * 4;
}
