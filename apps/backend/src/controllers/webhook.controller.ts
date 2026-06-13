import {
  BadRequestException,
  Controller,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { BillingProvider } from '@growchief/shared-backend/billing/billing.provider';

@Controller('/webhook')
export class WebhookController {
  constructor(private readonly _billingProvider: BillingProvider) {}

  @HttpCode(200)
  @Post('/billing')
  async process(@Req() req: RawBodyRequest<Request>) {
    try {
      const result = await this._billingProvider.processWebhook(req);
      return result;
    } catch (err: any) {
      // Stripe signature verification failure
      if (
        err?.type === 'StripeSignatureVerificationError' ||
        err?.message?.includes('signature')
      ) {
        console.warn('[Webhook] Invalid signature:', err.message);
        throw new BadRequestException('Invalid webhook signature');
      }

      // For other errors, log and return 500 to trigger Stripe retry
      console.error('[Webhook] Processing error:', err?.message || err);
      throw err;
    }
  }
}
