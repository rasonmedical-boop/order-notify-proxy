export default async function handler(req, res) {
  // CORS 헤더 설정
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'POST만 허용됩니다.' } });
  }

  // Vercel 프로젝트의 환경변수(Settings > Environment Variables)에 설정:
  //  - RESEND_API_KEY : Resend에서 발급한 API 키
  //  - NOTIFY_FROM    : 발신 이메일 (Resend에 등록/인증된 도메인 주소)
  //  - NOTIFY_TO      : 신규 발주 도착 시 받을 담당자 이메일 (쉼표로 여러 명 가능, 기본 수신자)
  const apiKey = process.env.RESEND_API_KEY;
  const from    = process.env.NOTIFY_FROM;
  const defaultTo = (process.env.NOTIFY_TO || '').split(',').map(s => s.trim()).filter(Boolean);

  const { subject, text, to: toOverride } = req.body || {};
  if (!subject || !text) {
    return res.status(400).json({ error: { message: 'subject, text가 필요합니다.' } });
  }

  // 요청에 to(수신자)가 지정되어 있으면 그 주소로, 없으면 기본 담당자(NOTIFY_TO)로 발송
  // (예: 거래처에게 직접 보내는 "단가 확정 알림"은 to를 지정해서 호출)
  const to = toOverride
    ? (Array.isArray(toOverride) ? toOverride : String(toOverride).split(',').map(s => s.trim()).filter(Boolean))
    : defaultTo;

  if (!apiKey || !from || to.length === 0) {
    return res.status(500).json({ error: { message: '서버 환경변수(RESEND_API_KEY/NOTIFY_FROM/NOTIFY_TO)가 설정되지 않았거나 수신자가 없습니다.' } });
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ from, to, subject, text }),
  });

  const data = await response.json();
  return res.status(response.status).json(data);
}
