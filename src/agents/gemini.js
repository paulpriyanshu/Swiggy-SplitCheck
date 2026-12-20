import fs from 'node:fs';
import path from 'node:path';
import { Ollama } from './ollama.js';

// Same job as the Ollama client, sent to the Gemini API. Built to stay inside the free tier.
const BACKUP = 'gemini-3.5-flash-lite';
// Google counts a day from midnight in California.
const pacific = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const noUpi = (t) => t.replace(/[\w.-]{2,64}@(?!split\b)(?:ok\w+|upi|ybl|ibl|axl|paytm|apl|[a-z]*(?:bank|hdfc|icici|sbi|axis)[a-z]*)\b/gi, '[UPI ID]');

export class Gemini extends Ollama {
  constructor({ key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite', daily = Number(process.env.GEMINI_PER_DAY) || 300, perMinute = Number(process.env.GEMINI_PER_MINUTE) || 10,
    url = process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta', file = null, fetchFn = fetch, timeout = 20000 } = {}) {
    super({ url, model, fetchFn, timeout });
    Object.assign(this, { key: key?.trim(), daily, perMinute, file, cloud: true, recent: [], seen: new Map(), pausedTo: 0, dead: null, used: { day: pacific(), count: 0 } });
    try { const u = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ file, 'utf8')); if (Number.isInteger(u.count)) this.used = u; } catch { /* first run */ }
  }
  today() { if (this.used.day !== pacific()) this.used = { day: pacific(), count: 0 }; return this.used; }

  /** Runs every few seconds, so it never makes a request: that would use up the free tier. */
  async check() {
    this.problem = !this.key ? 'Set GEMINI_API_KEY in .env.local or in your host’s settings.' : this.dead
      ?? (this.today().count >= this.daily ? `Today's limit of ${this.daily} Gemini requests is used up. It resets at midnight in California.` : Date.now() < this.pausedTo ? 'Gemini asked for a pause. The agents will try again soon.' : null);
    this.model = this.problem ? null : this.wanted;
    return this.on;
  }

  ask(messages, o = {}) {
    const id = o.format && JSON.stringify(messages);
    if (id && this.seen.has(id)) return Promise.resolve(this.seen.get(id)); // the same words always get the same reading
    return super.ask(messages, o).then((text) => {
      if (id) { this.seen.set(id, text); if (this.seen.size > 200) this.seen.delete(this.seen.keys().next().value); }
      return text;
    });
  }

  count() {
    const now = Date.now(); this.recent = this.recent.filter((t) => now - t < 60e3);
    if (this.recent.length >= this.perMinute) throw Object.assign(new Error('minute limit'), { wait: 0 }); // only this reply falls back to basic mode
    if (this.today().count >= this.daily) throw Object.assign(new Error('day limit'), { off: true });
    this.recent.push(now); this.used.count++;
    if (this.file) try { fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(this.file), { recursive: true }); fs.writeFileSync(/* turbopackIgnore: true */ this.file, JSON.stringify(this.used)); } catch { /* read-only disk */ }
  }

  async call(job) {
    this.count();
    await this.gate?.(); // limits shared with other servers, when there are several
    const system = job.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const body = {
      ...(system && { systemInstruction: { parts: [{ text: noUpi(system) }] } }),
      contents: job.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: noUpi(m.content) }] })),
      // Minimal thinking can still use a few tokens, and they count towards the maximum.
      generationConfig: { maxOutputTokens: job.max + 120, stopSequences: job.stop, thinkingConfig: { thinkingLevel: 'minimal' }, ...(job.format && { temperature: 0, responseMimeType: 'application/json', responseJsonSchema: job.format }) },
    };
    const r = await this.fetchFn(`${this.url}/models/${this.wanted}:${job.onText ? 'streamGenerateContent?alt=sse' : 'generateContent'}`, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.key }, signal: AbortSignal.timeout(this.timeout), body: JSON.stringify(body) });
    if (!r.ok) throw await this.refusal(r);
    const words = (d) => (d.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    let text = '';
    if (!job.onText) text = words(await r.json());
    else {
      let tail = ''; const dec = new TextDecoder();
      const read = (line) => { if (!line.startsWith('data:')) return; const more = words(JSON.parse(line.slice(5))); if (more) { text += more; job.onText(text.trimStart()); } };
      for await (const chunk of r.body) { const lines = (tail + dec.decode(chunk, { stream: true })).split(/\r?\n/); tail = lines.pop(); lines.forEach(read); }
      read(tail);
    }
    if (!text.trim()) throw Object.assign(new Error('Gemini sent an empty answer'), { wait: 0 });
    return text.trim();
  }

  /** Turns an error reply into what to do next. Failed requests are never retried, so they can't eat the quota. */
  async refusal(r) {
    const d = (await r.json().catch(() => null))?.error ?? {}, why = `${d.message ?? ''}`, e = new Error(`Gemini answered ${r.status}`);
    if (r.status === 429) {
      const perDay = JSON.stringify(d.details ?? '').includes('PerDay'), secs = parseFloat(d.details?.find((x) => x.retryDelay)?.retryDelay) || 60;
      if (perDay) this.today().count = Math.max(this.used.count, this.daily);
      return Object.assign(e, { wait: Math.max(secs, 5) * 1000 });
    }
    if (r.status === 404 && this.wanted !== BACKUP) { console.log(`  ${this.wanted} isn't available to this key. Using ${BACKUP}.`); this.wanted = BACKUP; return Object.assign(e, { wait: 0 }); }
    if ([401, 403, 404].includes(r.status) || (r.status === 400 && /api key/i.test(why))) this.dead = r.status === 404 ? `Gemini has no model called ${this.wanted}.` : 'Gemini refused the API key. Check GEMINI_API_KEY, then restart.';
    else if (r.status === 400) console.log(`  Gemini rejected a request: ${why.slice(0, 200)}`);
    return Object.assign(e, { wait: r.status >= 500 ? 20e3 : 0, off: !!this.dead });
  }
  failed(e) {
    if (e.name === 'TimeoutError') return;
    if (e.wait === undefined && !e.off) e.wait = 20e3; // no network
    if (e.wait) this.pausedTo = Date.now() + e.wait;
    if (e.wait || e.off) this.model = null; else this.model = this.wanted;
  }
}
