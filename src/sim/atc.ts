/**
 * Lightweight ATC / pilot radio. Lines are always shown as captions; they are
 * spoken with the browser's built-in speech synthesis only when sound is on.
 */
export interface RadioLine {
  from: 'ATC' | 'PILOT';
  text: string;
}

let lastSpoken = 0;

export function speak(line: RadioLine, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const now = performance.now();
  if (now - lastSpoken < 1200) window.speechSynthesis.cancel();
  lastSpoken = now;
  const u = new SpeechSynthesisUtterance(line.text);
  u.rate = line.from === 'ATC' ? 1.08 : 1.0;
  u.pitch = line.from === 'ATC' ? 0.85 : 1.05;
  u.volume = 0.7;
  window.speechSynthesis.speak(u);
}

export function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}
