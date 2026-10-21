import axios from 'axios';

const API_URL = import.meta.env?.VITE_API_URL ?? '/api';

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

// ── Request interceptor: attach admin token to every request
api.interceptors.request.use((config) => {
  if (config.headers['X-Access-Key']) return config; // judge calls skip this
  const token = localStorage.getItem('adminToken') || localStorage.getItem('adminKey');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ── Response interceptor: handle token expiry
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && localStorage.getItem('adminToken')) {
      localStorage.removeItem('adminToken');
      window.dispatchEvent(new Event('session-expired'));
    }
    return Promise.reject(error);
  }
);

// ── Admin auth helpers ────────────────────────────────────────────────────
export const adminAuth = {
  login: async (key) => {
    try {
      const res = await publicApi.post('/admin/login', { admin_key: key });
      if (res.data?.token) {
        localStorage.setItem('adminToken', res.data.token);
        return res;
      }
    } catch {
      // JWT endpoint not available — fall back to static key
    }
    const res = await publicApi.get('/admin/verify', {
      headers: { Authorization: `Bearer ${key}` },
    });
    localStorage.setItem('adminKey', key);
    return res;
  },
  logout: () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminKey');
  },
  isAuthenticated: () =>
    !!(localStorage.getItem('adminToken') || localStorage.getItem('adminKey')),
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
  updateBranding: (id, data) => api.put(`/admin/branding/${id}`, data),
  deleteBranding: (id) => api.delete(`/admin/branding/${id}`),
  activateBranding: (id) => api.post(`/admin/branding/${id}/activate`, {}),
  getActiveBranding: () => publicApi.get('/branding/active'),

  // Score Sheets
  downloadBlankScoreSheet: (params) =>
    api.get(`/admin/scoresheets/blank?${params}`, { responseType: 'blob' }),
  downloadFilledScoreSheet: (judgeId) =>
    api.get(`/admin/scoresheets/filled?judge_id=${judgeId}`, { responseType: 'blob' }),
};

// ── Public API (no auth needed) ───────────────────────────────────────────
export const publicAPI = {
  getActiveBranding: () => publicApi.get('/branding/active'),
  getResults: () => publicApi.get('/results'),
};

// ── Judge API ─────────────────────────────────────────────────────────────
export const judgeAPI = {
  verifyAccessKey: (accessKey) => api.get(`/judges/verify?access_key=${accessKey}`),
  logout: (accessKey) => api.post(`/judges/logout?access_key=${accessKey}`),

  getContestants: (accessKey, cutId = null, category = '') => {
    const params = new URLSearchParams();
    if (cutId) params.append('cut_id', cutId);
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
