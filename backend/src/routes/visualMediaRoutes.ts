import { Router } from 'express';
import {
  getVisualMedia,
  getHomepageMedia,
  uploadVisualMedia,
  updateVisualMedia,
  resetVisualMedia,
} from '../controllers/visualMediaController.js';
import {
  getPublishedProfessionCards,
  getAdminProfessionCards,
  saveProfessionCardsDraft,
  publishProfessionCards,
  restoreProfessionCards,
  updateAndPublishProfessionCard,
  resetSingleProfessionCard,
} from '../controllers/shopByProfessionController.js';
import { requireAdminAuth } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';

const router = Router();

// Dedicated Shop by Profession endpoints (registered before /:id to avoid param shadowing)
router.get('/profession', getPublishedProfessionCards);
router.get('/profession/admin', requireAdminAuth, getAdminProfessionCards);
router.put('/profession/draft', requireAdminAuth, saveProfessionCardsDraft);
router.post('/profession/publish', requireAdminAuth, publishProfessionCards);
router.post('/profession/restore', requireAdminAuth, restoreProfessionCards);
router.put('/profession/:cardId', requireAdminAuth, updateAndPublishProfessionCard);
router.post('/profession/:cardId/reset', requireAdminAuth, resetSingleProfessionCard);

router.get('/', getVisualMedia);
router.get('/homepage', getHomepageMedia);
router.post('/upload', requireAdminAuth, upload.single('file'), uploadVisualMedia);
router.put('/:id', requireAdminAuth, updateVisualMedia);
router.post('/reset', requireAdminAuth, resetVisualMedia);

export default router;
