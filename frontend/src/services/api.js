import axios from 'axios';

const API_URL = import.meta.env?.VITE_API_URL ?? '/api';

export const API_BASE_URL = API_URL;

// Authenticated instance (for admin + judge calls)
const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Public instance — no auth headers
const publicApi = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

// The server only accepts signed tokens now; a raw admin key saved by older versions is useless.
localStorage.removeItem('adminKey');

const isJudgeRequest = (config) => Boolean(config?.headers?.['X-Access-Key']);

// Admin tokens last 15 minutes. Renew one that has less than 5 minutes left, so an organizer is
// never signed out in the middle of an event; an already expired token is left to fail.
const RENEW_BEFORE_MS = 5 * 60 * 1000;
let renewing = null;

function tokenExpiry(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.exp * 1000;
  } catch {
    return 0;
  }
}

async function currentAdminToken() {
  const token = localStorage.getItem('adminToken');
  if (!token) return null;
  const msLeft = tokenExpiry(token) - Date.now();
  if (msLeft <= 0 || msLeft > RENEW_BEFORE_MS) return token;
  if (!renewing) {
    renewing = publicApi
      .post('/admin/refresh', null, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        localStorage.setItem('adminToken', res.data.token);
        return res.data.token;
      })
      .catch(() => token)
      .finally(() => {
        renewing = null;
      });
  }
  return renewing;
}

// ── Request interceptor: attach admin token to every request
api.interceptors.request.use(async (config) => {
  if (isJudgeRequest(config)) return config; // judge calls skip this
  const token = await currentAdminToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ── Response interceptor: handle token expiry
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // A judge's rejected key says nothing about the admin session open in the same browser.
    if (error.response?.status === 401 && !isJudgeRequest(error.config) && localStorage.getItem('adminToken')) {
      localStorage.removeItem('adminToken');
      window.dispatchEvent(new Event('session-expired'));
    }
    return Promise.reject(error);
  }
);

// ── Admin auth helpers ────────────────────────────────────────────────────
export const adminAuth = {
  login: async (key) => {
    const res = await publicApi.post('/admin/login', { admin_key: key });
    localStorage.setItem('adminToken', res.data.token);
    return res;
  },
  logout: () => {
    localStorage.removeItem('adminToken');
  },
  isAuthenticated: () => !!localStorage.getItem('adminToken'),
  // Called on a timer while the console is open, so a quiet page doesn't let the session lapse.
  keepAlive: () => currentAdminToken(),
};

// ── Admin API (auth handled by interceptor) ───────────────────────────────
export const adminAPI = {
  verifyAdminKey: (key) =>
    api.get('/admin/verify', { headers: { Authorization: `Bearer ${key}` } }),

  // Contestants
  getContestants: (search = '', category = '') => {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/contestants${qs ? `?${qs}` : ''}`);
  },
  getContestant: (id) => api.get(`/admin/contestants/${id}`),
  createContestant: (data) => api.post('/admin/contestants', data),
  updateContestant: (id, data) => api.put(`/admin/contestants/${id}`, data),
  deleteContestant: (id) => api.delete(`/admin/contestants/${id}`),

  // Judges
  getJudges: () => api.get('/admin/judges'),
  getJudge: (id) => api.get(`/admin/judges/${id}`),
  createJudge: (data) => api.post('/admin/judges', data),
  updateJudge: (id, data) => api.put(`/admin/judges/${id}`, data),
  deleteJudge: (id) => api.delete(`/admin/judges/${id}`),
  regenerateAccessKey: (id) => api.post(`/admin/judges/${id}/regenerate-key`, {}),

  // Criteria
  getCriteria: () => api.get('/admin/criteria'),
  getCriterion: (id) => api.get(`/admin/criteria/${id}`),
  createCriteria: (data) => api.post('/admin/criteria', data),
  updateCriteria: (id, data) => api.put(`/admin/criteria/${id}`, data),
  deleteCriteria: (id) => api.delete(`/admin/criteria/${id}`),
  validateWeights: (roundId) => api.get(`/admin/rounds/${roundId}/validate-weights`),

  // Reports
  getTotalScores: (category = '') => {
    const qs = category && category !== 'All' ? `?category=${category}` : '';
    return api.get(`/admin/reports/total-scores${qs}`);
  },
  getJudgeScores: (judgeId = '', category = '') => {
    const params = new URLSearchParams();
    if (judgeId) params.append('judge_id', judgeId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/judge-scores${qs ? `?${qs}` : ''}`);
  },
  getCriteriaScores: (criteriaId = '', category = '') => {
    const params = new URLSearchParams();
    if (criteriaId) params.append('criteria_id', criteriaId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/criteria-scores${qs ? `?${qs}` : ''}`);
  },
  getRoundScores: (roundId = '', category = '') => {
    const params = new URLSearchParams();
    if (roundId) params.append('round_id', roundId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/round-scores${qs ? `?${qs}` : ''}`);
  },
  getCutScores: (cutId = '', category = '') => {
    const params = new URLSearchParams();
    if (cutId) params.append('cut_id', cutId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/cut-scores${qs ? `?${qs}` : ''}`);
  },

  // Rounds
  getRounds: () => api.get('/admin/rounds'),
  getRound: (id) => api.get(`/admin/rounds/${id}`),
  getRoundsByCut: (cutId) => api.get(`/admin/cuts/${cutId}/rounds`),
  createRound: (data) => api.post('/admin/rounds', data),
  updateRound: (id, data) => api.put(`/admin/rounds/${id}`, data),
  deleteRound: (id) => api.delete(`/admin/rounds/${id}`),
  lockRound: (id) => api.post(`/admin/rounds/${id}/lock`, {}),
  unlockRound: (id) => api.post(`/admin/rounds/${id}/unlock`, {}),
  validateRoundWeights: (cutId) => api.get(`/admin/cuts/${cutId}/validate-weights`),

  // Cuts
  getCuts: () => api.get('/admin/cuts'),
  getCut: (id) => api.get(`/admin/cuts/${id}`),
  createCut: (data) => api.post('/admin/cuts', data),
  updateCut: (id, data) => api.put(`/admin/cuts/${id}`, data),
  deleteCut: (id) => api.delete(`/admin/cuts/${id}`),

  // Audit Logs
  getAuditLogs: () => api.get('/admin/audit-logs'),
  getAuditLogsByEntity: (entityType, entityId) =>
    api.get(`/admin/audit-logs/filter?entity_type=${entityType}&entity_id=${entityId}`),
  downloadAuditLogsPDF: (entityType = '', entityId = '') => {
    const params = new URLSearchParams();
    if (entityType) params.append('entity_type', entityType);
    if (entityId) params.append('entity_id', entityId);
    const qs = params.toString();
    return api.get(`/admin/audit-logs/pdf${qs ? `?${qs}` : ''}`, { responseType: 'blob' });
  },

  // PDF Reports
  downloadTotalScoresPDF: (category = '') => {
    const qs = category && category !== 'All' ? `?category=${category}` : '';
    return api.get(`/admin/reports/pdf/total-scores${qs}`, { responseType: 'blob' });
  },
  downloadRoundScoresPDF: (roundId = '', category = '') => {
    const params = new URLSearchParams();
    if (roundId) params.append('round_id', roundId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/pdf/round-scores${qs ? `?${qs}` : ''}`, { responseType: 'blob' });
  },
  downloadJudgeScoresPDF: (judgeId = '', category = '') => {
    const params = new URLSearchParams();
    if (judgeId) params.append('judge_id', judgeId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/pdf/judge-scores${qs ? `?${qs}` : ''}`, { responseType: 'blob' });
  },
  downloadCriteriaScoresPDF: (criteriaId = '', category = '') => {
    const params = new URLSearchParams();
    if (criteriaId) params.append('criteria_id', criteriaId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/pdf/criteria-scores${qs ? `?${qs}` : ''}`, { responseType: 'blob' });
  },
  downloadCutScoresPDF: (cutId = '', category = '') => {
    const params = new URLSearchParams();
    if (cutId) params.append('cut_id', cutId);
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/admin/reports/pdf/cut-scores${qs ? `?${qs}` : ''}`, { responseType: 'blob' });
  },
  downloadCrossTabPDF: (roundId = '') =>
    api.get(`/admin/reports/pdf/cross-tab${roundId ? `?round_id=${roundId}` : ''}`, { responseType: 'blob' }),

  // CSV Export
  downloadTotalScoresCSV: (category = '') => {
    const qs = category && category !== 'All' ? `?category=${category}` : '';
    return api.get(`/admin/reports/csv/total-scores${qs}`, { responseType: 'blob' });
  },
  downloadRoundScoresCSV: (roundId = '') =>
    api.get(`/admin/reports/csv/round-scores${roundId ? `?round_id=${roundId}` : ''}`, { responseType: 'blob' }),

  // Monitoring
  getAllScores: () => api.get('/admin/scores/all'),

  // Branding
  getAllBranding: () => api.get('/admin/branding'),
  getBranding: (id) => api.get(`/admin/branding/${id}`),
  createBranding: (data) => api.post('/admin/branding', data),
  // releaseRounds opens rounds limited to a removed division to every division, instead of refusing.
  updateBranding: (id, data, { releaseRounds = false } = {}) => api.put(`/admin/branding/${id}${releaseRounds ? '?release_rounds=1' : ''}`, data),
  deleteBranding: (id) => api.delete(`/admin/branding/${id}`),
  activateBranding: (id) => api.post(`/admin/branding/${id}/activate`, {}),
  getActiveBranding: () => publicApi.get('/branding/active'),

  // Score Sheets
  downloadBlankScoreSheet: (params) =>
    api.get(`/admin/scoresheets/blank?${params}`, { responseType: 'blob' }),
  downloadFilledScoreSheet: (judgeId) =>
    api.get(`/admin/scoresheets/filled?judge_id=${judgeId}`, { responseType: 'blob' }),

  // Tie-break rules
  getTieBreak: () => api.get('/admin/settings/tiebreak'),
  updateTieBreak: (rules) => api.put('/admin/settings/tiebreak', { rules }),

  // Projector and public results
  getProjector: () => api.get('/admin/projector'),
  updateProjector: (state) => api.put('/admin/projector', state),

  // Special awards
  getAwards: () => api.get('/admin/awards'),
  getAwardResults: () => api.get('/admin/awards/results'),
  createAward: (data) => api.post('/admin/awards', data),
  updateAward: (id, data) => api.put(`/admin/awards/${id}`, data),
  deleteAward: (id) => api.delete(`/admin/awards/${id}`),

  // Backup, restore and starting a new event
  downloadBackup: () => api.get('/admin/backup', { responseType: 'blob', timeout: 5 * 60 * 1000 }),
  restoreBackup: (file) =>
    api.post('/admin/restore', file, { headers: { 'Content-Type': 'application/json' }, timeout: 5 * 60 * 1000 }),
  resetEvent: (scope) => api.post('/admin/reset', { scope }),
};

// ── Public API (no auth needed) ───────────────────────────────────────────
export const publicAPI = {
  getActiveBranding: () => publicApi.get('/branding/active'),
  // Only what the organizer allows on the projector: nothing while hidden, revealed places in a reveal.
  getResults: () => publicApi.get('/public/results'),
};

// ── Judge API ─────────────────────────────────────────────────────────────
// Keys travel in a header, never in the URL, where they would end up in server and proxy logs.
export const judgeAPI = {
  verifyAccessKey: (accessKey) => api.get('/judges/verify', { headers: { 'X-Access-Key': accessKey } }),
  logout: (accessKey) => api.post('/judges/logout', null, { headers: { 'X-Access-Key': accessKey } }),

  getContestants: (accessKey, category = '') => {
    const params = new URLSearchParams();
    if (category && category !== 'All') params.append('category', category);
    const qs = params.toString();
    return api.get(`/judge/contestants${qs ? `?${qs}` : ''}`, {
      headers: { 'X-Access-Key': accessKey },
    });
  },
  getCriteria: (accessKey) =>
    api.get('/judge/criteria', { headers: { 'X-Access-Key': accessKey } }),
  getRounds: (accessKey) =>
    api.get('/judge/rounds', { headers: { 'X-Access-Key': accessKey } }),
  getScores: (accessKey) =>
    api.get('/judge/scores', { headers: { 'X-Access-Key': accessKey } }),
  submitScore: (accessKey, data) =>
    api.post('/judge/scores', data, { headers: { 'X-Access-Key': accessKey } }),
  updateScore: (accessKey, id, data) =>
    api.put(`/judge/scores/${id}`, data, { headers: { 'X-Access-Key': accessKey } }),
};

export default api;
