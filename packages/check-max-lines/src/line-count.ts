export function getLineCount(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  let count = 0;
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] === 0x0a) count += 1;
  }
  if (bytes[bytes.length - 1] !== 0x0a) count += 1;
  return count;
}
