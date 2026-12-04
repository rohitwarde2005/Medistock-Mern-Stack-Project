import { Router } from 'express';
import { wholesalerController } from '../controllers/wholesalerController.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createOfferSchema, decidePoSchema, updateOfferSchema } from '../validators/schemas.js';

export const wholesalerRouter = Router();

wholesalerRouter.use(requireAuth(['wholesaler']));

wholesalerRouter.get('/dashboard', asyncHandler(wholesalerController.dashboard));
wholesalerRouter.post(
  '/offers',
  validate({ body: createOfferSchema }),
  asyncHandler(wholesalerController.createOffer)
);
wholesalerRouter.patch(
  '/offers/:id',
  validate({ body: updateOfferSchema }),
  asyncHandler(wholesalerController.updateOffer)
);
wholesalerRouter.post(
  '/orders/:id/decide',
  validate({ body: decidePoSchema }),
  asyncHandler(wholesalerController.decideOrder)
);
wholesalerRouter.post('/orders/:id/dispatch', asyncHandler(wholesalerController.dispatchOrder));
