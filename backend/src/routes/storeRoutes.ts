import { Router } from 'express';
import { STORE_ROLES } from '../constants/index.js';
import { storeController } from '../controllers/storeController.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  adjustBatchSchema,
  createBatchSchema,
  createPoSchema,
  createSaleSchema,
  inviteStaffSchema,
  receivePoSchema,
  reverseSaleSchema,
  updateBatchSchema,
  updateStaffSchema,
  updateStoreSettingsSchema,
} from '../validators/schemas.js';

export const storeRouter = Router();

storeRouter.get('/dashboard', requireAuth(STORE_ROLES), asyncHandler(storeController.dashboard));
storeRouter.get('/inventory', requireAuth(STORE_ROLES), asyncHandler(storeController.inventory));
storeRouter.post(
  '/batches',
  requireAuth(['store_owner']),
  validate({ body: createBatchSchema }),
  asyncHandler(storeController.createBatch)
);
storeRouter.patch(
  '/batches/:id',
  requireAuth(['store_owner']),
  validate({ body: updateBatchSchema }),
  asyncHandler(storeController.updateBatch)
);
storeRouter.post(
  '/batches/:id/adjust',
  requireAuth(['store_owner']),
  validate({ body: adjustBatchSchema }),
  asyncHandler(storeController.adjustBatch)
);

storeRouter.get('/movements', requireAuth(STORE_ROLES), asyncHandler(storeController.movements));
storeRouter.get(
  '/movements/export.csv',
  requireAuth(STORE_ROLES),
  asyncHandler(storeController.exportMovementsCsv)
);

storeRouter.get('/sales', requireAuth(STORE_ROLES), asyncHandler(storeController.listSales));
storeRouter.get(
  '/sales/export.csv',
  requireAuth(STORE_ROLES),
  asyncHandler(storeController.exportSalesCsv)
);
storeRouter.post(
  '/sales',
  requireAuth(STORE_ROLES),
  validate({ body: createSaleSchema }),
  asyncHandler(storeController.createSale)
);
storeRouter.post(
  '/sales/:id/reverse',
  requireAuth(['store_owner']),
  validate({ body: reverseSaleSchema }),
  asyncHandler(storeController.reverseSale)
);

storeRouter.get('/analytics', requireAuth(STORE_ROLES), asyncHandler(storeController.analytics));

storeRouter.get(
  '/procurement/suppliers',
  requireAuth(STORE_ROLES),
  asyncHandler(storeController.suppliers)
);
storeRouter.get(
  '/procurement/orders',
  requireAuth(STORE_ROLES),
  asyncHandler(storeController.listOrders)
);
storeRouter.post(
  '/procurement/orders',
  requireAuth(['store_owner']),
  validate({ body: createPoSchema }),
  asyncHandler(storeController.createOrder)
);
storeRouter.post(
  '/procurement/orders/:id/accept-revision',
  requireAuth(['store_owner']),
  asyncHandler(storeController.acceptRevision)
);
storeRouter.post(
  '/procurement/orders/:id/cancel',
  requireAuth(['store_owner']),
  asyncHandler(storeController.cancelOrder)
);
storeRouter.post(
  '/procurement/orders/:id/receive',
  requireAuth(['store_owner']),
  validate({ body: receivePoSchema }),
  asyncHandler(storeController.receiveGoods)
);

storeRouter.get('/staff', requireAuth(['store_owner']), asyncHandler(storeController.listStaff));
storeRouter.post(
  '/staff',
  requireAuth(['store_owner']),
  validate({ body: inviteStaffSchema }),
  asyncHandler(storeController.inviteStaff)
);
storeRouter.patch(
  '/staff/:id',
  requireAuth(['store_owner']),
  validate({ body: updateStaffSchema }),
  asyncHandler(storeController.updateStaffStatus)
);
storeRouter.patch(
  '/settings',
  requireAuth(['store_owner']),
  validate({ body: updateStoreSettingsSchema }),
  asyncHandler(storeController.updateSettings)
);
