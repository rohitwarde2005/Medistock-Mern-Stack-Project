import { Router } from 'express';
import { discoveryController } from '../controllers/discoveryController.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { publicIssueSchema } from '../validators/schemas.js';

export const publicRouter = Router();

publicRouter.get('/medicines', asyncHandler(discoveryController.listMedicines));
publicRouter.get('/search', asyncHandler(discoveryController.search));
publicRouter.get('/medicines/:id', asyncHandler(discoveryController.getMedicine));
publicRouter.get('/stores/:id', asyncHandler(discoveryController.getStore));
publicRouter.post('/issues', validate({ body: publicIssueSchema }), asyncHandler(discoveryController.submitIssue));
