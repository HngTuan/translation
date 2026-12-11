// Global middleware: security headers, API CORS, cache hints for static assets.
export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);
  const isApi = url.pathname.startsWith('/api/');
  if (isApi && ctx.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  let res;
  try { res = await ctx.next(); }
  catch (e) {
    if (!isApi) throw e;
    res = new Response(JSON.stringify({ error: String(e.message || e) }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
  res = new Response(res.body, res);
  const h = res.headers;
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (isApi) Object.entries(corsHeaders()).forEach(([k, v]) => h.set(k, v));
  return res;
}

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
  };
}
