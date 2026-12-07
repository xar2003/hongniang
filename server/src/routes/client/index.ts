import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { createOptionalClientAuth, createRequireClientAuth } from '../../middleware/clientAuth.js';
import { registerClientAuthRoutes } from './auth.js';
import { registerClientBoardRoutes } from './board.js';
import { registerClientInteractionRoutes } from './interactions.js';
import { registerClientProfileRoutes } from './profile.js';
import { registerClientSafetyRoutes } from './safety.js';
import { registerClientSquareRoutes } from './square.js';

export function registerClientRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireClientAuth = createRequireClientAuth(ctx);
  const optionalClientAuth = createOptionalClientAuth(ctx);

  registerClientAuthRoutes(app, ctx, requireClientAuth);
  registerClientSquareRoutes(app, ctx, optionalClientAuth);
  registerClientBoardRoutes(app, ctx, optionalClientAuth, requireClientAuth);
  registerClientInteractionRoutes(app, ctx, requireClientAuth);
  registerClientSafetyRoutes(app, ctx, optionalClientAuth, requireClientAuth);
  registerClientProfileRoutes(app, ctx, requireClientAuth);
}
