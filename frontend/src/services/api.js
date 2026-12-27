import axios from 'axios'

const TOKEN_KEY = 'digilaw_access_token'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000',
  timeout: 60000,
})

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export function extractErrorMessage(error, fallback = 'Something went wrong.') {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((item) => item?.msg || JSON.stringify(item)).join(', ')
  }
  if (error?.message) return error.message
  return fallback
}

api.interceptors.request.use((config) => {
  const token = getAuthToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export const healthApi = {
  check: () => api.get('/api/health').then((res) => res.data),
}

export const authApi = {
  login: (username, password) =>
    api.post('/api/auth/login', { username, password }).then((res) => res.data),
  register: ({ username, email, password }) =>
    api.post('/api/auth/register', { username, email, password }).then((res) => res.data),
  me: () => api.get('/api/auth/me').then((res) => res.data),
  updateProfile: (values) => api.patch('/api/auth/me', values).then((res) => res.data),
  changePassword: (values) => api.post('/api/auth/change-password', values).then((res) => res.data),
}

export const casesApi = {
  list: () => api.get('/api/cases').then((res) => res.data),
  get: (caseId) => api.get(`/api/cases/${caseId}`).then((res) => res.data),
  create: ({ title, description, legal_domain }) =>
    api.post('/api/cases', { title, description, legal_domain }).then((res) => res.data),
  getDocuments: (caseId) =>
    api.get(`/api/cases/${caseId}/documents`).then((res) => res.data),
  getEvidence: (caseId) =>
    api.get(`/api/cases/${caseId}/evidence`).then((res) => res.data),
  getLegalRelevance: (caseId) =>
    api.get(`/api/cases/${caseId}/legal-relevance`).then((res) => res.data),
  analyzeLegalRelevance: (caseId) =>
    api.post(`/api/cases/${caseId}/analyze-legal-relevance`).then((res) => res.data),
  getMissingDocuments: (caseId) =>
    api.get(`/api/cases/${caseId}/missing-documents`).then((res) => res.data),
  detectMissingDocuments: (caseId) =>
    api.post(`/api/cases/${caseId}/detect-missing-documents`).then((res) => res.data),
  getSimilarCases: (caseId) =>
    api.get(`/api/cases/${caseId}/similar-cases`).then((res) => res.data),
  generateSimilarCases: (caseId) =>
    api.post(`/api/cases/${caseId}/similar-cases`).then((res) => res.data),
  getActionPlan: (caseId) =>
    api.get(`/api/cases/${caseId}/action-plan`).then((res) => res.data),
  generateActionPlan: (caseId) =>
    api.post(`/api/cases/${caseId}/generate-action-plan`).then((res) => res.data),
  runPipeline: (caseId) =>
    api.post(`/api/cases/${caseId}/run-pipeline`, null, { timeout: 300000 }).then((res) => res.data),
}

export const documentsApi = {
  upload: (caseId, file) => {
    const formData = new FormData()
    formData.append('case_id', String(caseId))
    formData.append('file', file)
    return api
      .post('/api/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((res) => res.data)
  },
  extract: (documentId) =>
    api.post(`/api/documents/${documentId}/extract`).then((res) => res.data),
  analyzeEvidence: (documentId) =>
    api.post(`/api/documents/${documentId}/analyze-evidence`).then((res) => res.data),
}

export const askApi = {
  ask: (question, caseId, conversationHistory = []) =>
    api.post('/api/ask', {
      question,
      case_id: caseId ?? null,
      conversation_history: conversationHistory,
    }, { timeout: 100000 }).then((res) => res.data),
}

