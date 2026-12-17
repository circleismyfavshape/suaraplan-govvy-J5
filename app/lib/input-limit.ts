// Match Python's len(str) in parse_messages and parse_feedback, including emoji.
export function exceedsInputLimit(value: string): boolean {
  if (value.length <= 4000) return false;
  let count = 0;
  for (const _char of value) {
    if (++count > 4000) return true;
  }
  return false;
}
