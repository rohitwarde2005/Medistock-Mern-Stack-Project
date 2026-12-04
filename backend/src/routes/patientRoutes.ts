import { Router } from 'express';
import { patientController } from '../controllers/patientController.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { favoriteToggleSchema, patientPreferencesSchema } from '../validators/schemas.js';

export const patientRouter = Router();

patientRouter.use(requireAuth(['patient']));

patientRouter.get('/dashboard', asyncHandler(patientController.dashboard));
patientRouter.put(
  '/preferences',
  validate({ body: patientPreferencesSchema }),
  asyncHandler(patientController.updatePreferences)
);
patientRouter.post(
  '/favorites/toggle',
  validate({ body: favoriteToggleSchema }),
  asyncHandler(patientController.toggleFavorite)
);
patientRouter.post('/deletion-request', asyncHandler(patientController.requestDeletion));
