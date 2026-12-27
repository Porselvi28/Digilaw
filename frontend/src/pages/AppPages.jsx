import { motion } from 'framer-motion'
import {
  AlertTriangle, ArrowRight, Bell, BookOpen, Brain, BriefcaseBusiness,
  Check, CheckCircle2, ChevronRight, CircleAlert, Download,
  FilePlus2, FileText, Filter, FolderOpen,
  Grid2X2, LayoutList, ListChecks, MapPin, MoreHorizontal,
  Paperclip, Play, Plus, RefreshCw, Save, Scale, Send, Settings2, ShieldCheck, SlidersHorizontal,
  Sparkles, Upload, UserRound,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/auth'
import { useDemoData } from '../context/demo'
import { askApi, authApi, casesApi, documentsApi, extractErrorMessage } from '../services/api'
import { getAppSettings, notifyIfEnabled, saveAppSettings } from '../services/settings'
import {
  Badge, Button, Disclaimer, EmptyState, GlassCard, Modal, PageIntro,
  ProgressBar, ProgressRing, SearchInput, SectionLabel,
} from '../components/ui'

function formatDate(isoString) {
  if (!isoString) return 'Recently'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return String(isoString)
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function docTone(doc) {
  if (doc.extraction_status === 'completed') return 'success'
  if (doc.extraction_status === 'failed') return 'danger'
  return 'info'
}

function docStatusLabel(doc) {
  if (doc.extraction_status === 'completed') return 'Extracted'
  if (doc.extraction_status === 'failed') return 'Extraction failed'
  if (doc.extraction_status === 'no_text') return 'No text'
  return doc.status || 'Uploaded'
}

function Page({ children, className = '' }) {
  return (
    <motion.div
      className={'app-page ' + className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      {children}
    </motion.div>
  )
}

function CaseStatus({ caseItem }) {
  return <Badge tone={caseItem.tone || 'info'}>{caseItem.status}</Badge>
}

function CaseCard({ caseItem, list = false }) {
  return (
    <motion.article
      className={'case-card ' + (list ? 'case-card-list' : '')}
      whileHover={{ y: -3 }}
      transition={{ duration: 0.18 }}
    >
      <div className="case-card-top">
        <span className="case-number">CASE #{caseItem.id}</span>
        <CaseStatus caseItem={caseItem} />
        <Link className="icon-button quiet-more" to={'/cases/' + caseItem.id} aria-label={'Open ' + caseItem.title}>
          <MoreHorizontal size={18} />
        </Link>
      </div>
      <div className="case-card-heading">
        <span className="case-icon"><BriefcaseBusiness size={19} /></span>
        <div>
          <h3>{caseItem.title}</h3>
          <p>{caseItem.category}</p>
        </div>
      </div>
      <div className="case-details">
        <span>Created {caseItem.createdAt}</span>
        <span>Updated {caseItem.updatedAt}</span>
      </div>
      <ProgressBar value={caseItem.progress || 35} label="Case progress" />
      <div className="case-card-footer">
        <span><Sparkles size={14} />{caseItem.nextAction}</span>
        <Link to={'/cases/' + caseItem.id}>Open case <ArrowRight size={15} /></Link>
      </div>
    </motion.article>
  )
}

function CurrentCase({ children }) {
  const { caseId } = useParams()
  const { cases, loading } = useDemoData()
  const activeCase = cases.find((item) => String(item.id) === String(caseId)) || cases[0]

  if (!activeCase) {
    return (
      <Page>
        <EmptyState
          title={loading ? 'Loading case...' : 'No case selected'}
          detail={loading ? 'Fetching your cases from the DigiLaw backend.' : 'Create a case first to access documents, evidence, and legal analysis.'}
          action={!loading ? <Link className="button button-primary" to="/cases">Go to My Cases <ArrowRight size={16} /></Link> : null}
          icon={BriefcaseBusiness}
        />
      </Page>
    )
  }

  return children(activeCase)
}

function CaseTabNav({ caseId, active }) {
  const tabs = [
    ['Overview', '/cases/' + caseId],
    ['Documents', '/cases/' + caseId + '/documents'],
    ['Evidence', '/cases/' + caseId + '/evidence'],
    ['Legal Analysis', '/cases/' + caseId + '/analysis'],
    ['Missing Documents', '/cases/' + caseId + '/missing-documents'],
    ['Similar Cases', '/cases/' + caseId + '/similar-cases'],
    ['Action Plan', '/cases/' + caseId + '/action-plan'],
  ]
  return (
    <nav className="case-tab-nav" aria-label="Case navigation">
      {tabs.map(([label, to]) => (
        <Link key={label} to={to} className={active === label ? 'case-tab-active' : ''}>
          {label}
        </Link>
      ))}
    </nav>
  )
}

function WorkspacePageHeader({ active, title, description, children }) {
  return (
    <CurrentCase>
      {(activeCase) => (
        <>
          <div className="case-page-head">
            <div>
              <Link className="back-link" to={'/cases/' + activeCase.id}>CASE #{activeCase.id}</Link>
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
            {children}
          </div>
          <CaseTabNav caseId={activeCase.id} active={active} />
        </>
      )}
    </CurrentCase>
  )
}

export function Dashboard() {
  const { user } = useAuth()
  const { cases, loading, backendOnline } = useDemoData()
  const [createOpen, setCreateOpen] = useState(false)
  const [summary, setSummary] = useState({ documents: [], evidence: [], relevance: [], actionPlan: [] })

  const current = cases[0]

  useEffect(() => {
    let active = true
    if (!current) {
      setSummary({ documents: [], evidence: [], relevance: [], actionPlan: [] })
      return undefined
    }

    Promise.allSettled([
      casesApi.getDocuments(current.id),
      casesApi.getEvidence(current.id),
      casesApi.getLegalRelevance(current.id),
      casesApi.getActionPlan(current.id),
    ]).then(([docsRes, evRes, relRes, planRes]) => {
      if (!active) return
      setSummary({
        documents: docsRes.status === 'fulfilled' ? docsRes.value : [],
        evidence: evRes.status === 'fulfilled' ? evRes.value : [],
        relevance: relRes.status === 'fulfilled' ? relRes.value : [],
        actionPlan: planRes.status === 'fulfilled' ? planRes.value : [],
      })
    })

    return () => {
      active = false
    }
  }, [current])

  const metrics = [
    { label: 'Active Cases', value: String(cases.length).padStart(2, '0'), detail: 'Stored in backend', icon: BriefcaseBusiness, tone: 'purple' },
    { label: 'Documents', value: String(summary.documents.length).padStart(2, '0'), detail: current ? `In Case #${current.id}` : 'No active case', icon: FileText, tone: 'info' },
    { label: 'Evidence Items', value: String(summary.evidence.length).padStart(2, '0'), detail: 'Extracted analyses', icon: ShieldCheck, tone: 'success' },
    { label: 'Action Steps', value: String(summary.actionPlan.length).padStart(2, '0'), detail: 'Generated guidance', icon: ListChecks, tone: 'warning' },
  ]

  const extractedDocs = summary.documents.filter((d) => d.extraction_status === 'completed').length
  const docCompleteness = summary.documents.length ? Math.round((extractedDocs / summary.documents.length) * 100) : 0
  const avgRelevance = summary.relevance.length
    ? Math.round(
        (summary.relevance.reduce((acc, item) => acc + (item.relevance_score || 5), 0) /
          summary.relevance.length) *
          10,
      )
    : 0

  return (
    <Page>
      <PageIntro
        eyebrow="YOUR LEGAL INTELLIGENCE"
        title={`Welcome, ${user?.name || 'Counsel'}.`}
        description="Your live DigiLaw legal intelligence workspace."
        action={
          <span className="system-ready intro-ready">
            <i /> {backendOnline ? 'Backend connected' : 'Backend offline'}
          </span>
        }
      />

      <section className="metrics-grid">
        {metrics.map((metric, index) => {
          const Icon = metric.icon
          return (
            <motion.div
              className={'metric-card metric-' + metric.tone}
              key={metric.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <span className="metric-icon"><Icon size={19} /></span>
              <div>
                <small>{metric.label}</small>
                <strong>{metric.value}</strong>
                <p>{metric.detail}</p>
              </div>
            </motion.div>
          )
        })}
      </section>

      {!current ? (
        <EmptyState
          title={loading ? 'Loading your cases...' : 'No cases yet'}
          detail={loading ? 'Connecting to the DigiLaw backend...' : 'Create your first legal case to upload documents and run AI evidence and legal relevance analysis.'}
          action={!loading ? <Button icon={Plus} onClick={() => setCreateOpen(true)}>Create your first case</Button> : null}
          icon={BriefcaseBusiness}
        />
      ) : (
        <>
          <section className="dashboard-grid">
            <GlassCard className="intelligence-overview">
              <div className="panel-head">
                <div>
                  <SectionLabel icon={Sparkles}>CASE INTELLIGENCE OVERVIEW</SectionLabel>
                  <h2>{current.title}</h2>
                  <p>CASE #{current.id} · {current.category}</p>
                </div>
                <CaseStatus caseItem={current} />
              </div>
              <div className="overview-content">
                <div className="overview-progress">
                  <ProgressRing value={current.progress} label="case ready" size="large" />
                  <div>
                    <h3>{current.description.slice(0, 120)}{current.description.length > 120 ? '...' : ''}</h3>
                    <p>Upload documents, extract text, and run the AI pipeline inside this case workspace.</p>
                    <Link className="button button-primary" to={'/cases/' + current.id}>
                      Open workspace <ArrowRight size={16} />
                    </Link>
                  </div>
                </div>
                <div className="overview-stats">
                  <span><small>DOCUMENTS</small><strong>{summary.documents.length}</strong><i className="status-positive">{extractedDocs} extracted</i></span>
                  <span><small>EVIDENCE ANALYSES</small><strong>{summary.evidence.length}</strong><i className="status-warning">structured facts</i></span>
                  <span><small>LEGAL REFERENCES</small><strong>{summary.relevance.length}</strong><i>matched items</i></span>
                </div>
              </div>
            </GlassCard>

            <GlassCard className="insights-panel">
              <div className="panel-head">
                <div>
                  <SectionLabel icon={Brain}>AI LEGAL INSIGHTS</SectionLabel>
                  <h2>Case signals</h2>
                </div>
                <Badge tone="purple">Live API</Badge>
              </div>
              <div className="insight-rings">
                <ProgressRing value={avgRelevance} label="Legal relevance" />
                <ProgressRing value={summary.evidence.length ? 80 : 0} label="Evidence analyzed" />
                <ProgressRing value={docCompleteness} label="Docs extracted" />
                <ProgressRing value={summary.actionPlan.length ? 100 : 0} label="Action plan" />
              </div>
              <Disclaimer compact />
            </GlassCard>
          </section>

          <section className="dashboard-bottom">
            <GlassCard className="recent-documents">
              <div className="panel-head">
                <div>
                  <SectionLabel icon={FileText}>RECENT DOCUMENTS</SectionLabel>
                  <h2>Uploaded case files</h2>
                </div>
                <Link className="small-link" to={'/cases/' + current.id + '/documents'}>
                  View all <ArrowRight size={15} />
                </Link>
              </div>
              {summary.documents.length ? (
                <div className="document-list">
                  {summary.documents.slice(0, 4).map((doc) => (
                    <div className="document-list-item" key={doc.id}>
                      <span className="doc-icon"><FileText size={18} /></span>
                      <div>
                        <strong>{doc.original_filename}</strong>
                        <small>{doc.file_type.toUpperCase()} · {formatBytes(doc.file_size)}</small>
                      </div>
                      <Badge tone={docTone(doc)}>{docStatusLabel(doc)}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="short-panel-text">No documents uploaded for this case yet.</p>
              )}
            </GlassCard>

            <GlassCard className="reference-panel">
              <div className="panel-head">
                <div>
                  <SectionLabel icon={BookOpen}>LEGAL REFERENCES</SectionLabel>
                  <h2>Relevant material for review</h2>
                </div>
                <Link className="small-link" to={'/cases/' + current.id + '/analysis'}>
                  Explore <ArrowRight size={15} />
                </Link>
              </div>
              {summary.relevance.length ? (
                <div className="reference-list">
                  {summary.relevance.slice(0, 2).map((ref) => (
                    <article key={ref.id}>
                      <span className="reference-dot dot-info" />
                      <div>
                        <small>SCORE {ref.relevance_score ?? 'N/A'}/10</small>
                        <h3>{ref.legal_source || 'Legal Reference'}</h3>
                        <p>{ref.fact_reference}</p>
                      </div>
                      <ChevronRight size={18} />
                    </article>
                  ))}
                </div>
              ) : (
                <p className="short-panel-text">Run legal relevance analysis in the case workspace to surface relevant statutory or case-law references.</p>
              )}
              <Disclaimer compact />
            </GlassCard>
          </section>
        </>
      )}
      <CreateCaseModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </Page>
  )
}

function CreateCaseModal({ open, onClose }) {
  const { createCase } = useDemoData()
  const [values, setValues] = useState({ title: '', type: 'Property', description: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function submit(event) {
    event.preventDefault()
    if (!values.title.trim() || !values.description.trim()) return
    setError('')
    setSubmitting(true)
    try {
      const newCase = await createCase(values)
      setValues({ title: '', type: 'Property', description: '' })
      onClose()
      navigate('/cases/' + newCase.id)
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to create case.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create a new case">
      <p className="modal-subtitle">This saves the case directly to your DigiLaw backend database.</p>
      <form className="case-form" onSubmit={submit}>
        <label className="form-field">
          <span>Case title</span>
          <input
            value={values.title}
            onChange={(event) => setValues({ ...values, title: event.target.value })}
            placeholder="e.g. Property ownership review"
            required
          />
        </label>
        <label className="form-field">
          <span>Legal domain</span>
          <select value={values.type} onChange={(event) => setValues({ ...values, type: event.target.value })}>
            {['Property', 'Consumer', 'Employment', 'Education / Ragging', 'Family', 'Cyber / Online', 'Criminal', 'Other'].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>Description</span>
          <textarea
            value={values.description}
            onChange={(event) => setValues({ ...values, description: event.target.value })}
            placeholder="Briefly describe the facts, parties, and legal question."
            required
          />
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" icon={ArrowRight} disabled={submitting}>
            {submitting ? 'Creating...' : 'Create case'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function Cases() {
  const { cases, loading, error } = useDemoData()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [view, setView] = useState('grid')
  const [createOpen, setCreateOpen] = useState(false)

  const filtered = cases.filter(
    (item) =>
      (filter === 'All' || item.status.includes(filter) || item.tone === filter.toLowerCase()) &&
      (item.title + item.category + item.id).toLowerCase().includes(query.toLowerCase()),
  )
  const filters = ['All', 'Active', 'Analysis Ready', 'Action Required']

  return (
    <Page>
      <PageIntro
        eyebrow="CASE MANAGEMENT"
        title="My Cases"
        description="Manage and analyze your legal matters."
        action={<Button icon={Plus} onClick={() => setCreateOpen(true)}>Create new case</Button>}
      />
      <div className="case-controls">
        <SearchInput value={query} onChange={setQuery} placeholder="Search cases, types, or case number" />
        <div className="filter-pills" role="group" aria-label="Filter cases">
          {filters.map((item) => (
            <button key={item} className={filter === item ? 'pill-active' : ''} onClick={() => setFilter(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="view-toggle">
          <button className={view === 'grid' ? 'toggle-active' : ''} onClick={() => setView('grid')} aria-label="Grid view">
            <Grid2X2 size={17} />
          </button>
          <button className={view === 'list' ? 'toggle-active' : ''} onClick={() => setView('list')} aria-label="List view">
            <LayoutList size={17} />
          </button>
        </div>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {filtered.length ? (
        <div className={'cases-layout cases-' + view}>
          {filtered.map((caseItem) => (
            <CaseCard key={caseItem.id} caseItem={caseItem} list={view === 'list'} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={loading ? 'Loading cases...' : 'No cases found'}
          detail={loading ? 'Fetching your cases from the backend.' : 'Create a new case to upload documents and run AI legal analysis.'}
          action={!loading ? <Button icon={Plus} onClick={() => setCreateOpen(true)}>Create your first case</Button> : null}
          icon={FolderOpen}
        />
      )}
      <CreateCaseModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </Page>
  )
}

export function CaseWorkspace() {
  return (
    <CurrentCase>
      {(activeCase) => <CaseWorkspaceContent activeCase={activeCase} />}
    </CurrentCase>
  )
}

function CaseWorkspaceContent({ activeCase }) {
  const [docs, setDocs] = useState([])
  const [evidence, setEvidence] = useState([])
  const [relevance, setRelevance] = useState([])
  const [pipelineResult, setPipelineResult] = useState(null)
  const [runningPipeline, setRunningPipeline] = useState(false)
  const [error, setError] = useState('')

  const loadOverview = useCallback(async () => {
    const [docsRes, evRes, relRes] = await Promise.allSettled([
      casesApi.getDocuments(activeCase.id),
      casesApi.getEvidence(activeCase.id),
      casesApi.getLegalRelevance(activeCase.id),
    ])
    if (docsRes.status === 'fulfilled') setDocs(docsRes.value)
    if (evRes.status === 'fulfilled') setEvidence(evRes.value)
    if (relRes.status === 'fulfilled') setRelevance(relRes.value)
  }, [activeCase.id])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  async function handleRunPipeline() {
    setError('')
    setRunningPipeline(true)
    try {
      const result = await casesApi.runPipeline(activeCase.id)
      setPipelineResult(result)
      await loadOverview()
      notifyIfEnabled('caseAnalysis', 'AI pipeline finished', `Pipeline status: ${result.overall_status || 'unknown'}. Open the case overview to review each stage.`)
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to run analysis pipeline.'))
    } finally {
      setRunningPipeline(false)
    }
  }

  const extractedCount = docs.filter((d) => d.extraction_status === 'completed').length
  const docPct = docs.length ? Math.round((extractedCount / docs.length) * 100) : 0
  const evPct = docs.length ? Math.round((evidence.length / docs.length) * 100) : 0
  const relPct = relevance.length ? 100 : 0
  const overallPct = Math.round((docPct + evPct + relPct) / 3)

  return (
    <Page className="case-workspace-page">
      <div className="case-workspace-head">
        <div>
          <Link className="back-link" to="/cases">My cases</Link>
          <SectionLabel icon={BriefcaseBusiness}>CASE #{activeCase.id}</SectionLabel>
          <h1>{activeCase.title}</h1>
          <p>{activeCase.category} · <MapPin size={14} /> {activeCase.jurisdiction}</p>
        </div>
        <div className="workspace-head-actions">
          <CaseStatus caseItem={activeCase} />
          <Button icon={Play} onClick={handleRunPipeline} disabled={runningPipeline}>
            {runningPipeline ? 'Running pipeline...' : 'Run full AI pipeline'}
          </Button>
        </div>
      </div>

      <CaseTabNav caseId={activeCase.id} active="Overview" />

      {error ? <p className="form-error">{error}</p> : null}

      {pipelineResult ? (
        <GlassCard style={{ marginBottom: '1rem' }}>
          <div className="panel-head">
            <div>
              <SectionLabel icon={Sparkles}>PIPELINE EXECUTION RESULT</SectionLabel>
              <h2>Overall status: {pipelineResult.overall_status}</h2>
            </div>
            <Badge tone={pipelineResult.overall_status === 'completed' ? 'success' : pipelineResult.overall_status === 'failed' ? 'danger' : 'warning'}>
              {pipelineResult.overall_status}
            </Badge>
          </div>
          <div className="pipeline-result-grid">
            {[
              ['Document extraction', pipelineResult.document_extraction],
              ['Evidence analysis', pipelineResult.evidence_analysis],
              ['Legal relevance', pipelineResult.legal_relevance],
              ['Missing documents', pipelineResult.missing_documents],
              ['Similar cases', pipelineResult.similar_cases],
              ['Action plan', pipelineResult.action_plan],
            ].map(([label, step]) => (
              <article key={label}>
                <div><strong>{step?.status || 'unknown'}</strong><small>{label}</small></div>
                {step?.details ? <p>{step.details}</p> : null}
                {Number(step?.records_processed) > 0 ? <small>{step.records_processed} record(s) processed</small> : null}
              </article>
            ))}
          </div>
        </GlassCard>
      ) : null}

      <div className="workspace-overview">
        <GlassCard className="case-summary-card">
          <div className="case-summary-head">
            <div>
              <SectionLabel>CASE OVERVIEW</SectionLabel>
              <h2>Case intelligence at a glance</h2>
            </div>
            <span className="case-icon large"><BriefcaseBusiness size={22} /></span>
          </div>
          <p>{activeCase.description}</p>
          <dl className="case-meta-grid">
            <div><dt>LEGAL DOMAIN</dt><dd>{activeCase.category}</dd></div>
            <div><dt>STATUS</dt><dd>{activeCase.status}</dd></div>
            <div><dt>CREATED</dt><dd>{activeCase.createdAt}</dd></div>
            <div><dt>LAST UPDATED</dt><dd>{activeCase.updatedAt}</dd></div>
          </dl>
        </GlassCard>

        <GlassCard className="case-progress-card">
          <SectionLabel icon={Sparkles}>CASE PROGRESS</SectionLabel>
          <ProgressRing value={overallPct} label="pipeline ready" size="large" />
          <div>
            <ProgressBar value={docPct} label="Document extraction" />
            <ProgressBar value={evPct} label="Evidence analysis" />
            <ProgressBar value={relPct} label="Legal relevance" />
          </div>
        </GlassCard>

        <GlassCard className="next-step-card">
          <SectionLabel icon={ArrowRight}>NEXT RECOMMENDED STEP</SectionLabel>
          <h2>{docs.length ? 'Review documents & run analysis' : 'Upload supporting documents'}</h2>
          <p>Add PDF, DOCX, TXT, or image files, extract their text, and run the AI legal pipeline.</p>
          <Link className="button button-secondary" to={'/cases/' + activeCase.id + '/documents'}>
            Manage documents <ArrowRight size={16} />
          </Link>
        </GlassCard>
      </div>

      <div className="workspace-lower">
        <GlassCard>
          <div className="panel-head">
            <div>
              <SectionLabel icon={ShieldCheck}>EVIDENCE SUMMARY</SectionLabel>
              <h2>Structured evidence</h2>
            </div>
            <Link className="small-link" to={'/cases/' + activeCase.id + '/evidence'}>
              View evidence <ArrowRight size={15} />
            </Link>
          </div>
          <div className="mini-stat-row">
            <span><strong>{docs.length}</strong><small>Uploaded files</small></span>
            <span><strong>{extractedCount}</strong><small>Extracted</small></span>
            <span><strong>{evidence.length}</strong><small>Evidence analyses</small></span>
          </div>
        </GlassCard>

        <GlassCard>
          <div className="panel-head">
            <div>
              <SectionLabel icon={BookOpen}>LEGAL REFERENCES</SectionLabel>
              <h2>Context for review</h2>
            </div>
            <Badge tone="purple">AI-assisted</Badge>
          </div>
          <p className="short-panel-text">
            {relevance.length
              ? `${relevance.length} legal relevance matches recorded for this case.`
              : 'No legal relevance matches generated yet. Upload & extract documents, then run analysis.'}
          </p>
          <Disclaimer compact />
        </GlassCard>
      </div>
    </Page>
  )
}

export function DocumentsPage() {
  return (
    <CurrentCase>
      {(activeCase) => <DocumentsPageContent caseId={activeCase.id} />}
    </CurrentCase>
  )
}

function DocumentsPageContent({ caseId }) {
  const [caseDocuments, setCaseDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [busyDocId, setBusyDocId] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [analysisNotice, setAnalysisNotice] = useState('')
  const [previewDoc, setPreviewDoc] = useState(null)

  const loadDocuments = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await casesApi.getDocuments(caseId)
      setCaseDocuments(Array.isArray(list) ? list : [])
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load case documents.'))
    } finally {
      setLoading(false)
    }
  }, [caseId])

  useEffect(() => {
    loadDocuments()
  }, [loadDocuments])

  async function handleFileUpload(file) {
    if (!file) return
    setError('')
    setUploading(true)
    try {
      await documentsApi.upload(caseId, file)
      notifyIfEnabled('documentProcessing', 'Document uploaded', `${file.name} was added to your case.`)
      await loadDocuments()
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to upload file.'))
    } finally {
      setUploading(false)
    }
  }

  async function handleExtract(doc) {
    setError('')
    setBusyDocId(doc.id)
    try {
      const extracted = await documentsApi.extract(doc.id)
      if (extracted.extraction_status === 'completed') {
        notifyIfEnabled('documentProcessing', 'Text extraction complete', `${doc.original_filename} is ready to review.`)
      }
      await loadDocuments()
      if (extracted.extraction_status === 'failed' || extracted.extraction_status === 'no_text') {
        setError(extracted.extraction_error || 'No text could be extracted from this document.')
      }
      setPreviewDoc({
        title: doc.original_filename,
        text: extracted.extracted_text || 'No text extracted.',
      })
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to extract document text.'))
    } finally {
      setBusyDocId(null)
    }
  }

  async function handleAnalyzeEvidence(doc) {
    setError('')
    setAnalysisNotice('')
    setBusyDocId(doc.id)
    try {
      const result = await documentsApi.analyzeEvidence(doc.id)
      await loadDocuments()
      if (result.status === 'completed') {
        setAnalysisNotice('Evidence analysis completed. Open the Evidence tab to review the findings.')
        notifyIfEnabled('caseAnalysis', 'Evidence analysis complete', doc.original_filename + ' has new evidence findings.')
      } else {
        setError(result.error_message || `Evidence analysis ended with status: ${result.status || 'unknown'}.`)
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to analyze evidence.'))
    } finally {
      setBusyDocId(null)
    }
  }

  const filtered = caseDocuments.filter((item) =>
    item.original_filename.toLowerCase().includes(query.toLowerCase()),
  )

  return (
    <Page>
      <WorkspacePageHeader active="Documents" title="Documents" description="Upload and extract text from the documents supporting your case.">
        <Button icon={Upload} onClick={() => document.getElementById('document-input').click()} disabled={uploading}>
          {uploading ? 'Uploading...' : 'Upload document'}
        </Button>
      </WorkspacePageHeader>

      <input
        id="document-input"
        type="file"
        accept=".pdf,.docx,.txt,.jpg,.jpeg,.png"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          handleFileUpload(file)
        }}
      />

      <section className="document-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="Search documents" />
        <button className="filter-button" type="button" onClick={loadDocuments}>
          <Filter size={16} /> Refresh
        </button>
        <button className="filter-button" type="button" disabled>
          <SlidersHorizontal size={16} /> {filtered.length} files
        </button>
      </section>

      {error ? <p className="form-error">{error}</p> : null}
      {analysisNotice ? <p role="status" style={{ color: 'var(--success)', fontSize: '0.69rem', fontWeight: 700 }}>{analysisNotice}</p> : null}

      <div
        className={'upload-zone ' + (dragging ? 'upload-dragging' : '')}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          handleFileUpload(event.dataTransfer.files[0])
        }}
        onClick={() => document.getElementById('document-input').click()}
        role="button"
        tabIndex="0"
        onKeyDown={(event) => event.key === 'Enter' && document.getElementById('document-input').click()}
      >
        <span><Upload size={24} /></span>
        <div>
          <h3>{uploading ? 'Uploading to backend...' : 'Drop legal documents here'}</h3>
          <p>PDF, DOCX, TXT, JPG, PNG · up to 10 MB</p>
        </div>
        <Button variant="secondary" icon={FilePlus2} disabled={uploading}>
          {uploading ? 'Uploading...' : 'Choose file'}
        </Button>
      </div>

      <GlassCard className="document-table-card">
        <div className="document-table">
          {filtered.map((doc) => (
            <article key={doc.id}>
              <span className="doc-icon"><FileText size={19} /></span>
              <div className="document-name">
                <strong>{doc.original_filename}</strong>
                <small>{doc.file_type.toUpperCase()} · {formatBytes(doc.file_size)}</small>
                {doc.extraction_error ? <small className="field-error">{doc.extraction_error}</small> : null}
              </div>
              <span className="table-muted">{formatDate(doc.uploaded_at)}</span>
              <Badge tone={docTone(doc)}>{docStatusLabel(doc)}</Badge>
              <div className="table-actions">
                <Button
                  variant="secondary"
                  onClick={() => handleExtract(doc)}
                  disabled={busyDocId === doc.id}
                >
                  {busyDocId === doc.id ? 'Working...' : 'Extract'}
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => handleAnalyzeEvidence(doc)}
                  disabled={busyDocId === doc.id || doc.extraction_status !== 'completed'}
                >
                  Analyze
                </Button>
              </div>
            </article>
          ))}
        </div>
        {!filtered.length ? (
          <EmptyState
            title={loading ? 'Loading documents...' : 'No documents uploaded yet'}
            detail={loading ? 'Fetching files from the backend.' : 'Upload a PDF, DOCX, TXT, or image file to begin text extraction.'}
            icon={FileText}
          />
        ) : null}
      </GlassCard>

      <Modal open={Boolean(previewDoc)} onClose={() => setPreviewDoc(null)} title={previewDoc?.title || 'Extracted Text'} wide>
        <pre style={{ whiteSpace: 'pre-wrap', maxHeight: '60vh', overflowY: 'auto', fontSize: '0.85rem', lineHeight: 1.5 }}>
          {previewDoc?.text}
        </pre>
      </Modal>
      <Disclaimer />
    </Page>
  )
}

export function EvidencePage() {
  return (
    <CurrentCase>
      {(activeCase) => <EvidencePageContent caseId={activeCase.id} />}
    </CurrentCase>
  )
}

function EvidencePageContent({ caseId }) {
  const [evidenceRecords, setEvidenceRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    casesApi
      .getEvidence(caseId)
      .then((data) => {
        if (active) setEvidenceRecords(Array.isArray(data) ? data : [])
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to load evidence analyses.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [caseId])

  const completed = evidenceRecords.filter((e) => e.status === 'completed')
  const failed = evidenceRecords.filter((e) => e.status === 'failed')

  return (
    <Page>
      <WorkspacePageHeader active="Evidence" title="Evidence" description="Structured factual evidence extracted from your uploaded case documents.">
        <Link className="button button-primary" to={'/cases/' + caseId + '/documents'}>
          Manage documents <ArrowRight size={16} />
        </Link>
      </WorkspacePageHeader>

      {error ? <p className="form-error">{error}</p> : null}

      <section className="evidence-summary">
        <GlassCard>
          <span className="summary-icon purple"><ShieldCheck size={19} /></span>
          <div><small>ANALYSES</small><strong>{evidenceRecords.length}</strong><p>Document evidence records</p></div>
        </GlassCard>
        <GlassCard>
          <span className="summary-icon green"><CheckCircle2 size={19} /></span>
          <div><small>COMPLETED</small><strong>{completed.length}</strong><p>Facts extracted by AI</p></div>
        </GlassCard>
        <GlassCard>
          <span className="summary-icon gold"><AlertTriangle size={19} /></span>
          <div><small>FAILED / PENDING</small><strong>{failed.length}</strong><p>Check document status</p></div>
        </GlassCard>
      </section>

      <section className="evidence-layout">
        <div className="evidence-list">
          {evidenceRecords.length ? (
            evidenceRecords.map((item) => {
              const facts = item.facts || {}
              return (
                <GlassCard className="evidence-card" key={item.id}>
                  <div className="evidence-card-head">
                    <span className="evidence-id">EV #{item.id} · DOC #{item.document_id}</span>
                    <Badge tone={item.status === 'completed' ? 'success' : item.status === 'failed' ? 'danger' : 'info'}>
                      {item.status}
                    </Badge>
                  </div>
                  <div className="evidence-card-body">
                    <span className="evidence-icon"><ShieldCheck size={19} /></span>
                    <div>
                      <h3>{facts.document_type_purpose || `Evidence Analysis #${item.id}`}</h3>
                      <p>{item.error_message || 'Structured factual extraction from document.'}</p>
                    </div>
                  </div>
                  <dl>
                    <div><dt>PEOPLE / ROLES</dt><dd>{(facts.people_roles || []).join(', ') || 'None noted'}</dd></div>
                    <div><dt>DATES</dt><dd>{(facts.dates || []).join(', ') || 'None noted'}</dd></div>
                    <div><dt>CLAIMS / ALLEGATIONS</dt><dd>{(facts.claims_allegations || []).join('; ') || 'None noted'}</dd></div>
                    <div><dt>KEY EVENTS</dt><dd>{(facts.events || []).join('; ') || 'None noted'}</dd></div>
                  </dl>
                </GlassCard>
              )
            })
          ) : (
            <EmptyState
              title={loading ? 'Loading evidence...' : 'No evidence analyses yet'}
              detail={loading ? 'Fetching evidence from backend.' : 'Upload a document, extract its text, and click Analyze on the Documents tab.'}
              action={<Link className="button button-primary" to={'/cases/' + caseId + '/documents'}>Go to Documents <ArrowRight size={16} /></Link>}
              icon={ShieldCheck}
            />
          )}
        </div>

        <GlassCard className="evidence-side-note">
          <SectionLabel icon={Sparkles}>EVIDENCE REVIEW</SectionLabel>
          <h2>Keep the record verifiable.</h2>
          <p>Verify extracted people, dates, claims, and monetary amounts against the original documents.</p>
          <div className="evidence-checklist">
            <span><Check size={15} /> Identify the original source</span>
            <span><Check size={15} /> Confirm dates and names</span>
            <span><Check size={15} /> Note items requiring review</span>
          </div>
          <Disclaimer compact />
        </GlassCard>
      </section>
    </Page>
  )
}

export function AnalysisPage() {
  return (
    <CurrentCase>
      {(activeCase) => <AnalysisPageContent caseId={activeCase.id} />}
    </CurrentCase>
  )
}

function AnalysisPageContent({ caseId }) {
  const [docs, setDocs] = useState([])
  const [evidence, setEvidence] = useState([])
  const [relevance, setRelevance] = useState([])
  const [running, setRunning] = useState('')
  const [error, setError] = useState('')

  const loadAll = useCallback(async () => {
    const [dRes, eRes, rRes, mRes] = await Promise.allSettled([
      casesApi.getDocuments(caseId),
      casesApi.getEvidence(caseId),
      casesApi.getLegalRelevance(caseId),
    ])
    if (dRes.status === 'fulfilled') setDocs(dRes.value)
    if (eRes.status === 'fulfilled') setEvidence(eRes.value)
    if (rRes.status === 'fulfilled') setRelevance(rRes.value)
  }, [caseId])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  async function runRelevance() {
    setError('')
    setRunning('relevance')
    try {
      const res = await casesApi.analyzeLegalRelevance(caseId)
      setRelevance(res)
      notifyIfEnabled('caseAnalysis', 'Legal relevance analysis complete', 'The case analysis results are ready to review.')
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to analyze legal relevance.'))
    } finally {
      setRunning('')
    }
  }

  const extractedReady = docs.some((d) => d.extraction_status === 'completed')
  const evidenceReady = evidence.some((e) => e.status === 'completed')
  const stages = [
    { title: 'Document uploaded', detail: `${docs.length} file(s) uploaded`, state: docs.length ? 'complete' : 'upcoming' },
    { title: 'OCR / text extraction', detail: extractedReady ? 'Text extracted and stored' : 'Pending extraction', state: extractedReady ? 'complete' : 'upcoming' },
    { title: 'Evidence analysis', detail: evidenceReady ? `${evidence.length} evidence analysis record(s)` : 'Pending AI evidence extraction', state: evidenceReady ? 'complete' : 'upcoming' },
    { title: 'Legal relevance', detail: relevance.length ? `${relevance.length} legal match(es)` : 'Ready to score against knowledge base', state: relevance.length ? 'complete' : running === 'relevance' ? 'active' : 'upcoming' },
  ]

  return (
    <Page>
      <WorkspacePageHeader active="Legal Analysis" title="Legal Analysis" description="Review the facts extracted from your case and explore potential legal references.">
        <Button icon={Sparkles} onClick={runRelevance} disabled={Boolean(running)}>
          {running === 'relevance' ? 'Analyzing...' : 'Analyze legal relevance'}
        </Button>
      </WorkspacePageHeader>

      {error ? <p className="form-error">{error}</p> : null}

      <section className="analysis-layout">
        <GlassCard className="analysis-stages">
          <div className="panel-head">
            <div>
              <SectionLabel icon={Brain}>PROCESSING STAGES</SectionLabel>
              <h2>Analysis pipeline</h2>
            </div>
            {running ? <span className="processing-pulse"><i /> Processing</span> : null}
          </div>
          <ol>
            {stages.map((stage, index) => (
              <li key={stage.title} className={'stage-' + stage.state}>
                <span>{stage.state === 'complete' ? <Check size={15} /> : String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{stage.title}</h3>
                  <p>{stage.detail}</p>
                </div>
                {stage.state === 'active' ? <i className="stage-loader" /> : null}
              </li>
            ))}
          </ol>
        </GlassCard>

        <div className="analysis-results">
          <GlassCard>
            <div className="panel-head">
              <div>
                <SectionLabel icon={BookOpen}>POTENTIALLY RELEVANT REFERENCES</SectionLabel>
                <h2>Legal relevance findings</h2>
              </div>
              <Badge tone="purple">{relevance.length} matches</Badge>
            </div>
            {relevance.length ? (
              relevance.map((ref) => (
                <article className="analysis-reference" key={ref.id}>
                  <span><BookOpen size={17} /></span>
                  <div>
                    <p className="analysis-reference-fact"><strong>Fact:</strong> {ref.fact_reference}</p>
                    <details className="analysis-reference-details">
                      <summary>View relevance details</summary>
                      <div className="analysis-reference-detail-content">
                        <small>SCORE {ref.relevance_score ?? 'N/A'}/10 · {ref.status}</small>
                        <h3>{ref.legal_source || 'Legal source unavailable'}</h3>
                        {ref.relevance_explanation ? <p>{ref.relevance_explanation}</p> : null}
                        {ref.error_message ? <p className="form-error">{ref.error_message}</p> : null}
                      </div>
                    </details>
                  </div>
                </article>
              ))
            ) : (
              <p className="short-panel-text">No legal relevance findings yet. Ensure evidence analysis is completed, then click &ldquo;Analyze legal relevance&rdquo;.</p>
            )}
          </GlassCard>

        </div>
      </section>
    </Page>
  )
}

export function MissingDocumentsPage() {
  return (
    <CurrentCase>
      {(activeCase) => <MissingDocumentsContent caseId={activeCase.id} />}
    </CurrentCase>
  )
}

function MissingDocumentsContent({ caseId }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [uploadingItemId, setUploadingItemId] = useState(null)
  const [uploadStatus, setUploadStatus] = useState({})
  const [error, setError] = useState('')

  const loadItems = useCallback(async () => {
    setLoading(true)
    try {
      const result = await casesApi.getMissingDocuments(caseId)
      setItems(Array.isArray(result) ? result : [])
      setError('')
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load missing document recommendations.'))
    } finally {
      setLoading(false)
    }
  }, [caseId])

  useEffect(() => {
    loadItems()
  }, [loadItems])

  async function detectMissingDocuments() {
    setRunning(true)
    setError('')
    try {
      const result = await casesApi.detectMissingDocuments(caseId)
      setItems(Array.isArray(result) ? result : [])
      notifyIfEnabled('caseAnalysis', 'Missing document review complete', 'Your case document recommendations are ready.')
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to detect missing documents.'))
    } finally {
      setRunning(false)
    }
  }

  async function uploadRecommendedDocument(item, file) {
    if (!file) return
    setError('')
    setUploadingItemId(item.id)
    setUploadStatus((current) => ({ ...current, [item.id]: '' }))
    try {
      await documentsApi.upload(caseId, file)
      notifyIfEnabled('documentProcessing', 'Document uploaded', `${file.name} was added to your case.`)
      setUploadStatus((current) => ({
        ...current,
        [item.id]: `${file.name} uploaded to this case.`,
      }))
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to upload the document.'))
    } finally {
      setUploadingItemId(null)
    }
  }

  return (
    <Page>
      <WorkspacePageHeader
        active="Missing Documents"
        title="Missing Documents"
        description="Review records that may help complete the case file."
      >
        <Button icon={Sparkles} onClick={detectMissingDocuments} disabled={running}>
          {running ? 'Checking...' : 'Check for missing documents'}
        </Button>
      </WorkspacePageHeader>

      {error ? <p className="form-error">{error}</p> : null}
      <section className="missing-documents-page">
        <GlassCard>
          <div className="panel-head">
            <div>
              <SectionLabel icon={CircleAlert}>DOCUMENT CHECKLIST</SectionLabel>
              <h2>Suggested records to gather</h2>
            </div>
            <Badge tone="warning">{items.length} items</Badge>
          </div>
          {items.length ? (
            <ul className="missing-document-list">
              {items.map((item) => (
                <li className="missing-document-item" key={item.id}>
                  <div className="missing-document-title">
                    <h3>{item.document_name}</h3>
                    <Badge tone="warning">{item.requirement_level}</Badge>
                  </div>
                  <p>{item.reason}</p>
                  {item.related_evidence_fact ? <p><strong>Related fact:</strong> {item.related_evidence_fact}</p> : null}
                  {item.related_legal_source ? <p><strong>Related source:</strong> {item.related_legal_source}</p> : null}
                  <div className="missing-document-upload-row">
                    <label
                      className={'button button-secondary missing-document-upload-button' + (uploadingItemId ? ' button-disabled' : '')}
                      onClick={(event) => uploadingItemId && event.preventDefault()}
                    >
                      <Upload size={16} />
                      <span>{uploadingItemId === item.id ? 'Uploading...' : 'Upload this document'}</span>
                      <input
                        type="file"
                        accept=".pdf,.docx,.txt,.jpg,.jpeg,.png"
                        disabled={Boolean(uploadingItemId)}
                        aria-label={`Upload ${item.document_name}`}
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          event.target.value = ''
                          uploadRecommendedDocument(item, file)
                        }}
                      />
                    </label>
                    <span className="missing-document-upload-help">PDF, DOCX, TXT, JPG, PNG · up to 10 MB</span>
                    {uploadStatus[item.id] ? <span className="missing-document-upload-success" role="status">{uploadStatus[item.id]}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="short-panel-text">
              {loading ? 'Loading recommendations...' : 'No recommendations yet. Check the case record for potentially missing documents.'}
            </p>
          )}
          <Disclaimer />
        </GlassCard>
      </section>
    </Page>
  )
}

export function SimilarCasesPage() {
  return (
    <CurrentCase>
      {(activeCase) => <SimilarCasesContent caseId={activeCase.id} />}
    </CurrentCase>
  )
}

function SimilarCasesContent({ caseId }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setNotice('')
    casesApi
      .getSimilarCases(caseId)
      .then((data) => {
        if (!active) return
        const results = Array.isArray(data) ? data : []
        const onlyZeroScores = results.length > 0 && results.every((item) => item.similarity_score != null && item.similarity_score <= 0)
        setItems(onlyZeroScores ? [] : results)
        setNotice(onlyZeroScores ? 'The last search found no positive-similarity judgments. Try again after adding clearer case facts or expanding the legal corpus.' : '')
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to load similar cases.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [caseId])

  async function handleGenerate() {
    setError('')
    setNotice('')
    setGenerating(true)
    try {
      const res = await casesApi.generateSimilarCases(caseId)
      const results = Array.isArray(res) ? res : []
      setItems(results)
      notifyIfEnabled('caseAnalysis', 'Similar cases ready', `${results.length} similar case result(s) are ready to review.`)
      if (!results.length) {
        setNotice('No positive-similarity judgments were found in the current legal corpus for this case.')
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate similar cases.'))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <Page>
      <WorkspacePageHeader active="Similar Cases" title="Similar Cases" description="Comparable patterns from the legal knowledge base, surfaced for review.">
        <Button icon={Sparkles} onClick={handleGenerate} disabled={generating}>
          {generating ? 'Matching...' : 'Find similar cases'}
        </Button>
      </WorkspacePageHeader>

      <div className="similar-intro">
        <Sparkles size={19} />
        <span>Similarity indicates a pattern in the available material. It does not indicate a controlling precedent or predict an outcome.</span>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {items.length ? (
        <section className="similar-grid">
          {items.map((item, index) => {
            const similarityPercent = item.similarity_score == null
              ? null
              : Math.round(Math.max(0, Math.min(1, item.similarity_score)) * 100)
            return (
              <GlassCard className="similar-card" key={item.id}>
                <div className="similar-card-top">
                  <span className="similar-number">SIMILAR CASE #{index + 1}</span>
                  <div className="similarity-score-display">
                    {similarityPercent == null ? (
                      <span className="similarity-score-unavailable">Similarity score unavailable</span>
                    ) : (
                      <>
                        <ProgressRing value={similarityPercent} label="similarity" />
                        <strong>{similarityPercent}% similarity</strong>
                      </>
                    )}
                  </div>
                </div>
                <h2>{item.judgment_title}</h2>
                <p>{item.similarity_explanation}</p>
                <dl>
                  <div><dt>COURT</dt><dd>{item.court || 'Not specified'}</dd></div>
                  <div><dt>YEAR</dt><dd>{item.judgment_year || 'N/A'}</dd></div>
                  <div><dt>CITATION</dt><dd>{item.citation || 'Knowledge base reference'}</dd></div>
                </dl>
                {item.relevant_passage ? <p className="short-panel-text">{item.relevant_passage}</p> : null}
              </GlassCard>
            )
          })}
        </section>
      ) : (
        <EmptyState
          title={loading ? 'Loading similar cases...' : notice ? 'No close matches found' : 'No similar cases generated yet'}
          detail={loading ? 'Fetching similar cases from backend.' : notice || 'Click "Find similar cases" to search ChromaDB and analyze comparable judgments.'}
          action={!loading ? <Button icon={Sparkles} onClick={handleGenerate} disabled={generating}>Find similar cases</Button> : null}
          icon={BookOpen}
        />
      )}
      <Disclaimer />
    </Page>
  )
}

export function ActionPlanPage() {
  return (
    <CurrentCase>
      {(activeCase) => <ActionPlanContent caseId={activeCase.id} />}
    </CurrentCase>
  )
}

function ActionPlanContent({ caseId }) {
  const [steps, setSteps] = useState([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    casesApi
      .getActionPlan(caseId)
      .then((data) => {
        if (active) setSteps(Array.isArray(data) ? data : [])
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to load action plan.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [caseId])

  async function handleGenerate() {
    setError('')
    setGenerating(true)
    try {
      const res = await casesApi.generateActionPlan(caseId)
      setSteps(Array.isArray(res) ? res : [])
      notifyIfEnabled('caseAnalysis', 'Action plan ready', 'Your case action plan is ready to review.')
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate action plan.'))
    } finally {
      setGenerating(false)
    }
  }

  function exportPlan() {
    const content = steps
      .map(
        (s) =>
          `${s.sequence_order}. [${s.priority}] ${s.action_title} (${s.action_category})\n${s.description}\nRationale: ${s.rationale}\n`,
      )
      .join('\n')
    const blob = new Blob([content || 'No action plan steps available.'], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `digilaw-case-${caseId}-action-plan.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Page>
      <WorkspacePageHeader active="Action Plan" title="Your Legal Action Plan" description="A prioritized next-step checklist generated from your case record.">
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button variant="secondary" icon={Download} onClick={exportPlan} disabled={!steps.length}>
            Export plan
          </Button>
          <Button icon={Sparkles} onClick={handleGenerate} disabled={generating}>
            {generating ? 'Generating...' : 'Generate action plan'}
          </Button>
        </div>
      </WorkspacePageHeader>

      <div className="action-intro">
        <div>
          <SectionLabel icon={Sparkles}>AI-ASSISTED GUIDANCE</SectionLabel>
          <h2>Organize what to review next.</h2>
        </div>
        <Disclaimer compact />
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {steps.length ? (
        <section className="action-timeline">
          {steps.map((step) => {
            const p = (step.priority || '').toLowerCase()
            const tone = p.includes('immediate') || p.includes('high') ? 'danger' : p.includes('medium') ? 'warning' : 'info'
            return (
              <motion.article
                className="action-step"
                key={step.id || step.sequence_order}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Number(step.sequence_order) * 0.05 }}
              >
                <div className={'timeline-number timeline-' + tone}>
                  {String(step.sequence_order).padStart(2, '0')}
                </div>
                <GlassCard>
                  <div className="action-step-head">
                    <div>
                      <Badge tone={tone}>{step.action_category}</Badge>
                      <span className={'priority priority-' + (p || 'medium')}>{step.priority} priority</span>
                    </div>
                  </div>
                  <h2>{step.action_title}</h2>
                  <p>{step.description}</p>
                  {step.required_documents ? (
                    <div className="action-docs">
                      <FileText size={15} />
                      <span><small>REQUIRED DOCUMENTS</small>{step.required_documents}</span>
                    </div>
                  ) : null}
                  {step.rationale ? (
                    <p className="short-panel-text" style={{ marginTop: '0.6rem' }}>
                      <strong>Rationale:</strong> {step.rationale}
                    </p>
                  ) : null}
                </GlassCard>
              </motion.article>
            )
          })}
        </section>
      ) : (
        <EmptyState
          title={loading ? 'Loading action plan...' : 'No action plan generated yet'}
          detail={loading ? 'Fetching action plan from backend.' : 'Click "Generate action plan" to create prioritized steps for this case.'}
          action={!loading ? <Button icon={Sparkles} onClick={handleGenerate} disabled={generating}>Generate action plan</Button> : null}
          icon={ListChecks}
        />
      )}
      <Disclaimer />
    </Page>
  )
}

export function AskLegal() {
  const { user } = useAuth()
  const { cases, backendOnline } = useDemoData()
  const [selectedCaseId, setSelectedCaseId] = useState('general')
  const activeCase = cases.find((item) => String(item.numericId) === selectedCaseId) || null
  const messageSequence = useRef(0)
  const messageListRef = useRef(null)
  const [messages, setMessages] = useState([
    {
      id: 1,
      role: 'assistant',
      text: 'Ask a legal question or follow up naturally. DigiLaw can generate a conversational answer, search available legal sources, and tell you when an answer is not verified against those sources.',
      time: 'Ready',
      sources: [],
    },
  ])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    const list = messageListRef.current
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [messages, sending])

  const questions = [
    'What is the procedure for filing an FIR?',
    'How do I file a consumer complaint under the Consumer Protection Act, 2019?',
    'What are my rights when filing an RTI application?',
    'What is covered under the Information Technology Act for cyber complaints?',
    'What does the Right to Information Act say about filing an RTI request?',
  ]

  function changeCaseContext(nextCaseId) {
    setSelectedCaseId(nextCaseId)
    setMessages([{
      id: 1,
      role: 'assistant',
      text: 'Ask a legal question or follow up naturally. DigiLaw can generate an answer, search available legal sources, and label answers that are not source-verified.',
      time: 'Ready',
      sources: [],
    }])
  }

  async function send(text) {
    const value = (text || draft).trim()
    if (!value || sending || !backendOnline) return
    setDraft('')
    setSending(true)
    const userMsg = { id: `message-${messageSequence.current++}`, role: 'user', text: value, time: 'Just now' }
    setMessages((current) => [...current, userMsg])
    const conversationHistory = messages
      .filter((message) => message.id !== 1 && message.time !== 'Error')
      .slice(-8)
      .map((message) => ({ role: message.role, content: message.text.slice(0, 4000) }))

    try {
      const privacySettings = getAppSettings()
      const caseContextId = privacySettings.privacy.includeCaseDocumentsInAsk ? activeCase?.numericId : undefined
      const response = await askApi.ask(value, caseContextId, conversationHistory)
      const formattedSources = (response.sources || []).map((source) => {
        const sourceFile = source.document_type === 'case document'
          ? 'Case document'
          : source.source?.split(/[\\/]/).at(-1)
        return {
          id: [source.title, source.section, source.page, source.source].filter(Boolean).join('|'),
          label: [
            source.title,
            source.section && source.section !== 'N/A' ? source.section : null,
            source.page && source.page !== 'N/A' ? `p. ${source.page}` : null,
            sourceFile,
          ].filter(Boolean).join(' · '),
        }
      })
      setMessages((current) => [
        ...current,
        {
          id: `message-${messageSequence.current++}`,
          role: 'assistant',
          text: response.answer,
          time: 'Now',
          answerMode: response.answer_mode || 'grounded',
          sources: formattedSources,
        },
      ])
    } catch (err) {
      setMessages((current) => [
        ...current,
        {
          id: `message-${messageSequence.current++}`,
          role: 'assistant',
          text: `Unable to get an AI response: ${extractErrorMessage(err, 'Request failed.')}`,
          time: 'Error',
          sources: [],
        },
      ])
    } finally {
      setSending(false)
    }
  }

  return (
    <Page className="ask-page">
      <PageIntro
        eyebrow="AI-ASSISTED LEGAL INTELLIGENCE"
        title="Ask DigiLaw"
        description="Generative legal information with source-aware answers and natural follow-up questions."
        action={<Badge tone="purple">Generative AI + legal sources</Badge>}
      />
      <section className="ask-layout">
        <GlassCard className="ask-context">
          <SectionLabel icon={BriefcaseBusiness}>CURRENT CONTEXT</SectionLabel>
          <label className="ask-case-label" htmlFor="ask-case-select">Ask about</label>
          <select
            id="ask-case-select"
            className="ask-case-select"
            value={selectedCaseId}
            onChange={(event) => changeCaseContext(event.target.value)}
            disabled={sending}
          >
            <option value="general">General legal question (no case files)</option>
            {cases.map((item) => <option key={item.numericId} value={String(item.numericId)}>{item.title}</option>)}
          </select>
          <h2>{activeCase ? activeCase.title : 'General Legal Query'}</h2>
          <p>{activeCase ? `CASE #${activeCase.id} · ${activeCase.category}` : 'Knowledge base search only'}</p>
          {activeCase && !getAppSettings().privacy.includeCaseDocumentsInAsk ? <p className="settings-help">Case files are excluded. Enable this in Settings → Privacy to include them in answers.</p> : null}
          <hr />
          <SectionLabel icon={Sparkles}>SUGGESTED QUESTIONS</SectionLabel>
          {questions.map((question) => (
            <button key={question} onClick={() => send(question)} disabled={sending || !backendOnline}>
              {question}
              <ChevronRight size={15} />
            </button>
          ))}
        </GlassCard>

        <GlassCard className="conversation-card">
          <div className="conversation-head">
            <div>
              <span className="conversation-orb"><Sparkles size={17} /></span>
              <div>
                <h2>DigiLaw intelligence</h2>
                <p><i className={backendOnline ? '' : 'connection-offline'} />{backendOnline ? 'Connected to /api/ask' : 'Backend offline — answers unavailable'}</p>
              </div>
            </div>
            {activeCase ? <span className="case-token">CASE #{activeCase.id}</span> : null}
          </div>

          <div className="message-list" ref={messageListRef} role="log" aria-live="polite" aria-label="Chat messages">
            {messages.map((message) => (
              <article className={'message message-' + message.role} key={message.id}>
                {message.role === 'assistant' ? (
                  <span className="message-avatar"><Sparkles size={15} /></span>
                ) : (
                  <span className="avatar">{user?.initials || 'U'}</span>
                )}
                <div>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{message.text}</p>
                  {message.sources && message.sources.length > 0 ? (
                    <div className="message-sources">
                      {message.sources.map((source) => (
                        <span key={source.id}><BookOpen size={12} />{source.label}</span>
                      ))}
                    </div>
                  ) : null}
                  {message.answerMode ? (
                    <span className={'answer-mode answer-mode-' + message.answerMode}>
                      {message.answerMode === 'grounded'
                        ? 'Based on DigiLaw sources'
                        : message.answerMode === 'case_context_only'
                          ? 'General information · case context included'
                          : 'General AI answer · not verified against DigiLaw sources'}
                    </span>
                  ) : null}
                  <small>{message.time}</small>
                </div>
              </article>
            ))}
          </div>

          <form
            className="chat-composer"
            onSubmit={(event) => {
              event.preventDefault()
              send()
            }}
          >
            <button className="icon-button" type="button" aria-label="Attach a document" disabled>
              <Paperclip size={18} />
            </button>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask a legal question..."
              aria-label="Ask DigiLaw"
              maxLength={2000}
              disabled={sending}
            />
            <Button type="submit" icon={Send} disabled={sending || !draft.trim() || !backendOnline}>
              {sending ? 'Thinking...' : 'Send'}
            </Button>
          </form>
          <Disclaimer compact />
        </GlassCard>
      </section>
    </Page>
  )
}

export function NotificationsPage() {
  return (
    <Page>
      <PageIntro
        eyebrow="WORKSPACE UPDATES"
        title="Notifications"
        description="Stay in sync with case activity and review items."
      />
      <GlassCard className="notifications-card">
        <p>Notifications are not available yet. Case and document updates are shown in their respective workspaces.</p>
      </GlassCard>
    </Page>
  )
}

export function ProfilePage() {
  const { user } = useAuth()
  const { cases } = useDemoData()
  return (
    <Page>
      <PageIntro eyebrow="YOUR DIGILAW PROFILE" title="Profile" description="Account details from the DigiLaw backend. Profile editing and password changes are unavailable." />
      <div className="profile-layout">
        <GlassCard className="profile-card">
          <div className="profile-hero">
            <span className="avatar profile-avatar">{user?.initials || 'DL'}</span>
            <div>
              <h2>{user?.name || 'User'}</h2>
              <p>{user?.email || ''}</p>
              <Badge tone="purple">{user?.role || 'Case owner'}</Badge>
            </div>
          </div>
          <div className="profile-stats">
            <span><strong>{String(cases.length).padStart(2, '0')}</strong><small>Cases</small></span>
            <span><strong>{user?.id ?? '-'}</strong><small>User ID</small></span>
          </div>
        </GlassCard>
        <GlassCard className="profile-fields">
          <div className="panel-head">
            <div>
              <SectionLabel icon={UserRound}>PERSONAL DETAILS</SectionLabel>
              <h2>Profile information</h2>
            </div>
          </div>
          <dl>
            <div><dt>USERNAME</dt><dd>{user?.username || user?.name}</dd></div>
            <div><dt>EMAIL ADDRESS</dt><dd>{user?.email}</dd></div>
            <div><dt>MEMBER SINCE</dt><dd>{formatDate(user?.createdAt)}</dd></div>
            <div><dt>SESSION</dt><dd>JWT Bearer Token</dd></div>
          </dl>
        </GlassCard>
      </div>
    </Page>
  )
}

export function SettingsPage() {
  const { user, updateProfile, refreshUser, logout } = useAuth()
  const [settings, setSettings] = useState(getAppSettings)
  const [activeSection, setActiveSection] = useState('Profile')
  const [email, setEmail] = useState(user?.email || '')
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      saveAppSettings(settings)
    } catch {
      setError('Settings could not be saved in this browser.')
    }

    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      root.dataset.theme = settings.theme === 'System'
        ? (media.matches ? 'dark' : 'light')
        : settings.theme.toLowerCase()
    }
    applyTheme()
    if (settings.theme === 'System') media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [settings])

  function updateSettings(section, key, value) {
    setSettings((current) => ({ ...current, [section]: { ...current[section], [key]: value } }))
    setStatus('Preference saved in this browser.')
    setError('')
  }

  async function handleNotificationChange(key, enabled) {
    setError('')
    setStatus('')
    if (enabled) {
      if (!('Notification' in window)) {
        setError('This browser does not support desktop notifications.')
        return
      }
      try {
        const permission = Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()
        if (permission !== 'granted') {
          setError('Allow notifications in your browser to turn on this alert.')
          return
        }
      } catch {
        setError('The browser could not enable notifications.')
        return
      }
    }
    updateSettings('notifications', key, enabled)
    setStatus(enabled ? 'Notification preference enabled.' : 'Notification preference disabled.')
  }

  async function handleProfileSave(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await updateProfile({ email: email.trim() })
      setStatus('Email address updated.')
      notifyIfEnabled('security', 'DigiLaw account updated', 'Your account email address was changed.')
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update your email address.'))
    } finally {
      setBusy(false)
    }
  }

  async function handlePasswordSave(event) {
    event.preventDefault()
    setError('')
    setStatus('')
    if (passwordForm.next !== passwordForm.confirm) {
      setError('The new password and confirmation do not match.')
      return
    }
    setBusy(true)
    try {
      await authApi.changePassword({ current_password: passwordForm.current, new_password: passwordForm.next })
      setPasswordForm({ current: '', next: '', confirm: '' })
      setStatus('Password updated. Other signed-in sessions remain valid until their tokens expire.')
      notifyIfEnabled('security', 'DigiLaw password updated', 'Your account password was changed.')
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update the password.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleAccountRefresh() {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const refreshed = await refreshUser()
      setEmail(refreshed.email || '')
      setStatus('Account information refreshed.')
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not refresh account information.'))
    } finally {
      setBusy(false)
    }
  }

  const sections = ['Profile', 'Account', 'Appearance', 'Notifications', 'Privacy', 'Security']
  return (
    <Page>
      <PageIntro eyebrow="PREFERENCES" title="Settings" description="Manage your profile, workspace appearance, notifications, privacy, and sign-in security." />
      <div className="settings-layout">
        <GlassCard className="settings-nav">
          {sections.map((section) => (
            <button
              key={section}
              type="button"
              className={activeSection === section ? 'settings-nav-active' : ''}
              aria-current={activeSection === section ? 'page' : undefined}
              onClick={() => { setActiveSection(section); setStatus(''); setError('') }}
            >
              {section}
            </button>
          ))}
        </GlassCard>
        <div className="settings-panels">
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          {status ? <p className="settings-status" role="status">{status}</p> : null}

          {activeSection === 'Profile' ? (
            <GlassCard>
              <SectionLabel icon={UserRound}>PROFILE</SectionLabel>
              <h2>Profile details</h2>
              <form className="settings-form" onSubmit={handleProfileSave}>
                <label className="form-field"><span>Username</span><input value={user?.username || ''} readOnly /></label>
                <label className="form-field"><span>Email address</span><input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required maxLength={255} /></label>
                <Button icon={Save} type="submit" disabled={busy || email.trim() === user?.email}>{busy ? 'Saving...' : 'Save profile'}</Button>
              </form>
            </GlassCard>
          ) : null}

          {activeSection === 'Account' ? (
            <GlassCard>
              <SectionLabel icon={BriefcaseBusiness}>ACCOUNT</SectionLabel>
              <h2>Account information</h2>
              <dl className="settings-account-details">
                <div><dt>USERNAME</dt><dd>{user?.username || '—'}</dd></div>
                <div><dt>EMAIL</dt><dd>{user?.email || '—'}</dd></div>
                <div><dt>STATUS</dt><dd>{user?.isActive ? 'Active' : 'Inactive'}</dd></div>
                <div><dt>MEMBER SINCE</dt><dd>{formatDate(user?.createdAt)}</dd></div>
              </dl>
              <Button variant="secondary" icon={RefreshCw} onClick={handleAccountRefresh} disabled={busy}>{busy ? 'Refreshing...' : 'Refresh account information'}</Button>
            </GlassCard>
          ) : null}

          {activeSection === 'Appearance' ? (
            <GlassCard>
              <SectionLabel icon={Settings2}>APPEARANCE</SectionLabel>
              <h2>Choose your workspace theme</h2>
              <div className="theme-options">
                {['Light', 'Dark', 'System'].map((option) => (
                  <button key={option} type="button" className={settings.theme === option ? 'theme-active' : ''} aria-pressed={settings.theme === option} onClick={() => { setSettings((current) => ({ ...current, theme: option })); setStatus(`${option} theme applied and saved.`) }}>
                    <span className={'theme-preview preview-' + option.toLowerCase()} />
                    {option}
                    <i>{settings.theme === option ? <Check size={16} /> : null}</i>
                  </button>
                ))}
              </div>
              <p className="settings-help">Your theme is saved in this browser. System follows your device appearance.</p>
            </GlassCard>
          ) : null}

          {activeSection === 'Notifications' ? (
            <GlassCard>
              <SectionLabel icon={Bell}>NOTIFICATIONS</SectionLabel>
              <h2>Choose which DigiLaw alerts you receive</h2>
              <div className="toggle-list">
                <label><span><strong>Document processing</strong><small>Uploads, extraction, and evidence processing</small></span><input type="checkbox" checked={settings.notifications.documentProcessing} onChange={(event) => handleNotificationChange('documentProcessing', event.target.checked)} /></label>
                <label><span><strong>Case analysis results</strong><small>Legal relevance, similar cases, and action plans</small></span><input type="checkbox" checked={settings.notifications.caseAnalysis} onChange={(event) => handleNotificationChange('caseAnalysis', event.target.checked)} /></label>
                <label><span><strong>Security updates</strong><small>Account email and password changes</small></span><input type="checkbox" checked={settings.notifications.security} onChange={(event) => handleNotificationChange('security', event.target.checked)} /></label>
              </div>
              <p className="settings-help">Alerts use browser notifications. Your browser may ask you to allow them.</p>
            </GlassCard>
          ) : null}

          {activeSection === 'Privacy' ? (
            <GlassCard>
              <SectionLabel icon={ShieldCheck}>PRIVACY</SectionLabel>
              <h2>Control case information in AI chats</h2>
              <div className="toggle-list">
                <label><span><strong>Allow selected case documents in Ask DigiLaw</strong><small>When enabled, extracted text and the case summary are sent to Gemini to answer case-specific questions.</small></span><input type="checkbox" checked={settings.privacy.includeCaseDocumentsInAsk} onChange={(event) => updateSettings('privacy', 'includeCaseDocumentsInAsk', event.target.checked)} /></label>
              </div>
              <p className="settings-help">When off, Ask DigiLaw uses the question and legal knowledge base only.</p>
            </GlassCard>
          ) : null}

          {activeSection === 'Security' ? (
            <GlassCard>
              <SectionLabel icon={ShieldCheck}>SECURITY</SectionLabel>
              <h2>Change your password</h2>
              <form className="settings-security-form" onSubmit={handlePasswordSave}>
                <label className="form-field"><span>Current password</span><input type="password" autoComplete="current-password" value={passwordForm.current} onChange={(event) => setPasswordForm((current) => ({ ...current, current: event.target.value }))} required /></label>
                <label className="form-field"><span>New password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={72} value={passwordForm.next} onChange={(event) => setPasswordForm((current) => ({ ...current, next: event.target.value }))} required /><small>At least 12 characters, including a letter and a number.</small></label>
                <label className="form-field"><span>Confirm new password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={72} value={passwordForm.confirm} onChange={(event) => setPasswordForm((current) => ({ ...current, confirm: event.target.value }))} required /></label>
                <Button icon={ShieldCheck} type="submit" disabled={busy}>{busy ? 'Updating...' : 'Update password'}</Button>
              </form>
              <div className="settings-signout-row"><span>End this browser session</span><Button variant="secondary" onClick={logout}>Sign out</Button></div>
            </GlassCard>
          ) : null}
        </div>
      </div>
    </Page>
  )
}

export function NotFound() {
  return (
    <Page className="not-found-page">
      <GlassCard>
        <span className="not-found-mark"><Scale size={38} /></span>
        <SectionLabel>404 · CASE NOT FOUND</SectionLabel>
        <h1>Looks like this page doesn&apos;t belong to this case.</h1>
        <p>The workspace link may have changed, or the requested page is unavailable.</p>
        <Link className="button button-primary" to="/dashboard">Return to dashboard <ArrowRight size={16} /></Link>
      </GlassCard>
    </Page>
  )
}

