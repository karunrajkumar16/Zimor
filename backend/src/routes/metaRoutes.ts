import { Router } from 'express';
import { trackMetaClientEvent } from '../controllers/metaController.js';

const router = Router();

router.post('/events', trackMetaClientEvent);

export default router;
