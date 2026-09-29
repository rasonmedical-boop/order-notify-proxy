// api/notify.js — 발주 알림 이메일 (Resend) · 2026-09-29 보안 수정판
// ─────────────────────────────────────────────────────────────
// 전 버전은 로그인 확인이 없고 수신자(to)를 요청에서 마음대로 지정할 수 있어,
// 주소만 알면 누구나 레이슨 명의로 아무에게나 메일을 보낼 수 있었다.
//
// 지금 규칙
//   · Supabase 로그인 토큰(Authorization: Bearer ...)이 없으면 거부
//   · 거래처 계정: 수신자는 항상 NOTIFY_TO(담당자) — to 값은 무시
//   · 관리자 계정: to 를 지정하면 그 주소로 (예: 거래처에 "단가 확정" 알림)
//
// Vercel 환경변수
//   RESEND_API_KEY, NOTIFY_FROM, NOTIFY_TO   (기존과 동일)
//   SUPABASE_URL      = https://hglyucqarvgkytihtshc.supabase.co
//   SUPABASE_ANON_KEY = Supabase publishable/anon 키
//   ALLOWED_ORIGIN    = 포털·매출관리 시스템 주소 (쉼표로 여러 개)
// ─────────────────────────────────────────────────────────────

async function whoami(auth) {
  if (!auth.startsWith('Bearer ') || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return 'none';
  try {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/whoami`, {
      method: 'POST',
      headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: auth, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? await r.json() : 'none';
  } catch (_) {
    return 'none';
  }
}

export default async function handler(req, res) {
  const allowed = (process.env.ALLOWED_ORIGIN || '*').split(',').map(s => s.trim());
  const origin = req.headers.origin || '';
  res.setHeader('Access-Control-Allow-Origin', allowed.includes('*') ? '*' : (allowed.includes(origin) ? origin : allowed[0]));
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: { message: 'POST만 허용됩니다.' } });

  const role = await whoami(req.headers['authorization'] || '');
  if (role !== 'admin' && role !== 'client') {
    return res.status(401).json({ error: { message: '로그인이 필요합니다.' } });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFY_FROM;
  const defaultTo = (process.env.NOTIFY_TO || '').split(',').map(s => s.trim()).filter(Boolean);

  const { subject, text, to: toOverride } = req.body || {};
  if (!subject || !text || typeof subject !== 'string' || typeof text !== 'string') {
    return res.status(400).json({ error: { message: 'subject, text가 필요합니다.' } });
  }
  if (subject.length > 200 || text.length > 8000) {
    return res.status(400).json({ error: { message: '메일 내용이 너무 깁니다.' } });
  }

  let to = defaultTo;
  if (role === 'admin' && toOverride) {
    to = (Array.isArray(toOverride) ? toOverride : String(toOverride).split(','))
      .map(s => String(s).trim())
      .filter(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
      .slice(0, 5);
  }
  if (!apiKey || !from || to.length === 0) {
    return res.status(500).json({ error: { message: '서버 환경변수(RESEND_API_KEY/NOTIFY_FROM/NOTIFY_TO)가 설정되지 않았거나 수신자가 없습니다.' } });
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to, subject, text }),
  });
  const data = await response.json().catch(() => ({}));
  return res.status(response.status).json(data);
}
