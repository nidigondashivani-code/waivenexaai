import express, { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import type { TwilioWebhookController } from '#app/controllers/voice/twilio-webhook.controller.js';

/** Mounted at `/webhooks/twilio` (public Twilio webhooks for SMS, WhatsApp, and Voice). */
export function twilioWebhookRoutes(controller: TwilioWebhookController, { rateLimit }: RouteGuards): Router {
  const router = Router();
  const form = express.urlencoded({ extended: false });

  router.post('/messaging', rateLimit('twilio.messaging'), form, controller.messaging);
  router.post('/messaging/:agentId', rateLimit('twilio.messaging'), form, controller.messaging);

  router.post('/voice', rateLimit('twilio.voice'), form, controller.voice);
  router.post('/voice/:agentId', rateLimit('twilio.voice'), form, controller.voice);
  router.post('/voice/status', rateLimit('twilio.voiceStatus'), form, controller.voiceStatus);

  return router;
}
