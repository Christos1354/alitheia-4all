// «Αλήθεια ή AI;» — βοηθός συνδέσμων (Cloudflare Pages Function)
// Κατεβάζει ΜΟΝΟ εικόνες, βίντεο και ήχο (έως 60 MB) ώστε η εφαρμογή να τα ελέγξει.
// Αν ο σύνδεσμος είναι ιστοσελίδα, επιστρέφει τη διεύθυνση της κύριας εικόνας/βίντεο της.
// Δεν αποθηκεύει τίποτα. Christos S Magides — Με την επιφύλαξη παντός δικαιώματος.
const MAX = 60 * 1024 * 1024;
const BLOCK = /^(localhost|127\.|10\.|0\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[|::1)|\.(local|internal|lan)$/i;

export async function onRequestGet({ request }) {
  const u = new URL(request.url).searchParams.get('u');
  let target;
  try { target = new URL(u); } catch (e) { return json({ error: 'bad_url' }, 400); }
  if (!/^https?:$/.test(target.protocol) || BLOCK.test(target.hostname)) return json({ error: 'blocked' }, 400);

  let r;
  try {
    r = await fetch(target.toString(), {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RealOrAI/2.0; +https://github.com/Christos1354)', 'Accept': '*/*' }
    });
  } catch (e) { return json({ error: 'unreachable' }, 502); }
  if (!r.ok) return json({ error: 'status', status: r.status }, 502);

  const ct = (r.headers.get('content-type') || '').toLowerCase();
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MAX) return json({ error: 'too_big' }, 413);

  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    const html = (await r.text()).slice(0, 1000000);
    const pick = (p) => {
      const tags = html.match(/<meta\b[^>]*>/gi) || [];
      for (const tag of tags) {
        const k = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
        if (k && k[1].toLowerCase() === p) {
          const c = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
          if (c) return c[1];
        }
      }
      return null;
    };
    let media = pick('og:video:secure_url') || pick('og:video:url') || pick('og:video') ||
                pick('og:image:secure_url') || pick('og:image') || pick('twitter:image') || pick('twitter:image:src');
    if (media) {
      media = media.replace(/&amp;/g, '&');
      try { media = new URL(media, r.url).toString(); } catch (e) { media = null; }
    }
    return json({ page: true, media, title: pick('og:title') });
  }

  if (!/^(image|video|audio)\//.test(ct) && !ct.includes('octet-stream')) return json({ error: 'type', type: ct }, 415);

  const reader = r.body.getReader();
  const chunks = []; let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX) { try { reader.cancel(); } catch (e) {} return json({ error: 'too_big' }, 413); }
    chunks.push(value);
  }
  const out = new Uint8Array(total); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return new Response(out, { headers: { 'content-type': ct || 'application/octet-stream', 'x-final-url': r.url, 'cache-control': 'no-store' } });
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
