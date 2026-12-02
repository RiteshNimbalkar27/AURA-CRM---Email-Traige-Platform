import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts'
import {
  getAnalyticsOverview,
  getSentimentTrend,
  getCategoryBreakdown,
  getAtRiskAccounts,
  updateContactStatus,
} from '../api/client'
import type {
  SentimentTrendPoint,
  CategoryBreakdownItem,
  AtRiskAccount,
} from '../api/client'
import { useAuth } from '../hooks/useAuth'

const TIME_RANGES = [7, 14, 30, 90] as const

const CATEGORIES = [
  'security',
  'legal_compliance',
  'reputation',
  'billing_refund',
  'product_support',
  'sales_pricing',
  'general_inquiry',
]

const QUEUES = [
  'security',
  'legal_compliance',
  'reputation_retention',
  'support_operations',
  'internal',
]

const SLATE_PALETTE = [
  '#0f172a',
  '#334155',
  '#475569',
  '#64748b',
  '#94a3b8',
  '#cbd5e1',
  '#e2e8f0',
]

const URGENCY_COLORS: Record<string, string> = {
  critical: '#b91c1c',
  high: '#d97706',
  medium: '#334155',
  low: '#94a3b8',
}

const RISK_COLORS: Record<string, string> = {
  Low: '#15803d',
  Medium: '#d97706',
  High: '#b91c1c',
}

const Spinner = () => (
  <div className="flex items-center justify-center py-10">
    <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-700 rounded-full animate-spin" />
  </div>
)

const PlainTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white border border-gray-300 px-2.5 py-1.5 text-xs">
      {label && <p className="text-gray-500 mb-0.5">{label}</p>}
      {payload.map((p: any, i: number) => (
        <p key={i} className="text-gray-900 font-medium">
          {p.name}:{' '}
          {typeof p.value === 'number'
            ? Number.isInteger(p.value)
              ? p.value
              : p.value.toFixed(3)
            : p.value}
        </p>
      ))}
    </div>
  )
}

function KpiCard({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string
  value: string | number
  sub?: string
  tone?: 'neutral' | 'good' | 'warn' | 'bad'
}) {
  const valCls =
    tone === 'good'
      ? 'text-green-700'
      : tone === 'warn'
      ? 'text-amber-700'
      : tone === 'bad'
      ? 'text-red-700'
      : 'text-gray-900'

  return (
    <div className="border border-gray-200 bg-white px-3.5 py-3">
      <p className="text-[11px] text-gray-500 uppercase tracking-wider">{label}</p>
      <p className={`text-lg font-semibold font-mono mt-1 ${valCls}`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  )
}

function Panel({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2 mb-3 border-b border-gray-100 pb-2.5">
        <div>
          <h3 className="text-sm font-medium text-gray-900">{title}</h3>
          {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-1.5">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function Analytics() {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  const [days, setDays] = useState<number>(30)
  const [category, setCategory] = useState<string>('')
  const [queue, setQueue] = useState<string>('')
  const [contactEmail, setContactEmail] = useState<string>('')
  const [trendMode, setTrendMode] = useState<'sentiment' | 'volume'>('sentiment')
  const [categoryChartType, setCategoryChartType] = useState<'bar' | 'pie'>('bar')

  const isSupervisor = user?.role === 'supervisor'

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', days, category, queue],
    queryFn: () =>
      getAnalyticsOverview({
        days,
        category: category || undefined,
        queue: queue || undefined,
      }),
  })

  const sentimentQuery = useQuery({
    queryKey: ['sentiment-trend', days, contactEmail, category],
    queryFn: () =>
      getSentimentTrend(days, contactEmail || undefined, category || undefined),
  })

  const categoryQuery = useQuery({
    queryKey: ['category-breakdown', days],
    queryFn: () => getCategoryBreakdown(days),
  })

  const atRiskQuery = useQuery({
    queryKey: ['at-risk-accounts'],
    queryFn: getAtRiskAccounts,
  })

  const contactStatusMutation = useMutation({
    mutationFn: ({
      email,
      status,
    }: {
      email: string
      status: 'active' | 'at_risk' | 'churned'
    }) => updateContactStatus(email, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['at-risk-accounts'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] })
    },
  })

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['analytics-overview'] })
    queryClient.invalidateQueries({ queryKey: ['sentiment-trend'] })
    queryClient.invalidateQueries({ queryKey: ['category-breakdown'] })
    queryClient.invalidateQueries({ queryKey: ['at-risk-accounts'] })
  }

  const overview = overviewQuery.data
  const kpis = overview?.kpis

  const sentimentPoints: SentimentTrendPoint[] = Array.isArray(sentimentQuery.data)
    ? sentimentQuery.data
    : []
  const sentimentChartData = sentimentPoints.map((d) => ({
    date: d.date
      ? new Date(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : '—',
    sentiment:
      typeof d.avg_sentiment === 'number'
        ? parseFloat(d.avg_sentiment.toFixed(3))
        : 0,
    count: d.count ?? 0,
  }))

  const volumeChartData = (overview?.daily_volume ?? []).map((d) => ({
    date: d.date
      ? new Date(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : '—',
    total: d.total,
    critical_high: d.critical_high,
    negative: d.negative,
  }))

  const categoryItems: CategoryBreakdownItem[] = Array.isArray(categoryQuery.data)
    ? categoryQuery.data
    : []
  const categoryChartData = categoryItems.map((d) => ({
    rawCategory: d.category,
    name: d.category ? d.category.replace(/_/g, ' ') : '—',
    count: d.count ?? 0,
  }))

  const atRiskAccounts: AtRiskAccount[] = Array.isArray(atRiskQuery.data)
    ? atRiskQuery.data
    : []

  const handleExportJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      filters: { days, category: category || null, queue: queue || null, contact_email: contactEmail || null },
      overview,
      sentiment_trend: sentimentPoints,
      category_breakdown: categoryItems,
      at_risk_accounts: atRiskAccounts,
    }
    downloadFile(
      `aura-analytics-${days}d.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    )
  }

  const handleExportCsv = () => {
    const headers = ['date', 'total_emails', 'critical_high', 'negative_sentiment', 'avg_sentiment']
    const sentMap = new Map(sentimentPoints.map((p) => [p.date, p.avg_sentiment]))
    const rows = (overview?.daily_volume ?? []).map((d) => [
      d.date,
      d.total,
      d.critical_high,
      d.negative,
      sentMap.get(d.date) ?? '',
    ])
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    downloadFile(`aura-analytics-${days}d.csv`, csv, 'text/csv')
  }

  const hasFilters = Boolean(category || queue || contactEmail || days !== 30)

  return (
    <div className="flex flex-col h-full">
      {/* Header & Interactive Toolbar */}
      <div className="border-b border-gray-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">Analytics</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Interactive triage intelligence, Critic quality, and Golden Memory metrics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Time Range Buttons */}
          <div className="inline-flex border border-gray-300 bg-white">
            {TIME_RANGES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-2.5 py-1 text-xs font-medium border-r last:border-r-0 border-gray-300 ${
                  days === d
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>

          {/* Category Filter */}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-2 py-1 text-xs border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-gray-600"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>

          {/* Queue Filter */}
          <select
            value={queue}
            onChange={(e) => setQueue(e.target.value)}
            className="px-2 py-1 text-xs border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-gray-600"
          >
            <option value="">All queues</option>
            {QUEUES.map((q) => (
              <option key={q} value={q}>
                {q.replace(/_/g, ' ')}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setDays(30)
                setCategory('')
                setQueue('')
                setContactEmail('')
              }}
              className="px-2.5 py-1 text-xs border border-gray-300 text-gray-600 hover:bg-gray-50"
            >
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={handleRefresh}
            className="px-2.5 py-1 text-xs border border-gray-300 bg-white hover:bg-gray-50 text-gray-700"
          >
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!overview}
            className="px-2.5 py-1 text-xs border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 disabled:opacity-40"
          >
            Export CSV
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={!overview}
            className="px-2.5 py-1 text-xs bg-gray-900 hover:bg-gray-800 text-white disabled:opacity-40"
          >
            Export JSON
          </button>
        </div>
      </div>

      {/* Active Contact Filter Banner */}
      {contactEmail && (
        <div className="bg-gray-50 border-b border-gray-200 px-6 py-2 flex items-center justify-between text-xs">
          <span className="text-gray-700">
            Sentiment trend scoped to sender:{' '}
            <strong className="font-mono text-gray-900">{contactEmail}</strong>
          </span>
          <button
            type="button"
            onClick={() => setContactEmail('')}
            className="text-gray-500 hover:text-gray-900 underline"
          >
            Clear sender filter
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 bg-gray-50/40">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
          <KpiCard
            label="Classified"
            value={kpis?.total_classifications ?? '—'}
            sub={`Last ${days} days`}
          />
          <KpiCard
            label="Avg Sentiment"
            value={
              kpis?.avg_sentiment !== null && kpis?.avg_sentiment !== undefined
                ? kpis.avg_sentiment.toFixed(2)
                : '—'
            }
            tone={
              kpis?.avg_sentiment !== null && kpis?.avg_sentiment !== undefined
                ? kpis.avg_sentiment < -0.35
                  ? 'bad'
                  : kpis.avg_sentiment < 0
                  ? 'warn'
                  : 'good'
                : 'neutral'
            }
            sub="Threshold: -0.35"
          />
          <KpiCard
            label="Avg Confidence"
            value={
              kpis?.avg_confidence !== null && kpis?.avg_confidence !== undefined
                ? `${Math.round(kpis.avg_confidence * 100)}%`
                : '—'
            }
            sub={`${kpis?.human_review_count ?? 0} human review`}
          />
          <KpiCard
            label="Critical / High"
            value={kpis?.critical_high_count ?? '—'}
            tone={(kpis?.critical_high_count ?? 0) > 0 ? 'warn' : 'neutral'}
            sub="Urgent triage"
          />
          <KpiCard
            label="Agent Runs"
            value={kpis?.total_agent_runs ?? '—'}
            sub={`${kpis?.total_drafts ?? 0} drafts`}
          />
          <KpiCard
            label="Critic Grounding"
            value={
              kpis?.avg_grounding_score !== null &&
              kpis?.avg_grounding_score !== undefined
                ? `${kpis.avg_grounding_score}%`
                : '—'
            }
            tone={
              kpis?.avg_grounding_score !== null &&
              kpis?.avg_grounding_score !== undefined
                ? kpis.avg_grounding_score >= 70
                  ? 'good'
                  : 'bad'
                : 'neutral'
            }
            sub="Soft-lock < 70%"
          />
          <KpiCard
            label="Open Ops Items"
            value={
              kpis
                ? kpis.open_escalations + kpis.open_legal_flags + kpis.open_tickets
                : '—'
            }
            sub={
              kpis
                ? `${kpis.open_escalations} esc · ${kpis.open_legal_flags} legal`
                : undefined
            }
          />
          <KpiCard
            label="Golden Memory"
            value={kpis?.active_golden_examples ?? '—'}
            tone={(kpis?.active_golden_examples ?? 0) > 0 ? 'good' : 'neutral'}
            sub={`${kpis?.draft_approval_rate ?? 0}% draft approval`}
          />
        </div>

        {/* Row 1: Sentiment / Volume + Category Breakdown */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Panel
            title={
              trendMode === 'sentiment'
                ? 'Sentiment trend'
                : 'Daily volume & risk overlay'
            }
            subtitle={
              trendMode === 'sentiment'
                ? `Daily average sentiment score — last ${days} days${
                    contactEmail ? ` (${contactEmail})` : ''
                  }`
                : `Total classifications vs critical/high and negative sentiment — last ${days} days`
            }
            actions={
              <div className="inline-flex border border-gray-300">
                <button
                  type="button"
                  onClick={() => setTrendMode('sentiment')}
                  className={`px-2 py-0.5 text-[11px] ${
                    trendMode === 'sentiment'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Sentiment
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('volume')}
                  className={`px-2 py-0.5 text-[11px] ${
                    trendMode === 'volume'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Volume &amp; Risk
                </button>
              </div>
            }
          >
            {trendMode === 'sentiment' ? (
              sentimentQuery.isLoading ? (
                <Spinner />
              ) : sentimentChartData.length === 0 ? (
                <p className="text-xs text-gray-400 py-10 text-center">
                  No sentiment data for the selected filters.
                </p>
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart
                    data={sentimentChartData}
                    margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10, fill: '#9ca3af' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      domain={[-1, 1]}
                      tick={{ fontSize: 10, fill: '#9ca3af' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<PlainTooltip />} />
                    <ReferenceLine y={0} stroke="#d1d5db" strokeDasharray="4 2" />
                    <ReferenceLine
                      y={-0.35}
                      stroke="#fca5a5"
                      strokeDasharray="4 2"
                      label={{
                        value: 'at-risk (-0.35)',
                        fontSize: 9,
                        fill: '#ef4444',
                        position: 'insideBottomRight',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="sentiment"
                      name="Avg sentiment"
                      stroke="#1f2937"
                      strokeWidth={1.75}
                      dot={{ r: 2.5, fill: '#1f2937' }}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )
            ) : overviewQuery.isLoading ? (
              <Spinner />
            ) : volumeChartData.length === 0 ? (
              <p className="text-xs text-gray-400 py-10 text-center">
                No volume data for the selected filters.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={volumeChartData}
                  margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#9ca3af' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#9ca3af' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<PlainTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="total" name="Total" fill="#334155" />
                  <Bar dataKey="critical_high" name="Critical / High" fill="#d97706" />
                  <Bar dataKey="negative" name="Negative (<-0.35)" fill="#b91c1c" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>

          <Panel
            title="Category breakdown"
            subtitle="Click a bar or slice to filter the dashboard by category"
            actions={
              <div className="inline-flex border border-gray-300">
                <button
                  type="button"
                  onClick={() => setCategoryChartType('bar')}
                  className={`px-2 py-0.5 text-[11px] ${
                    categoryChartType === 'bar'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Bar
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryChartType('pie')}
                  className={`px-2 py-0.5 text-[11px] ${
                    categoryChartType === 'pie'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Donut
                </button>
              </div>
            }
          >
            {categoryQuery.isLoading ? (
              <Spinner />
            ) : categoryChartData.length === 0 ? (
              <p className="text-xs text-gray-400 py-10 text-center">
                No category data for the last {days} days.
              </p>
            ) : categoryChartType === 'bar' ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={categoryChartData}
                  margin={{ top: 4, right: 8, left: -20, bottom: 36 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#9ca3af' }}
                    tickLine={false}
                    axisLine={false}
                    angle={-25}
                    textAnchor="end"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#9ca3af' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<PlainTooltip />} cursor={{ fill: '#f9fafb' }} />
                  <Bar
                    dataKey="count"
                    name="Emails"
                    cursor="pointer"
                    onClick={(entry: any) => {
                      const clicked = entry?.rawCategory
                      if (clicked) {
                        setCategory((prev) => (prev === clicked ? '' : clicked))
                      }
                    }}
                  >
                    {categoryChartData.map((entry, idx) => (
                      <Cell
                        key={entry.rawCategory}
                        fill={
                          category && category !== entry.rawCategory
                            ? '#cbd5e1'
                            : SLATE_PALETTE[idx % SLATE_PALETTE.length]
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={categoryChartData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    onClick={(entry: any) => {
                      const clicked = entry?.rawCategory
                      if (clicked) {
                        setCategory((prev) => (prev === clicked ? '' : clicked))
                      }
                    }}
                  >
                    {categoryChartData.map((entry, idx) => (
                      <Cell
                        key={entry.rawCategory}
                        cursor="pointer"
                        fill={SLATE_PALETTE[idx % SLATE_PALETTE.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<PlainTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </Panel>
        </div>

        {/* Row 2: Urgency, Queue Distribution, and Agent/Critic Governance */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Panel
            title="Urgency distribution"
            subtitle="Classifications by severity"
          >
            {overviewQuery.isLoading ? (
              <Spinner />
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={overview?.urgency_breakdown ?? []}
                  margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                  <XAxis
                    dataKey="urgency"
                    tick={{ fontSize: 11, fill: '#6b7280' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#9ca3af' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<PlainTooltip />} />
                  <Bar dataKey="count" name="Messages">
                    {(overview?.urgency_breakdown ?? []).map((u) => (
                      <Cell
                        key={u.urgency}
                        fill={URGENCY_COLORS[u.urgency] ?? '#475569'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>

          <Panel
            title="Queue routing workload"
            subtitle="Click a bar to filter by queue"
          >
            {overviewQuery.isLoading ? (
              <Spinner />
            ) : (overview?.queue_breakdown ?? []).length === 0 ? (
              <p className="text-xs text-gray-400 py-10 text-center">No threads in window.</p>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={(overview?.queue_breakdown ?? []).map((q) => ({
                    rawQueue: q.queue,
                    name: q.queue.replace(/_/g, ' '),
                    count: q.count,
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#9ca3af' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ fontSize: 10, fill: '#6b7280' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<PlainTooltip />} />
                  <Bar
                    dataKey="count"
                    name="Threads"
                    fill="#1e293b"
                    cursor="pointer"
                    onClick={(entry: any) => {
                      const clicked = entry?.rawQueue
                      if (clicked) {
                        setQueue((prev) => (prev === clicked ? '' : clicked))
                      }
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>

          <Panel
            title="Critic & Golden Memory quality"
            subtitle="Hallucination risk & operator correction tags"
          >
            {overviewQuery.isLoading ? (
              <Spinner />
            ) : (
              <div className="space-y-4 text-xs">
                <div>
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1.5">
                    Critic Hallucination Risk
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(overview?.critic_risk_breakdown ?? []).map((item) => (
                      <div
                        key={item.risk}
                        className="border border-gray-200 px-2.5 py-2 bg-gray-50/60"
                      >
                        <p className="text-[11px] text-gray-500">{item.risk}</p>
                        <p
                          className="text-base font-mono font-semibold mt-0.5"
                          style={{ color: RISK_COLORS[item.risk] ?? '#111827' }}
                        >
                          {item.count}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1.5">
                    Agent Run Outcomes
                  </p>
                  {(overview?.agent_outcomes ?? []).length === 0 ? (
                    <p className="text-gray-400">No agent runs recorded.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(overview?.agent_outcomes ?? []).map((o) => (
                        <span
                          key={o.outcome}
                          className="border border-gray-200 px-2 py-1 bg-white text-gray-700"
                        >
                          <span className="capitalize">{o.outcome}</span>:{' '}
                          <strong className="font-mono">{o.count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1.5">
                    Golden Memory Failure Tags
                  </p>
                  {(overview?.golden_memory_tags ?? []).length === 0 ? (
                    <p className="text-gray-400">No operator diff tags captured yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(overview?.golden_memory_tags ?? []).map((t) => (
                        <span
                          key={t.tag}
                          className="border border-gray-300 px-2 py-1 bg-gray-50 text-gray-800"
                        >
                          {t.tag}: <strong className="font-mono">{t.count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Panel>
        </div>

        {/* Row 3: Interactive Top Senders & At-Risk Accounts */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Panel
            title="Top senders"
            subtitle="Click Filter Trend to inspect a sender's sentiment over time"
          >
            {overviewQuery.isLoading ? (
              <Spinner />
            ) : (overview?.top_senders ?? []).length === 0 ? (
              <p className="text-xs text-gray-400 py-4">No senders in selected window.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-400">
                    <th className="text-left py-2 font-medium">Sender</th>
                    <th className="text-right py-2 font-medium">Emails</th>
                    <th className="text-right py-2 font-medium">Avg Sentiment</th>
                    <th className="text-right py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(overview?.top_senders ?? []).map((s) => {
                    const isSelected = contactEmail === s.sender_email
                    return (
                      <tr key={s.sender_email} className={isSelected ? 'bg-gray-50' : ''}>
                        <td className="py-2 font-mono text-gray-800 truncate max-w-[200px]">
                          {s.sender_email}
                        </td>
                        <td className="py-2 text-right font-mono text-gray-700">{s.count}</td>
                        <td
                          className={`py-2 text-right font-mono font-medium ${
                            s.avg_sentiment < -0.35
                              ? 'text-red-600'
                              : s.avg_sentiment < 0
                              ? 'text-amber-600'
                              : 'text-green-700'
                          }`}
                        >
                          {s.avg_sentiment.toFixed(3)}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setContactEmail((prev) =>
                                prev === s.sender_email ? '' : s.sender_email,
                              )
                            }
                            className={`px-2 py-0.5 border text-[11px] ${
                              isSelected
                                ? 'bg-gray-900 text-white border-gray-900'
                                : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                            }`}
                          >
                            {isSelected ? 'Scoped' : 'Filter Trend'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel
            title="At-risk accounts"
            subtitle="Accounts with sustained negative sentiment (< -0.35); supervisors can restore status"
          >
            {atRiskQuery.isLoading ? (
              <Spinner />
            ) : atRiskAccounts.length === 0 ? (
              <p className="text-xs text-gray-400 py-4">No at-risk accounts.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-400">
                    <th className="text-left py-2 pr-4 font-medium">Account</th>
                    <th className="text-left py-2 pr-4 font-medium">At-Risk</th>
                    <th className="text-left py-2 font-medium">Contacts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {atRiskAccounts.map((account, i) => (
                    <tr
                      key={account.account_id ?? i}
                      className={account.at_risk_count > 0 ? 'bg-red-50/30' : ''}
                    >
                      <td className="py-2.5 pr-4 font-medium text-gray-900">
                        {account.account_name ?? account.account ?? 'Unnamed Account'}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`font-mono font-semibold ${
                            account.at_risk_count > 0 ? 'text-red-600' : 'text-gray-400'
                          }`}
                        >
                          {account.at_risk_count}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {(account.contacts ?? []).map((c, j) => {
                            const sScore = c.last_sentiment ?? c.sentiment_score
                            return (
                              <span
                                key={j}
                                className="inline-flex items-center gap-1.5 border border-gray-200 bg-white px-2 py-0.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => setContactEmail(c.email)}
                                  className="text-gray-700 hover:underline font-mono"
                                  title="Click to filter Sentiment Trend"
                                >
                                  {c.name ?? c.email}
                                </button>
                                {sScore !== undefined && sScore !== null && (
                                  <span className="text-red-600 font-mono">
                                    ({sScore.toFixed(2)})
                                  </span>
                                )}
                                {isSupervisor && (
                                  <button
                                    type="button"
                                    disabled={contactStatusMutation.isPending}
                                    onClick={() =>
                                      contactStatusMutation.mutate({
                                        email: c.email,
                                        status: 'active',
                                      })
                                    }
                                    className="text-[10px] text-gray-500 hover:text-gray-900 border-l border-gray-200 pl-1.5"
                                    title="Supervisor: mark contact active"
                                  >
                                    Resolve
                                  </button>
                                )}
                              </span>
                            )
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
