const DURATION_S = 0.2
const FREQUENCY_HZ = 880
const PEAK = 0.15
const SILENT = 0.0001

let context: AudioContext | null = null

/**
 * ACC-05, ADR 0056 : « Son », un bref signal Web Audio (880 Hz, 200 ms), sans fichier ni ressource tierce. Un
 * navigateur sans Web Audio, ou qui le refuse, ne joue rien.
 */
export function playChime(): void {
  try {
    context ??= new AudioContext()
    // Autoplay : un contexte créé hors d'un geste naît suspendu ; la page a déjà servi, il peut reprendre.
    context.resume().catch(() => undefined)
    const at = context.currentTime
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = FREQUENCY_HZ
    gain.gain.setValueAtTime(SILENT, at)
    gain.gain.exponentialRampToValueAtTime(PEAK, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(SILENT, at + DURATION_S)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(at)
    oscillator.stop(at + DURATION_S)
  } catch {
    // A10 : le son est un confort ; son absence ne bloque rien.
  }
}
