export function vibrate() {
  try {
    if (navigator.vibrate) {
      navigator.vibrate([200, 100, 200]);
    }
  } catch (error) {
    // Vibración no disponible en este navegador.
  }
}
