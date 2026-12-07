import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from './config.js';
import type { CaptchaService } from './utils/captcha.js';
import type { SlidingWindowRateLimiter } from './utils/rateLimit.js';

export interface AppContext {
  db: DatabaseSync;
  config: AppConfig;
  captcha: CaptchaService;
  rateLimiters: {
    login: SlidingWindowRateLimiter;
    publicUpload: SlidingWindowRateLimiter;
    publicSubmit: SlidingWindowRateLimiter;
    clientLogin: SlidingWindowRateLimiter;
    clientMatchRequest: SlidingWindowRateLimiter;
    clientForgotGuide: SlidingWindowRateLimiter;
  };
}
