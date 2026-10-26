export function formatTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60));
  const seconds = String(totalSeconds % 60);
  return `${minutes.padStart(2, '0')}:${seconds.padStart(2, '0')}`;
}
