# WhatsApp AI Backend

Minimal Node.js + TypeScript + Express backend for the WhatsApp Cloud API webhook.

## Requirements

- Node.js 20+
- npm
- Meta Developers app with WhatsApp product enabled

## Run locally (Windows PowerShell)

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` and set `WHATSAPP_VERIFY_TOKEN` to a long random value. Use exactly the same value later in the Meta webhook configuration.

```powershell
npm run dev
```

Open `http://localhost:3000/health`. It should return:

```json
{"ok":true,"service":"whatsapp-ai-backend"}
```

Meta cannot call `localhost` directly. For webhook verification, deploy the service to Railway and use its public HTTPS domain.

## Deploy to Railway

1. Create a private GitHub repository and upload this project.
2. In Railway, create a new project and choose **Deploy from GitHub repo**.
3. Select the repository.
4. In the Railway service Variables tab, add:
   - `NODE_ENV=production`
   - `WHATSAPP_VERIFY_TOKEN` = your own long random secret
   - `META_APP_SECRET` = App Secret from Meta App Dashboard > App settings > Basic
5. Deploy the service.
6. In Railway Settings > Networking, generate a public domain.
7. Check `https://YOUR-DOMAIN/health`.
8. In Meta webhook configuration, use:
   - Callback URL: `https://YOUR-DOMAIN/webhook/whatsapp`
   - Verify Token: the exact value of `WHATSAPP_VERIFY_TOKEN`
9. Subscribe to the `messages` field.

## Security notes

- Never commit `.env`.
- Never put access tokens or app secrets in frontend code or screenshots.
- If an access token or App Secret is exposed, rotate it in Meta.
- Production POST webhook requests are checked using `X-Hub-Signature-256` and `META_APP_SECRET`.
- This starter acknowledges webhook POST requests quickly. Persistent queueing, idempotency, Firestore storage, and outbound replies are the next implementation phase.
