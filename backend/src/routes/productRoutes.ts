import { Router } from 'express';
import {
  getProducts,
  getProductBySlug,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  reorderProducts,
} from '../controllers/productController.js';
import { requireAdminAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', getProducts);
router.get('/slug/:slug', getProductBySlug);
router.put('/reorder', requireAdminAuth, reorderProducts);
router.patch('/reorder', requireAdminAuth, reorderProducts);
router.get('/:id', getProductById);
router.post('/', requireAdminAuth, createProduct);
router.put('/:id', requireAdminAuth, updateProduct);
router.delete('/:id', requireAdminAuth, deleteProduct);

export default router;
