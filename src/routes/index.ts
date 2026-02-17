import { Router } from 'express';
import authRoutes from './auth.routes';
import profileRoutes from './profile.routes';
import productRoutes from './product.routes';
import quoteRoutes from './quote.routes';
import policyRoutes from './policy.routes';
import paymentRoutes from './payment.routes';
import claimRoutes from './claim.routes';
import notificationRoutes from './notification.routes';
import beneficiaryRoutes from './beneficiary.routes';
import accountRoutes from './account.routes';
import securityRoutes from './security.routes';
import analyticsRoutes from './analytics.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/profile', profileRoutes);
router.use('/products', productRoutes);
router.use('/quotes', quoteRoutes);
router.use('/policies', policyRoutes);
router.use('/payments', paymentRoutes);
router.use('/claims', claimRoutes);
router.use('/notifications', notificationRoutes);
router.use('/beneficiaries', beneficiaryRoutes);
router.use('/accounts', accountRoutes);
router.use('/security', securityRoutes);
router.use('/analytics', analyticsRoutes);

export default router;
