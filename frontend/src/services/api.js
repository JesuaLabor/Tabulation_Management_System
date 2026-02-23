import axios from 'axios';

// Use relative path for API calls - nginx will proxy to backend
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8081/api';


const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Admin API
export const adminAPI = {
  // Verify admin key
  verifyAdminKey: (adminKey) => api.get('/admin/verify', {
    headers: { Authorization: `Bearer ${adminKey}` }
  }),

  // Contestants
  getContestants: (search = '') => api.get(`/admin/contestants${search ? `?search=${search}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getContestant: (id) => api.get(`/admin/contestants/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  createContestant: (data) => api.post('/admin/contestants', data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  updateContestant: (id, data) => api.put(`/admin/contestants/${id}`, data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  deleteContestant: (id) => api.delete(`/admin/contestants/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),

  // Judges
  getJudges: () => api.get('/admin/judges', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getJudge: (id) => api.get(`/admin/judges/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  createJudge: (data) => api.post('/admin/judges', data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  updateJudge: (id, data) => api.put(`/admin/judges/${id}`, data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  deleteJudge: (id) => api.delete(`/admin/judges/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  regenerateAccessKey: (id) => api.post(`/admin/judges/${id}/regenerate-key`, {}, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),

  // Criteria
  getCriteria: () => api.get('/admin/criteria', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getCriterion: (id) => api.get(`/admin/criteria/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  createCriteria: (data) => api.post('/admin/criteria', data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  updateCriteria: (id, data) => api.put(`/admin/criteria/${id}`, data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  deleteCriteria: (id) => api.delete(`/admin/criteria/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  validateWeights: (roundId) => api.get(`/admin/rounds/${roundId}/validate-weights`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),

  // Reports
  getTotalScores: () => api.get('/admin/reports/total-scores', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getJudgeScores: (judgeId = '') => api.get(`/admin/reports/judge-scores${judgeId ? `?judge_id=${judgeId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getCriteriaScores: (criteriaId = '') => api.get(`/admin/reports/criteria-scores${criteriaId ? `?criteria_id=${criteriaId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getRoundScores: (roundId = '') => api.get(`/admin/reports/round-scores${roundId ? `?round_id=${roundId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getCutScores: (cutId = '') => api.get(`/admin/reports/cut-scores${cutId ? `?cut_id=${cutId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),

  // Rounds
  getRounds: () => api.get('/admin/rounds', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getRound: (id) => api.get(`/admin/rounds/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getRoundsByCut: (cutId) => api.get(`/admin/cuts/${cutId}/rounds`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  createRound: (data) => api.post('/admin/rounds', data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  updateRound: (id, data) => api.put(`/admin/rounds/${id}`, data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  deleteRound: (id) => api.delete(`/admin/rounds/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  validateRoundWeights: (cutId) => api.get(`/admin/cuts/${cutId}/validate-weights`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),

  // Cuts
  getCuts: () => api.get('/admin/cuts', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getCut: (id) => api.get(`/admin/cuts/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  createCut: (data) => api.post('/admin/cuts', data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  updateCut: (id, data) => api.put(`/admin/cuts/${id}`, data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  deleteCut: (id) => api.delete(`/admin/cuts/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),


  // Audit Logs
  getAuditLogs: () => api.get('/admin/audit-logs', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getAuditLogsByEntity: (entityType, entityId) => api.get(`/admin/audit-logs/filter?entity_type=${entityType}&entity_id=${entityId}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  downloadAuditLogsPDF: (entityType = '', entityId = '') => {
    let url = '/admin/audit-logs/pdf';
    const params = new URLSearchParams();
    if (entityType) params.append('entity_type', entityType);
    if (entityId) params.append('entity_id', entityId);
    const queryString = params.toString();
    if (queryString) url += `?${queryString}`;

    return api.get(url, {
      headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
      responseType: 'blob'
    });
  },

  // PDF Reports
  downloadTotalScoresPDF: () => api.get('/admin/reports/pdf/total-scores', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
  downloadRoundScoresPDF: (roundId = '') => api.get(`/admin/reports/pdf/round-scores${roundId ? `?round_id=${roundId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
  downloadJudgeScoresPDF: (judgeId = '') => api.get(`/admin/reports/pdf/judge-scores${judgeId ? `?judge_id=${judgeId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
  downloadCriteriaScoresPDF: (criteriaId = '') => api.get(`/admin/reports/pdf/criteria-scores${criteriaId ? `?criteria_id=${criteriaId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
  downloadCutScoresPDF: (cutId = '') => api.get(`/admin/reports/pdf/cut-scores${cutId ? `?cut_id=${cutId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
  downloadCrossTabPDF: (roundId = '') => api.get(`/admin/reports/pdf/cross-tab${roundId ? `?round_id=${roundId}` : ''}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),

  // Monitoring (Chief Adjudicator)
  getAllScores: () => api.get('/admin/scores/all', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),

  // Branding
  getAllBranding: () => api.get('/admin/branding', {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getBranding: (id) => api.get(`/admin/branding/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  createBranding: (data) => api.post('/admin/branding', data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  updateBranding: (id, data) => api.put(`/admin/branding/${id}`, data, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  deleteBranding: (id) => api.delete(`/admin/branding/${id}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  activateBranding: (id) => api.post(`/admin/branding/${id}/activate`, {}, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` }
  }),
  getActiveBranding: () => api.get('/branding/active'),

  // Score Sheets
  downloadBlankScoreSheet: (params) => api.get(`/admin/scoresheets/blank?${params}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
  downloadFilledScoreSheet: (judgeId) => api.get(`/admin/scoresheets/filled?judge_id=${judgeId}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('adminKey')}` },
    responseType: 'blob'
  }),
};

// Judge API
export const judgeAPI = {
  verifyAccessKey: (accessKey) => api.get(`/judges/verify?access_key=${accessKey}`),
  logout: (accessKey) => api.post(`/judges/logout?access_key=${accessKey}`),

  getContestants: (accessKey, cutId = null) => {
    const url = cutId ? `/judge/contestants?cut_id=${cutId}` : '/judge/contestants';
    return api.get(url, {
      headers: { 'X-Access-Key': accessKey }
    });
  },

  getCriteria: (accessKey) => api.get('/judge/criteria', {
    headers: { 'X-Access-Key': accessKey }
  }),

  getRounds: (accessKey) => api.get('/judge/rounds', {
    headers: { 'X-Access-Key': accessKey }
  }),

  getScores: (accessKey) => api.get('/judge/scores', {
    headers: { 'X-Access-Key': accessKey }
  }),

  submitScore: (accessKey, data) => api.post('/judge/scores', data, {
    headers: { 'X-Access-Key': accessKey }
  }),

  updateScore: (accessKey, id, data) => api.put(`/judge/scores/${id}`, data, {
    headers: { 'X-Access-Key': accessKey }
  }),
};

export default api;
