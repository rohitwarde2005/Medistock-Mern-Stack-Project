import { Router } from 'express';
import { isDatabaseHealthy } from '../config/database.js';
import { getRepo } from '../repositories/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { adminRouter } from './adminRoutes.js';
import { authRouter } from './authRoutes.js';
import { notificationRouter } from './notificationRoutes.js';
import { patientRouter } from './patientRoutes.js';
import { publicRouter } from './publicRoutes.js';
import { storeRouter } from './storeRoutes.js';
import { wholesalerRouter } from './wholesalerRoutes.js';

export const apiRouter = Router();

apiRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const healthy = await isDatabaseHealthy();
    const driver = getRepo().driver;
    res.status(healthy ? 200 : 503).json({
      ok: healthy,
      service: 'medistock-api',
      storageDriver: driver,
      timestamp: new Date().toISOString(),
    });
  })
);

apiRouter.use('/public', publicRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/patient', patientRouter);
apiRouter.use('/store', storeRouter);
apiRouter.use('/wholesaler', wholesalerRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/notifications', notificationRouter);
