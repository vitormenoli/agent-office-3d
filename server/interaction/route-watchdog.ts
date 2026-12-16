/** Recovers a missing Live function call. Never executes or retries a native task. */
export class NativeRouteWatchdog {
  private text = '';
  private handled = false;
  private reminded = false;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(private reminder: (text: string) => void, private canRemind: () => boolean) {}
  onset() {
    // Pauses inside a request must not erase the transcript. Only a subsequent
    // mic activity after dispatch begins a new logical request.
    if (this.handled) { this.clear(); this.handled = false; return true; }
    return false;
  }
  input(text: string) {
    if (this.handled) return;
    this.text = (this.text + ' ' + text).trim().slice(-4000);
    this.arm(8000);
  }
  outputEnd() { this.arm(600); }
  dispatched() {
    if (this.handled) return false;
    this.handled = true; this.text = ''; clearTimeout(this.timer); return true;
  }
  close() { this.clear(); this.handled = true; }
  private clear() { clearTimeout(this.timer); this.text = ''; this.reminded = false; }
  private arm(delay: number) {
    clearTimeout(this.timer);
    if (this.handled || this.reminded || !this.text) return;
    this.timer = setTimeout(() => {
      if (this.handled || this.reminded || !this.text) return;
      if (!this.canRemind()) { this.arm(600); return; }
      // A standalone stop request has no new question to dispatch.
      const plain = this.text.replace(/[.!?,]/g, '').replace(/\s+/g, ' ').trim();
      if (/^(?:(?:por favor|please) )?(?:pare(?: de falar)?|stop(?: speaking)?|silêncio|silence|(?:interrupt|cancel) (?:the )?previous answer|(?:interrompa|cancele) (?:a )?resposta anterior)$/i.test(plain)) return;
      this.reminded = true;
      this.reminder(this.text);
    }, delay);
  }
}
