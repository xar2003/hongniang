import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { createRequireAdmin } from '../../middleware/auth.js';
import { registerAdminBoardRoutes } from './board.js';
import { registerAdminCelebrationRoutes } from './celebrations.js';
import { registerAdminDashboardRoutes } from './dashboard.js';
import { registerAdminExportRoutes } from './export.js';
import { registerAdminFingerprintRoutes } from './fingerprints.js';
import { registerAdminMatchmakerRoutes } from './matchmakers.js';
import { registerAdminMatchingRoutes } from './matching.js';
import { registerAdminReportRoutes } from './reports.js';
import { registerAdminStorageSettingsRoutes } from './storageSettings.js';
import { registerAdminSubmissionRoutes } from './submissions.js';
import { registerAdminSubmissionSettlementRoutes } from './submissionSettlement.js';

export function registerAdminRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireAdmin = createRequireAdmin(ctx);

  registerAdminDashboardRoutes(app, ctx, requireAdmin);
  registerAdminMatchmakerRoutes(app, ctx, requireAdmin);
  registerAdminSubmissionRoutes(app, ctx, requireAdmin);
  registerAdminSubmissionSettlementRoutes(app, ctx, requireAdmin);
  registerAdminMatchingRoutes(app, ctx, requireAdmin);
  registerAdminCelebrationRoutes(app, ctx, requireAdmin);
  registerAdminBoardRoutes(app, ctx, requireAdmin);
  registerAdminReportRoutes(app, ctx, requireAdmin);
  registerAdminStorageSettingsRoutes(app, ctx, requireAdmin);
  registerAdminFingerprintRoutes(app, ctx, requireAdmin);
  registerAdminExportRoutes(app, ctx, requireAdmin);
}
