import { getCeoOverviewService } from '../services/ceoOverviewService.js';

// El panorama de la dirección (5 de diciembre de 2026). Solo lee.
export const createOverviewHandler = (service = getCeoOverviewService) => async (req, res) => {
  try {
    return res.json(await service().overview(req.user));
  } catch (error) {
    console.error('[CeoOverviewController]', error.response?.data || error.message || error);
    if (error.status && error.status < 500) return res.status(error.status).json({ error: 'CEO_OVERVIEW_REJECTED', message: error.message });
    return res.status(500).json({ error: 'CEO_OVERVIEW_FAILED', message: 'No pude armar el panorama de hoy.' });
  }
};

export const overview = createOverviewHandler();
