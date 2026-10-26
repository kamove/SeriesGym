let audioContext = null;
let audioInitialized = false;

export function initAudio() {
  if (audioInitialized) return;
  audioInitialized = true;
  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  } catch (error) {
    // Navegador sin WebAudio: el aviso será solo visual.
  }
}

export function playBeep() {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.frequency.value = 880;
    oscillator.type = 'sine';
    gain.gain.setValueAtTime(0.3, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.6);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.6);
  } catch (error) {
    // Silencio: nunca debe romper el flujo del temporizador.
  }
}
