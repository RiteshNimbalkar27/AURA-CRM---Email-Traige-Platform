import axios from 'axios'

// ─── Base Instance ───────────────────────────────────────────────────────────
const api = axios.create({
  baseURL: '/',
  headers: { 'Content-Type': 'application/json' },
})

// Attach JWT from localStorage on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('aura_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// ─── TypeScript Interfaces ───────────────────────────────────────────────────
export interface LoginResponse {
  access_token: string
  token_type: string
}

export interface DashboardStats {
  total_open_threads?: number
  open_threads?: number
  total_emails?: number
  open_escalations?: number
  escalations?: number
  open_legal_flags?: number
  legal_flags?: number
  pending_review?: number
  unclassified?: number
  threads_by_queue?: Record<string, number>
  threads_by_urgency?: Record<string, number>
}

export interface Classification {
  id?: number | string
  classification_id?: string
  message_id?: number | string
  category: string
  urgency: string
  sentiment_score: number
  confidence: number
  entities?: Record<string, unknown>
  rationale?: string
  proposed_action?: string
  human_review_required: boolean
  classified_at?: string
  created_at?: string
}

export interface Message {
  id?: number | string
  message_id: string
  thread_id?: number | string
  sender?: string
  sender_email?: string
  recipients?: string[]
  subject?: string
  body?: string
  body_excerpt?: string
  received_at: string
  job_status?: string
  classification?: Classification
  classifications?: Classification[]
  agent_runs?: AgentRun[]
  drafts?: Draft[]
  tickets?: Ticket[]
  escalations?: Escalation[]
  legal_flags?: LegalFlag[]
}

export interface Thread {
  id?: number | string
  thread_id: string
  subject: string
  participants?: string[]
  queue?: string
  status: string
  urgency?: string
  classification?: Classification | null
  created_at: string
  updated_at?: string
  last_message_at?: string | null
  message_count?: number
  messages?: Message[]
  human_review_required?: boolean
}

export interface PaginatedThreads {
  threads: Thread[]
  total: number
  page: number
  page_size: number
  pages?: number
  total_pages?: number
}

export interface AgentStep {
  step: number
  rationale?: string
  action: string
  observation?: string
  result?: string
  timestamp?: string
}

export interface CitationCheckResult {
  passed: boolean
  cited_chunk_ids: string[]
  expected_chunk_ids: string[]
  missing_citations: string[]
  invalid_citations: string[]
  details: string
}

export interface PIIToneCheckResult {
  pii_detected: boolean
  tone_appropriate: boolean
  issues: string[]
}

export interface AuditReport {
  draft_id?: string
  grounding_score: number
  hallucination_risk: 'Low' | 'Medium' | 'High'
  citation_check: CitationCheckResult
  pii_tone_check: PIIToneCheckResult
  verdict: 'pass' | 'warning' | 'fail'
  requires_override: boolean
  summary: string
  recommendations: string[]
  audited_at: string
  override_used?: boolean
  override_by?: string
  override_reason?: string
}

export interface AgentRun {
  id?: number | string
  agent_run_id?: string
  message_id: string
  mode?: string
  run_type?: string
  status?: string
  outcome?: string
  dry_run?: boolean
  tool_calls_count?: number
  result?: Record<string, unknown>
  trace: AgentStep[]
  audit_summary?: AuditReport | null
  created_at: string
  completed_at?: string
}

export interface Draft {
  id?: number | string
  draft_id?: string
  message_id?: string
  body?: string
  body_preview?: string
  content?: string
  tone?: string
  status: string
  citations?: unknown[]
  citations_count?: number
  audit_report?: AuditReport | null
  created_at: string
  approved_at?: string
}

export type CorrectionTag =
  | 'Policy Fix'
  | 'Hallucination'
  | 'Tone Adjustment'
  | 'Missing Context'

export interface GoldenExample {
  id: string
  source_message_id: string | null
  category: string
  subject: string | null
  original_draft: string
  edited_draft: string
  semantic_diff: string | null
  correction_tag: string
  verified_by: string | null
  verified_by_email: string | null
  is_active: boolean
  similarity?: number
  created_at: string | null
  updated_at: string | null
}

export interface GoldenExamplesParams {
  category?: string
  correction_tag?: string
  is_active?: boolean
  search?: string
  limit?: number
  offset?: number
}

export interface CaptureDiffPayload {
  draft_id: string
  original_draft: string
  edited_draft: string
  correction_tag: CorrectionTag
  category?: string
}

export interface IngestEmailPayload {
  external_message_id: string
  sender_email: string
  sender_name?: string
  subject: string
  body: string
  received_at: string
  external_thread_id?: string
  reply_to_external_id?: string
  classify_now?: boolean
}

export interface IngestEmailResponse {
  message_id: string
  thread_id: string
  job_id: string
  duplicate: boolean
  status: string
  classification?: {
    ok?: boolean
    category?: string
    urgency?: string
    sentiment_score?: number
    confidence?: number
    queue?: string
    blocked?: boolean
    error?: string
  } | null
}

export interface Ticket {
  id?: number | string
  ticket_id?: string
  message_id?: string
  source_message_id?: string
  thread_id?: string | null
  ticket_type?: string
  title: string
  body?: string
  description?: string
  assignee_queue?: string
  priority?: string
  status: string
  created_at: string
  updated_at?: string
}

export interface Escalation {
  id?: number | string
  escalation_id?: string
  message_id?: string
  source_message_id?: string
  thread_id?: string | null
  queue?: string
  reason?: string
  brief?: string
  priority?: string
  level?: string
  status: string
  resolved_by?: string | null
  resolved_at?: string | null
  resolution_notes?: string | null
  created_at: string
  updated_at?: string
}

export interface LegalFlag {
  id?: number | string
  legal_flag_id?: string
  message_id?: string
  source_message_id?: string
  thread_id?: string | null
  flag_type?: string
  issue_type?: string
  description?: string
  summary?: string
  severity?: string
  status?: string
  legal_status?: string
  resolved_by?: string | null
  resolved_at?: string | null
  created_at: string
  updated_at?: string
}

export type AuditEntityType =
  | 'agent_run'
  | 'draft'
  | 'ticket'
  | 'escalation'
  | 'legal_flag'

export interface AuditLogEntry {
  audit_id: string
  actor_id: string | null
  actor_email: string
  action: string
  entity_type: string
  entity_id: string
  change_metadata: Record<string, unknown> | null
  created_at: string
}

export interface ScenarioItem {
  scenario_id: string
  filename: string
  version: string
  description: string
  message_count: number
  expected_outcomes: Record<string, unknown>
}

export interface ReplayResponse {
  status: string
  scenario_id: string
  ingested_count: number
  thread_id: string | null
  results: {
    message_id: string
    thread_id: string
    subject: string
    status: string
    duplicate: boolean
    classification?: Record<string, unknown> | null
  }[]
}

export interface SentimentTrendPoint {
  date: string
  avg_sentiment: number
  count: number
}

export interface CategoryBreakdownItem {
  category: string
  count: number
  percentage: number
}

export interface AtRiskContact {
  contact_id?: string
  email: string
  name?: string
  sentiment_score?: number
  last_sentiment?: number | null
  message_count?: number
}

export interface AtRiskAccount {
  account_id?: string | null
  account?: string
  account_name?: string | null
  at_risk_count: number
  contacts: AtRiskContact[]
}

export interface AnalyticsOverview {
  days: number
  filters: {
    category: string | null
    queue: string | null
  }
  kpis: {
    total_classifications: number
    avg_sentiment: number | null
    avg_confidence: number | null
    critical_high_count: number
    human_review_count: number
    total_agent_runs: number
    avg_grounding_score: number | null
    draft_approval_rate: number
    total_drafts: number
    open_escalations: number
    open_legal_flags: number
    open_tickets: number
    active_golden_examples: number
  }
  urgency_breakdown: { urgency: string; count: number }[]
  queue_breakdown: { queue: string; count: number }[]
  daily_volume: { date: string; total: number; critical_high: number; negative: number }[]
  agent_outcomes: { outcome: string; count: number }[]
  critic_risk_breakdown: { risk: string; count: number }[]
  golden_memory_tags: { tag: string; count: number }[]
  top_senders: { sender_email: string; count: number; avg_sentiment: number }[]
}

export interface ThreadsParams {
  page?: number
  page_size?: number
  queue?: string
  urgency?: string
  status?: string
  search?: string
}

export interface TicketsParams {
  page?: number
  page_size?: number
  status?: string
  priority?: string
}

export interface EscalationsParams {
  page?: number
  page_size?: number
  status?: string
  level?: string
}

export interface LegalFlagsParams {
  page?: number
  page_size?: number
  status?: string
  severity?: string
}

// ─── API Functions ───────────────────────────────────────────────────────────

/** Authenticate and receive a JWT token */
export const login = async (email: string, password: string): Promise<LoginResponse> => {
  const { data } = await api.post<LoginResponse>('/auth/login', {
    email,
    password,
  })
  return data
}

/** Fetch top-level dashboard statistics */
export const getDashboardStats = async (): Promise<DashboardStats> => {
  const { data } = await api.get<DashboardStats>('/api/dashboard/stats')
  return data
}

/** Fetch paginated threads list with optional filters */
export const getThreads = async (params: ThreadsParams = {}): Promise<PaginatedThreads> => {
  const { data } = await api.get<PaginatedThreads>('/api/threads', { params })
  return data
}

/** Fetch a single thread by ID with its messages */
export const getThread = async (id: number | string): Promise<Thread> => {
  const { data } = await api.get<Thread>(`/api/threads/${id}`)
  return data
}

/** Fetch a single message by ID with full details */
export const getMessage = async (id: number | string): Promise<Message> => {
  const { data } = await api.get<Message>(`/api/messages/${id}`)
  return data
}

/** Trigger an agent run on a message */
export const triggerAgentRun = async (
  messageId: number | string,
  dryRun: boolean = false,
): Promise<AgentRun> => {
  const { data } = await api.post<AgentRun>(`/api/messages/${messageId}/agent-runs`, {
    mode: dryRun ? 'dry_run' : 'live',
  })
  return data
}

/** Fetch agent run detail by ID */
export const getAgentRun = async (id: number | string): Promise<AgentRun> => {
  const { data } = await api.get<AgentRun>(`/api/agent-runs/${id}`)
  return data
}

/** Approve a draft reply */
export const approveDraft = async (
  draftId: number | string,
  options?: { override_audit?: boolean; override_reason?: string },
): Promise<Draft> => {
  const { data } = await api.post<Draft>(
    `/api/drafts/${draftId}/approve`,
    options ? options : undefined,
  )
  return data
}

/** Edit / patch a draft reply */
export const patchDraft = async (
  draftId: number | string,
  body: { content: string },
): Promise<Draft> => {
  const { data } = await api.patch<Draft>(`/api/drafts/${draftId}`, {
    body: body.content,
  })
  return data
}

/** Fetch Golden Memory examples */
export const getGoldenExamples = async (
  params: GoldenExamplesParams = {},
): Promise<{ golden_examples: GoldenExample[]; count: number }> => {
  const { data } = await api.get<{ golden_examples: GoldenExample[]; count: number }>(
    '/api/golden-examples',
    { params },
  )
  return data
}

/** Capture an operator draft edit diff into Golden Memory */
export const captureDraftDiff = async (
  payload: CaptureDiffPayload,
): Promise<GoldenExample> => {
  const { data } = await api.post<GoldenExample>(
    '/api/golden-examples/capture-diff',
    payload,
  )
  return data
}

/** Toggle active state or update tag on a Golden Example */
export const updateGoldenExample = async (
  exampleId: string,
  payload: { is_active?: boolean; correction_tag?: string },
): Promise<GoldenExample> => {
  const { data } = await api.patch<GoldenExample>(
    `/api/golden-examples/${exampleId}`,
    payload,
  )
  return data
}

/** Ingest a custom typed email into AURA */
export const ingestEmail = async (
  payload: IngestEmailPayload,
): Promise<IngestEmailResponse> => {
  const { data } = await api.post<IngestEmailResponse>('/api/ingest', payload)
  return data
}

/** Fetch tickets list */
export const getTickets = async (params: TicketsParams = {}): Promise<Ticket[]> => {
  const { data } = await api.get<{ tickets?: Ticket[] } | Ticket[]>('/api/tickets', {
    params,
  })
  return Array.isArray(data) ? data : data?.tickets ?? []
}

/** Update ticket status */
export const updateTicketStatus = async (
  ticketId: string,
  status: 'open' | 'in_progress' | 'resolved',
): Promise<{ id: string; status: string }> => {
  const { data } = await api.patch<{ id: string; status: string }>(
    `/api/tickets/${ticketId}`,
    { status },
  )
  return data
}

/** Fetch escalations list */
export const getEscalations = async (
  params: EscalationsParams = {},
): Promise<Escalation[]> => {
  const { data } = await api.get<{ escalations?: Escalation[] } | Escalation[]>(
    '/api/escalations',
    { params },
  )
  return Array.isArray(data) ? data : data?.escalations ?? []
}

/** Update or resolve an escalation */
export const updateEscalationStatus = async (
  escalationId: string,
  payload: { status: 'open' | 'in_progress' | 'resolved'; resolution_notes?: string },
): Promise<{ id: string; status: string }> => {
  const { data } = await api.patch<{ id: string; status: string }>(
    `/api/escalations/${escalationId}`,
    payload,
  )
  return data
}

/** Fetch legal flags list */
export const getLegalFlags = async (
  params: LegalFlagsParams = {},
): Promise<LegalFlag[]> => {
  const { data } = await api.get<{ legal_flags?: LegalFlag[] } | LegalFlag[]>(
    '/api/legal-flags',
    { params },
  )
  return Array.isArray(data) ? data : data?.legal_flags ?? []
}

/** Update or resolve a legal flag (supervisor only) */
export const updateLegalFlagStatus = async (
  flagId: string,
  legalStatus: 'open' | 'under_review' | 'resolved',
): Promise<{ id: string; legal_status: string }> => {
  const { data } = await api.patch<{ id: string; legal_status: string }>(
    `/api/legal-flags/${flagId}`,
    { legal_status: legalStatus },
  )
  return data
}

/** Fetch immutable audit trail for an entity */
export const getAuditLog = async (
  entityType: AuditEntityType,
  entityId: string,
): Promise<{ entity_type: string; entity_id: string; count: number; entries: AuditLogEntry[] }> => {
  const { data } = await api.get(`/api/audit/${entityType}/${entityId}`)
  return data
}

/** List versioned synthetic scenarios */
export const getScenarios = async (): Promise<ScenarioItem[]> => {
  const { data } = await api.get<{ scenarios: ScenarioItem[] }>('/api/scenarios')
  return data.scenarios ?? []
}

/** Replay a synthetic scenario */
export const replayScenario = async (payload: {
  scenario: string
  classify_now?: boolean
  fresh_ids?: boolean
  speed_multiplier?: number
}): Promise<ReplayResponse> => {
  const { data } = await api.post<ReplayResponse>('/api/replay', payload)
  return data
}

/** Fetch daily sentiment trend for the last N days */
export const getSentimentTrend = async (
  days: number = 30,
  contactEmail?: string,
  category?: string,
): Promise<SentimentTrendPoint[]> => {
  const { data } = await api.get<{ trend?: SentimentTrendPoint[] } | SentimentTrendPoint[]>(
    '/api/analytics/sentiment-trend',
    {
      params: {
        days,
        contact_email: contactEmail || undefined,
        category: category || undefined,
      },
    },
  )
  if (Array.isArray(data)) return data
  return data?.trend ?? []
}

/** Fetch comprehensive analytics overview */
export const getAnalyticsOverview = async (params: {
  days?: number
  category?: string
  queue?: string
} = {}): Promise<AnalyticsOverview> => {
  const { data } = await api.get<AnalyticsOverview>('/api/analytics/overview', {
    params: {
      days: params.days ?? 30,
      category: params.category || undefined,
      queue: params.queue || undefined,
    },
  })
  return data
}

/** Update contact operational status (supervisor only) */
export const updateContactStatus = async (
  email: string,
  status: 'active' | 'at_risk' | 'churned',
): Promise<{ email: string; operational_status: string }> => {
  const { data } = await api.patch<{ email: string; operational_status: string }>(
    `/api/contacts/${encodeURIComponent(email)}/status`,
    { status },
  )
  return data
}

/** Fetch category breakdown for the last N days */
export const getCategoryBreakdown = async (
  days: number = 30,
): Promise<CategoryBreakdownItem[]> => {
  const { data } = await api.get<{ breakdown?: CategoryBreakdownItem[] } | CategoryBreakdownItem[]>(
    '/api/analytics/category-breakdown',
    { params: { days } },
  )
  if (Array.isArray(data)) return data
  return data?.breakdown ?? []
}

/** Fetch at-risk accounts */
export const getAtRiskAccounts = async (): Promise<AtRiskAccount[]> => {
  const { data } = await api.get<{ at_risk_accounts?: AtRiskAccount[] } | AtRiskAccount[]>(
    '/api/analytics/at-risk-accounts',
  )
  if (Array.isArray(data)) return data
  return data?.at_risk_accounts ?? []
}

export default api
