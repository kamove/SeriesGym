const CHIMES = {
  set: [
    { frequency: 880, at: 0, duration: 0.18 },
    { frequency: 1174.66, at: 0.2, duration: 0.35 },
  ],
  rest: [
    { frequency: 659.25, at: 0, duration: 0.18 },
    { frequency: 523.25, at: 0.2, duration: 0.4 },
  ],
  complete: [
    { frequency: 523.25, at: 0, duration: 0.2 },
    { frequency: 659.25, at: 0.2, duration: 0.2 },
    { frequency: 783.99, at: 0.4, duration: 0.5 },
  ],
  countdown: [{ frequency: 660, at: 0, duration: 0.09 }],
};

let audioContext = null;

function ensureContext() {
  if (!audioContext) {
    try {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch (error) {
      return null;
    }
  }
  if (audioContext.state === 'suspended') {
    audioContext.resume().catch(() => {});
  }
  return audioContext;
}

/**
 * Debe llamarse dentro de un gesto del usuario para desbloquear el audio en
 * iOS y en navegadores con políticas de autoplay.
 */
export function initAudio() {
  ensureContext();
}

export function playChime(type = 'set', volume = 0.7) {
  const level = Math.min(1, Math.max(0, volume));
  if (level === 0) return;

  const context = ensureContext();
  if (!context) return;

  const notes = CHIMES[type] ?? CHIMES.set;
  const base = context.currentTime;

  for (const note of notes) {
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.connect(gain);
      gain.connect(context.destination);

      const start = base + note.at;
      const end = start + note.duration;

      oscillator.type = 'sine';
      oscillator.frequency.value = note.frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.28 * level, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, end);

      oscillator.start(start);
      oscillator.stop(end + 0.02);
    } catch (error) {
      // Una nota fallida no debe romper el aviso.
    }
  }
}
