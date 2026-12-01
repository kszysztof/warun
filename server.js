const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const port = Number(process.env.PORT || 3000);
const clientId = process.env.STRAVA_CLIENT_ID;
const clientSecret = process.env.STRAVA_CLIENT_SECRET;
const baseUrl = (process.env.BASE_URL || `http://localhost:${port}`).replace(/\/$/, '');
const callbackUrl = `${baseUrl}/auth/callback`;
const pendingStates = new Map();
const stateLifetimeMs = 10 * 60 * 1000;

function sendHtml(response, status, html) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  response.end(html);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function resultPage({ success, title, message, details = '' }) {
  const color = success ? '#72e0a1' : '#ff9878';
  return `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Warun</title><style>
:root{color-scheme:dark;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#101114;color:#f7f7f8}
*{box-sizing:border-box}body{min-height:100vh;margin:0;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 50% 0%,#382014 0,#181719 45%,#101114 80%)}
main{width:min(100%,560px);padding:clamp(28px,7vw,56px);border:1px solid #ffffff1a;border-radius:24px;background:#1b1b1fed;box-shadow:0 24px 80px #0007}
p{color:#c4c2c0;line-height:1.65}h1{margin:0;color:${color};font-size:clamp(2rem,8vw,3rem);letter-spacing:-.05em}.details{margin-top:24px;padding:16px;border-radius:12px;background:#ffffff0b;line-height:1.8}a{display:inline-block;margin-top:24px;color:#ff7445;font-weight:700}
</style></head><body><main><p>Warun · test Strava API</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${details ? `<div class="details">${details}</div>` : ''}<a href="/">Wróć do strony głównej</a></main></body></html>`;
}

async function handleCallback(url, response) {
  const state = url.searchParams.get('state');
  const expiresAt = state && pendingStates.get(state);
  if (!expiresAt || expiresAt < Date.now()) {
    if (state) pendingStates.delete(state);
    sendHtml(response, 400, resultPage({
      success: false,
      title: 'Nie udało się potwierdzić logowania',
      message: 'Stan autoryzacji jest nieprawidłowy lub wygasł. Wróć i spróbuj ponownie.',
    }));
    return;
  }
  pendingStates.delete(state);

  const providerError = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  if (providerError || !code) {
    sendHtml(response, 400, resultPage({
      success: false,
      title: 'Autoryzacja anulowana',
      message: 'Strava nie zwróciła kodu autoryzacyjnego. Możesz spróbować ponownie.',
    }));
    return;
  }

  try {
    const tokenResponse = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenResponse.ok) throw new Error('Token exchange failed');
    const tokenData = await tokenResponse.json();
    if (!tokenData.access_token) throw new Error('No access token returned');

    const athleteResponse = await fetch('https://www.strava.com/api/v3/athlete', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!athleteResponse.ok) throw new Error('Athlete API request failed');
    const athlete = await athleteResponse.json();
    const name = [athlete.firstname, athlete.lastname].filter(Boolean).join(' ') || 'Użytkownik Strava';
    const profileDetails = [
      `<strong>Połączenie:</strong> działa`,
      `<strong>Profil:</strong> ${escapeHtml(name)}`,
      `<strong>ID zawodnika:</strong> ${escapeHtml(athlete.id)}`,
      athlete.city ? `<strong>Miasto:</strong> ${escapeHtml(athlete.city)}` : '',
    ].filter(Boolean).join('<br>');

    sendHtml(response, 200, resultPage({
      success: true,
      title: 'Połączenie działa!',
      message: 'Autoryzacja OAuth zakończyła się powodzeniem, a aplikacja pobrała profil z Strava API.',
      details: profileDetails,
    }));
  } catch (error) {
    console.error('Strava API check failed:', error.message);
    sendHtml(response, 502, resultPage({
      success: false,
      title: 'Nie udało się połączyć z API',
      message: 'Wymiana tokenu lub pobranie profilu nie powiodły się. Sprawdź konfigurację aplikacji Strava i spróbuj ponownie.',
    }));
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, baseUrl);

  if (request.method === 'GET' && url.pathname === '/') {
    try {
      const page = await readFile(path.join(__dirname, 'index.html'));
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(page);
    } catch {
      sendHtml(response, 500, 'Nie udało się wczytać strony.');
    }
    return;
  }

  if (request.method === 'GET' && url.pathname === '/auth/strava') {
    const state = randomBytes(24).toString('hex');
    pendingStates.set(state, Date.now() + stateLifetimeMs);
    const authorizationUrl = new URL('https://www.strava.com/oauth/authorize');
    authorizationUrl.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      approval_prompt: 'auto',
      scope: 'read',
      state,
    });
    response.writeHead(302, { Location: authorizationUrl.toString(), 'Cache-Control': 'no-store' });
    response.end();
    return;
  }

  if (request.method === 'GET' && url.pathname === '/auth/callback') {
    await handleCallback(url, response);
    return;
  }

  sendHtml(response, 404, resultPage({
    success: false,
    title: 'Nie znaleziono strony',
    message: 'Podany adres nie istnieje.',
  }));
});

if (!clientId || !clientSecret) {
  console.error('Ustaw STRAVA_CLIENT_ID i STRAVA_CLIENT_SECRET w pliku .env.');
  process.exit(1);
}

server.listen(port, () => {
  console.log(`Warun działa: ${baseUrl}`);
  console.log(`Callback OAuth: ${callbackUrl}`);
});
