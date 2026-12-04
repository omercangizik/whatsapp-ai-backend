import crypto from "node:crypto";
import express, { Request, Response } from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3000);
const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
const appSecret = process.env.META_APP_SECRET;

if (!verifyToken) {
  throw new Error("WHATSAPP_VERIFY_TOKEN is missing. Set it in your environment.");
}

// Keep the raw request body so the Meta signature can be checked.
app.use(
  express.json({
    limit: "1mb",
    verify: (req, _res, buffer) => {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
    },
  })
);

type WhatsAppMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
};

type WhatsAppStatusError = {
  code?: number | string;
  title?: string;
  message?: string;
  error_data?: { details?: string };
  href?: string;
};

type WhatsAppMessageStatus = {
  id?: string;
  recipient_id?: string;
  status?: string;
  timestamp?: string;
  errors?: WhatsAppStatusError[];
};

type WhatsAppWebhookBody = {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        messages?: WhatsAppMessage[];
        statuses?: WhatsAppMessageStatus[];
      };
    }>;
  }>;
};

function safeEqual(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a);
  const bBuffer = Buffer.from(b);
  return aBuffer.length === bBuffer.length && crypto.timingSafeEqual(aBuffer, bBuffer);
}

function verifyMetaSignature(req: Request): boolean {
  // In local development, signature verification can be temporarily skipped.
  // Production must always have META_APP_SECRET configured.
  if (!appSecret) {
    if (process.env.NODE_ENV === "production") return false;
    console.warn("META_APP_SECRET is not set; POST signature check is skipped in development.");
    return true;
  }

  const signature = req.header("x-hub-signature-256");
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

  if (!signature?.startsWith("sha256=") || !rawBody) return false;

  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");

  return safeEqual(signature, expected);
}

app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    service: "whatsapp-ai-backend",
    status: "running",
    endpoints: ["/health", "/webhook/whatsapp"],
  });
});

app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({ ok: true, service: "whatsapp-ai-backend" });
});

// Meta calls this endpoint during webhook subscription verification.
app.get("/webhook/whatsapp", (req: Request, res: Response) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && typeof token === "string" && safeEqual(token, verifyToken)) {
    console.log("WhatsApp webhook verification succeeded.");
    return res.status(200).type("text/plain").send(String(challenge ?? ""));
  }

  console.warn("WhatsApp webhook verification rejected.");
  return res.sendStatus(403);
});

// Meta sends inbound messages and delivery/read status updates here.
app.post("/webhook/whatsapp", (req: Request, res: Response) => {
  if (!verifyMetaSignature(req)) {
    console.warn("Rejected webhook: invalid or missing Meta signature.");
    return res.sendStatus(401);
  }

  // Acknowledge quickly. Process the event after the HTTP response.
  res.sendStatus(200);

  try {
    const body = req.body as WhatsAppWebhookBody;

    if (body.object !== "whatsapp_business_account") return;

    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== "messages") continue;

        for (const message of change.value?.messages ?? []) {
          // Do not log full message content or customer phone numbers.
          console.log("Incoming WhatsApp message:", {
            messageId: message.id ?? "unknown",
            messageType: message.type ?? "unknown",
            hasText: Boolean(message.text?.body),
          });

          // TODO (next phase):
          // 1. Deduplicate by message.id using persistent storage.
          // 2. Save the message to Firestore.
          // 3. Load customer/product/order context.
          // 4. Ask OpenAI for a validated response.
          // 5. Send the reply through the WhatsApp Cloud API.
        }

        for (const status of change.value?.statuses ?? []) {
          // Meta status callbacks describe messages sent by this business account.
          // Keep them distinct from the inbound customer messages logged above.
          console.log("WhatsApp outbound message status update:", {
            messageId: status.id ?? "unknown",
            recipientId: status.recipient_id ?? "unknown",
            status: status.status ?? "unknown",
            timestamp: status.timestamp ?? "unknown",
            errors: (status.errors ?? []).map((error) => ({
              code: error.code,
              title: error.title,
              message: error.message,
              error_data: { details: error.error_data?.details },
              href: error.href,
            })),
          });
        }
      }
    }
  } catch (error) {
    console.error("Webhook processing error:", error);
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`WhatsApp AI backend listening on port ${port}`);
});
