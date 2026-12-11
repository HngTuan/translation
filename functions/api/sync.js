// Sync code storage (optional KV binding "VB_SYNC").
// POST /api/sync  (body = JSON backup, ≤ 900 KB) → { code }
// GET  /api/sync?code=XXXXXXXX → backup JSON
import { json, bad } from '../../lib/util.js';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => ALPHA[b % ALPHA.length]).join('');

export async function onRequestPost({ request, env }) {
  if (!env.VB_SYNC) return bad('Chưa bật KV VB_SYNC — dùng mã đồng bộ ngoại tuyến.', 501);
  const text = await request.text();
  if (text.length > 900_000) return bad('Bản sao lưu quá lớn', 413);
  try { JSON.parse(text); } catch (_) { return bad('JSON không hợp lệ'); }
  let code = genCode();
  for (let i = 0; i < 3 && await env.VB_SYNC.get('s:' + code); i++) code = genCode();
  await env.VB_SYNC.put('s:' + code, text, { expirationTtl: 60 * 60 * 24 * 30 });
  return json({ code, expiresInDays: 30 });
}

export async function onRequestGet({ request, env }) {
  if (!env.VB_SYNC) return bad('Chưa bật KV VB_SYNC', 501);
  const code = (new URL(request.url).searchParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 8) return bad('Mã không hợp lệ');
  const v = await env.VB_SYNC.get('s:' + code);
  if (!v) return bad('Không tìm thấy mã (có thể đã hết hạn)', 404);
  return new Response(v, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
