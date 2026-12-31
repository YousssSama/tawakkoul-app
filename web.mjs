// Un appel vers un autre site. Certains laissent parfois une connexion sans réponse :
// des essais courts valent mieux qu'une longue attente.
const UA = 'carte-halal-locale/1.0';
export async function request(url, { timeout = 6_000, tries = 3, ...options } = {}) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { ...options, headers: { 'User-Agent': UA, ...options.headers }, signal: AbortSignal.timeout(timeout) });
      if (!res.ok) throw Object.assign(new Error(`réponse ${res.status}`), { fatal: res.status < 500 && res.status !== 429 });
      return await res.text();
    } catch (e) {
      if (n >= tries || e.fatal) throw e;
      await new Promise((r) => setTimeout(r, 700 * n));
    }
  }
}
