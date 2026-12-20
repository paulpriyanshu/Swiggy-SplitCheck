// Small client for a local Ollama model. Calls run one at a time, since a laptop
// model gets slower, not faster, when several agents talk at once.
export class Ollama {
  constructor({ url = process.env.OLLAMA_URL || 'http://127.0.0.1:11434', model = process.env.OLLAMA_MODEL || 'gemma3:4b', fetchFn = fetch, timeout = 30000 } = {}) {
    Object.assign(this, { url: url.replace(/\/$/, ''), wanted: model, fetchFn, timeout });
    this.model = null; this.queue = []; this.busy = false;
  }
  get on() { return this.model !== null; }

  async check() {
    const was = this.model;
    try {
      const r = await this.fetchFn(`${this.url}/api/tags`, { signal: AbortSignal.timeout(3000) });
      const names = (await r.json()).models.map((m) => m.name);
      this.model = names.find((n) => n === this.wanted || n === `${this.wanted}:latest`) ?? null;
      this.problem = this.model ? null : `Ollama is running, but ${this.wanted} isn't installed. Run: ollama pull ${this.wanted}`;
    } catch { this.model = null; this.problem = 'Ollama is not running. Start the Ollama app, or run: ollama serve'; }
    if (this.model && !was) this.ask([{ role: 'user', content: 'hi' }], { max: 1 }).catch(() => {}); // load it before someone needs it
    return this.on;
  }

  /** Resolves to the reply text. With onText, also calls it with the text so far as words arrive.
   *  Rejects if the model is off, slow, or the line is too long. */
  ask(messages, { max = 60, format, stop, urgent = false, onText } = {}) {
    if (!this.on) return Promise.reject(new Error('model off'));
    if (this.queue.length >= 8) return Promise.reject(new Error('model busy'));
    return new Promise((resolve, reject) => {
      const job = { messages, max, format, stop, onText, resolve, reject };
      if (urgent) this.queue.unshift(job); else this.queue.push(job);
      this.next();
    });
  }
  async next() {
    if (this.busy) return;
    const job = this.queue.shift(); if (!job) return;
    this.busy = true;
    try { job.resolve(await this.call(job)); }
    catch (e) { this.failed(e); job.reject(e); }
    finally { this.busy = false; this.next(); }
  }
  failed(e) { if (e.name !== 'TimeoutError') this.model = null; } // check() brings it back
  async call(job) {
    const r = await this.fetchFn(`${this.url}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(this.timeout),
      body: JSON.stringify({ model: this.model, stream: !!job.onText, keep_alive: '30m', format: job.format, messages: job.messages,
        options: { temperature: job.format ? 0 : 0.2, num_ctx: 3072, num_predict: job.max, stop: job.stop } }) });
    if (!r.ok) throw new Error(`Ollama answered ${r.status}`);
    if (!job.onText) return (await r.json()).message.content.trim();
    let text = '', tail = ''; const dec = new TextDecoder();
    const read = (line) => { if (!line.trim()) return; const d = JSON.parse(line); if (d.error) throw new Error(d.error); text += d.message?.content ?? ''; job.onText(text.trimStart()); };
    for await (const chunk of r.body) { // one JSON object per line; a chunk can end mid-line
      const lines = (tail + dec.decode(chunk, { stream: true })).split('\n'); tail = lines.pop(); lines.forEach(read);
    }
    read(tail); return text.trim();
  }
}
