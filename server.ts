import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  isValidDriveItemId,
  renderOAuthCallbackHtml,
  saveSession,
  type SessionEntry,
} from './server/oauthHelpers.ts';

const MS_AUTHORIZE_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize';
const MS_TOKEN_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
const MS_SCOPES = 'openid profile email offline_access User.Read Files.ReadWrite';
const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function isMicrosoftConfigured(): boolean {
  return Boolean(process.env['MICROSOFT_CLIENT_ID'] && process.env['MICROSOFT_CLIENT_SECRET']);
}

async function ensureFreshAccessToken(sessionId: string, session: SessionEntry): Promise<string | null> {
  if (session.accessTokenExpiresAt > Date.now() + 60_000) {
    return session.accessToken;
  }
  if (!session.refreshToken || !isMicrosoftConfigured()) {
    return null;
  }
  try {
    const resp = await fetch(MS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env['MICROSOFT_CLIENT_ID'] || '',
        client_secret: process.env['MICROSOFT_CLIENT_SECRET'] || '',
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
        scope: MS_SCOPES,
      }),
    });
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!resp.ok || !data.access_token) {
      deleteSession(sessionId);
      return null;
    }
    saveSession(sessionId, {
      ...session,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      accessTokenExpiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    });
    return data.access_token;
  } catch {
    return null;
  }
}

async function requireGraphToken(
  req: express.Request,
  res: express.Response,
): Promise<{ token: string; sessionId: string } | null> {
  const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionId);
  if (!sessionId || !session) {
    res.status(401).json({ error: 'Not connected to OneDrive. Please sign in first.' });
    return null;
  }
  const token = await ensureFreshAccessToken(sessionId, session);
  if (!token) {
    res.status(401).json({ error: 'Microsoft session expired. Please reconnect OneDrive.' });
    return null;
  }
  return { token, sessionId };
}

// 1. Return Microsoft OAuth 2.0 Authorization URL (PKCE + browser-bound CSRF state)
app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['MICROSOFT_CLIENT_ID'];
  if (!clientId || !process.env['MICROSOFT_CLIENT_SECRET']) {
    res.status(503).json({
      error:
        'Microsoft OAuth is not configured yet. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Settings > Secrets.',
      configured: false,
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri('/auth/callback'),
    response_mode: 'query',
    scope: MS_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  res.json({ url: `${MS_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. OAuth callback handler (with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const errorDesc =
    typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateCheck.valid || !stateCheck.codeVerifier) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, errorDesc || error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(MS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env['MICROSOFT_CLIENT_ID'] || '',
        client_secret: process.env['MICROSOFT_CLIENT_SECRET'] || '',
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
        code_verifier: stateCheck.codeVerifier,
        scope: MS_SCOPES,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    let userName = 'Microsoft Account';
    let userEmail = '';
    try {
      const meResp = await fetch(`${GRAPH_BASE}/me?$select=displayName,mail,userPrincipalName`, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (meResp.ok) {
        const me = (await meResp.json()) as {
          displayName?: string;
          mail?: string;
          userPrincipalName?: string;
        };
        userName = me.displayName || userName;
        userEmail = me.mail || me.userPrincipalName || '';
      }
    } catch {
      // Non-fatal profile lookup failure
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      accessTokenExpiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      userName,
      userEmail,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Microsoft OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

// 3. Connection status endpoint
app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  res.json({
    configured: isMicrosoftConfigured(),
    connected: Boolean(session),
    user: session
      ? {
          name: session.userName || 'Microsoft Account',
          email: session.userEmail || '',
        }
      : null,
  });
});

// 4. Logout endpoint (CSRF Origin enforced)
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// 5. List .xlsx files in OneDrive
app.get('/api/onedrive/files', async (req, res) => {
  const auth = await requireGraphToken(req, res);
  if (!auth) return;

  try {
    const graphResp = await fetch(
      `${GRAPH_BASE}/me/drive/root/search(q='.xlsx')?$select=id,name,size,lastModifiedDateTime,eTag,webUrl,parentReference&$top=50`,
      { headers: { Authorization: `Bearer ${auth.token}` } },
    );
    if (!graphResp.ok) {
      const text = await graphResp.text();
      res.status(graphResp.status).json({ error: `Graph API error: ${text}` });
      return;
    }
    const data = (await graphResp.json()) as {
      value?: Array<{
        id: string;
        name: string;
        size?: number;
        lastModifiedDateTime?: string;
        eTag?: string;
        webUrl?: string;
        parentReference?: { path?: string };
      }>;
    };
    const files = (data.value || [])
      .filter((item) => item.name.toLowerCase().endsWith('.xlsx'))
      .map((item) => ({
        id: item.id,
        name: item.name,
        size: item.size || 0,
        lastModifiedDateTime: item.lastModifiedDateTime || '',
        eTag: item.eTag || '',
        folderPath: (item.parentReference?.path || '').replace(/^\/drive\/root:?/, '') || '/',
      }));
    res.json({ files });
  } catch (err) {
    console.error('OneDrive list error:', err);
    res.status(500).json({ error: 'Failed to list OneDrive files.' });
  }
});

// 6. Create a new .xlsx workbook on OneDrive
app.post('/api/onedrive/create-file', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const auth = await requireGraphToken(req, res);
  if (!auth) return;

  const { name, base64Content } = (req.body || {}) as { name?: string; base64Content?: string };
  if (!name || typeof name !== 'string' || !base64Content || typeof base64Content !== 'string') {
    res.status(400).json({ error: 'Valid file name and base64Content are required.' });
    return;
  }
  const safeBase = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.xlsx$/i, '');
  const safeName = `${safeBase || 'MoneyMate'}.xlsx`;

  try {
    const buffer = Buffer.from(base64Content, 'base64');
    const graphResp = await fetch(
      `${GRAPH_BASE}/me/drive/root:/${encodeURIComponent(safeName)}:/content`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        body: buffer,
      },
    );
    if (!graphResp.ok) {
      const text = await graphResp.text();
      res.status(graphResp.status).json({ error: `Graph upload error: ${text}` });
      return;
    }
    const created = (await graphResp.json()) as {
      id: string;
      name: string;
      size?: number;
      lastModifiedDateTime?: string;
      eTag?: string;
    };
    res.json({
      file: {
        id: created.id,
        name: created.name,
        size: created.size || buffer.byteLength,
        lastModifiedDateTime: created.lastModifiedDateTime || new Date().toISOString(),
        eTag: created.eTag || '',
        folderPath: '/',
      },
    });
  } catch (err) {
    console.error('OneDrive create error:', err);
    res.status(500).json({ error: 'Failed to create Excel file on OneDrive.' });
  }
});

// 7. Download .xlsx file + metadata for import / conflict detection
app.get('/api/onedrive/file/:id', async (req, res) => {
  const auth = await requireGraphToken(req, res);
  if (!auth) return;

  const itemId = String(req.params['id'] || '');
  if (!isValidDriveItemId(itemId)) {
    res.status(400).json({ error: 'Invalid OneDrive file ID.' });
    return;
  }

  try {
    const metaResp = await fetch(
      `${GRAPH_BASE}/me/drive/items/${encodeURIComponent(itemId)}?$select=id,name,size,lastModifiedDateTime,eTag`,
      { headers: { Authorization: `Bearer ${auth.token}` } },
    );
    if (!metaResp.ok) {
      res.status(metaResp.status).json({ error: 'Could not read OneDrive file metadata.' });
      return;
    }
    const meta = (await metaResp.json()) as {
      id: string;
      name: string;
      size?: number;
      lastModifiedDateTime?: string;
      eTag?: string;
    };

    const contentResp = await fetch(
      `${GRAPH_BASE}/me/drive/items/${encodeURIComponent(itemId)}/content`,
      { headers: { Authorization: `Bearer ${auth.token}` } },
    );
    if (!contentResp.ok) {
      res.status(contentResp.status).json({ error: 'Could not download Excel file content.' });
      return;
    }
    const arrayBuf = await contentResp.arrayBuffer();
    const base64Content = Buffer.from(arrayBuf).toString('base64');

    res.json({
      file: {
        id: meta.id,
        name: meta.name,
        size: meta.size || arrayBuf.byteLength,
        lastModifiedDateTime: meta.lastModifiedDateTime || '',
        eTag: meta.eTag || '',
      },
      base64Content,
    });
  } catch (err) {
    console.error('OneDrive download error:', err);
    res.status(500).json({ error: 'Failed to download OneDrive Excel file.' });
  }
});

// 8. Upload updated .xlsx workbook back to OneDrive (with optional eTag conflict check)
app.put('/api/onedrive/file/:id', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const auth = await requireGraphToken(req, res);
  if (!auth) return;

  const itemId = String(req.params['id'] || '');
  if (!isValidDriveItemId(itemId)) {
    res.status(400).json({ error: 'Invalid OneDrive file ID.' });
    return;
  }

  const { base64Content, ifMatchETag } = (req.body || {}) as {
    base64Content?: string;
    ifMatchETag?: string;
  };
  if (!base64Content || typeof base64Content !== 'string') {
    res.status(400).json({ error: 'base64Content is required.' });
    return;
  }

  try {
    const buffer = Buffer.from(base64Content, 'base64');
    const headers: Record<string, string> = {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
    if (ifMatchETag) {
      headers['If-Match'] = ifMatchETag;
    }

    const graphResp = await fetch(
      `${GRAPH_BASE}/me/drive/items/${encodeURIComponent(itemId)}/content`,
      { method: 'PUT', headers, body: buffer },
    );

    if (graphResp.status === 412) {
      res.status(409).json({
        error: 'The OneDrive file was modified elsewhere since your last sync.',
        conflict: true,
      });
      return;
    }
    if (!graphResp.ok) {
      const text = await graphResp.text();
      res.status(graphResp.status).json({ error: `Graph upload error: ${text}` });
      return;
    }
    const updated = (await graphResp.json()) as {
      id: string;
      name: string;
      size?: number;
      lastModifiedDateTime?: string;
      eTag?: string;
    };
    res.json({
      file: {
        id: updated.id,
        name: updated.name,
        size: updated.size || buffer.byteLength,
        lastModifiedDateTime: updated.lastModifiedDateTime || new Date().toISOString(),
        eTag: updated.eTag || '',
      },
    });
  } catch (err) {
    console.error('OneDrive upload error:', err);
    res.status(500).json({ error: 'Failed to update OneDrive Excel file.' });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`MoneyMate server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
