import { Router } from 'express';
import { adminController } from '../controllers/adminController.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  adminCreateCatalogSchema,
  adminOrgDecisionSchema,
  adminResolveIssueSchema,
  adminUpdateCatalogSchema,
} from '../validators/schemas.js';

export const adminRouter = Router();

adminRouter.use(requireAuth(['admin']));

adminRouter.get('/dashboard', asyncHandler(adminController.dashboard));
adminRouter.post(
  '/organizations/:id/decision',
  validate({ body: adminOrgDecisionSchema }),
  asyncHandler(adminController.decideOrganization)
);
adminRouter.post(
  '/catalog',
  validate({ body: adminCreateCatalogSchema }),
  asyncHandler(adminController.createCatalog)
);
adminRouter.patch(
  '/catalog/:id',
  validate({ body: adminUpdateCatalogSchema }),
  asyncHandler(adminController.updateCatalog)
);
adminRouter.post(
  '/issues/:id/resolve',
  validate({ body: adminResolveIssueSchema }),
  asyncHandler(adminController.resolveIssue)
);
