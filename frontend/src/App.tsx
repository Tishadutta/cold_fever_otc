
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import './App.css'
import CustomerStorefront from './CustomerStorefront'
import AnalystPortal from './AnalystPortal'

const API = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? ''

type User = { id: string; name: string; email: string; role: string }
type Stats = {
  total_customers: number
  active_products: number
  total_orders: number
  active_orders: number
  total_revenue: string | number
  verified_delivery_partners: number
  active_dark_stores: number
}
type Row = Record<string, unknown>
type ProductDraft = { name: string; description: string; price: string; stock: string; category: string }
type OrderDetails = Row & { items?: Row[]; history?: Row[] }
type CustomerDetails = Row & { recent_orders?: Row[] }
type PartnerDetails = Row & { assignments?: Row[] }
type AnalyticsData = { summary: Row; revenueTrend: Row[]; orderTrend: Row[]; productPerformance: Row[]; inventory: Row[]; customerTrend: Row[]; delivery: Row & { statuses?: Row[] } }
const emptyProduct: ProductDraft = { name: '', description: '', price: '', stock: '0', category: 'general' }


async function request(path: string, token: string, options: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(body.message || `Request failed (${response.status})`);
  return body;
}

function money(value: unknown) {
  const amount = Number(value ?? 0)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0)
}

function date(value: unknown) {
  if (!value) return '—'
  const parsed = new Date(String(value))
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  })
}

function Login({ onLogin }: { onLogin: (token: string, user: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.message || 'Unable to sign in')
      if (body.data.user.role !== 'admin') throw new Error('This account does not have administrator access.')
      onLogin(body.data.token, body.data.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-screen">
      <section className="login-panel">
        <div className="brand-mark">C<span>+</span></div>
        <p className="eyebrow">COLD FEVER OTC</p>
        <h1>Welcome back.</h1>
        <p className="muted">Sign in to manage your healthcare operations.</p>
        <form onSubmit={submit} className="login-form">
          <label>Email address</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@company.com" required />
          <label>Password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" minLength={8} required />
          {error && <div className="error-message">{error}</div>}
          <button className="primary-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to dashboard'} <span>→</span></button>
        </form>
        <p className="login-foot">Secure administrator access · Cold Fever OTC<br /><a href="/shop" className="customer-store-link">Visit the customer storefront →</a><br /><a href="/analyst" className="customer-store-link">Data analyst sign in →</a></p>
      </section>
      <aside className="login-visual">
        <div className="visual-orb orb-one" />
        <div className="visual-orb orb-two" />
        <div className="visual-content">
          <span className="visual-tag">CARE, DELIVERED FASTER</span>
          <h2>Better care.<br />Less waiting.</h2>
          <p>One intelligent platform to oversee products, orders, delivery partners and customer experience.</p>
          <div className="visual-bottom"><span className="pulse-dot" /> Operations dashboard</div>
        </div>
      </aside>
    </main>
  )
}

const nav = [
  { id: 'dashboard', icon: '◫', label: 'Overview' },
  { id: 'analytics', icon: '▥', label: 'Analytics' },
  { id: 'orders', icon: '▤', label: 'Orders' },
  { id: 'products', icon: '◇', label: 'Products' },
  { id: 'approvals', icon: '✓', label: 'Product approvals' },
  { id: 'analysts', icon: '♙', label: 'Analyst accounts' },
  { id: 'customers', icon: '♙', label: 'Customers' },
  { id: 'delivery', icon: '⌁', label: 'Delivery partners' },
] as const

function ProductEditor({ draft, setDraft, onSubmit, onCancel, busy, error }: { draft: ProductDraft; setDraft: (value: ProductDraft) => void; onSubmit: (event: FormEvent) => void; onCancel: () => void; busy: boolean; error: string }) {
  const update = (key: keyof ProductDraft, value: string) => setDraft({ ...draft, [key]: value })
  return <form className="product-editor" onSubmit={onSubmit}>
    <label>Product name<input required maxLength={150} value={draft.name} onChange={event => update('name', event.target.value)} /></label>
    <label>Description<textarea value={draft.description} onChange={event => update('description', event.target.value)} rows={3} /></label>
    <div className="editor-row"><label>Price (₹)<input required type="number" min="0.01" step="0.01" value={draft.price} onChange={event => update('price', event.target.value)} /></label><label>Stock<input required type="number" min="0" step="1" value={draft.stock} onChange={event => update('stock', event.target.value)} /></label></div>
    <label>Category<select value={draft.category} onChange={event => update('category', event.target.value)}>{['cold','fever','combo','general'].map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
    {error && <div className="error-message">{error}</div>}
    <div className="editor-actions"><button type="button" className="secondary-button" disabled={busy} onClick={onCancel}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button></div>
  </form>
}

function ProductModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="product-modal-overlay" onClick={onClose}><section className="product-modal" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}><div className="product-modal-header"><div><p className="eyebrow">PRODUCT CATALOGUE</p><h2>{title}</h2></div><button className="icon-button" aria-label="Close" onClick={onClose}>✕</button></div>{children}</section></div>
}

function OrderModal({ order, loading, error, busy, onClose, onStatus, onCancelOrder }: { order: OrderDetails | null; loading: boolean; error: string; busy: boolean; onClose: () => void; onStatus: (status: 'confirmed' | 'preparing') => void; onCancelOrder: () => void }) {
  const status = String(order?.status ?? '')
  const canCancel = ['pending', 'confirmed'].includes(status) && order?.payment_status === 'pending'
  return <div className="product-modal-overlay" onClick={onClose}><section className="product-modal order-modal" role="dialog" aria-modal="true" aria-labelledby="order-modal-title" onClick={event => event.stopPropagation()}>
    <div className="product-modal-header"><div><p className="eyebrow">ORDER DETAILS</p><h2 id="order-modal-title">Order {String(order?.id ?? '').slice(0, 8).toUpperCase()}</h2></div><button className="icon-button" aria-label="Close order details" onClick={onClose}>✕</button></div>
    {loading && <div className="loading-line"><span /> Loading order…</div>}{error && <div className="error-message">{error}</div>}
    {order && <>
      <div className="product-details-grid"><div className="product-detail-item"><span>Customer</span><strong>{String(order.customer_name ?? '—')}</strong><small>{String(order.customer_email ?? '')} · {String(order.customer_phone ?? '')}</small></div><div className="product-detail-item"><span>Store / placed</span><strong>{String(order.store_name ?? '—')} · {date(order.created_at)}</strong></div><div className="product-detail-item"><span>Order status</span><strong className="status-value">{status.replaceAll('_', ' ')}</strong></div><div className="product-detail-item"><span>Payment</span><strong>{String(order.payment_status ?? '—')}</strong></div><div className="product-detail-item"><span>Total</span><strong>{money(order.total_amount)}</strong></div><div className="product-detail-item full-width"><span>Delivery address</span><strong>{String(order.delivery_address ?? '—')}</strong></div></div>
      <h3 className="order-section-heading">Items</h3><div className="table-wrap"><table><thead><tr><th>Product</th><th>Unit price</th><th>Qty</th><th>Subtotal</th></tr></thead><tbody>{(order.items ?? []).map(item => <tr key={String(item.id)}><td>{String(item.product_name)}</td><td>{money(item.unit_price)}</td><td>{String(item.quantity)}</td><td>{money(item.subtotal)}</td></tr>)}</tbody></table></div>
      {!!order.history?.length && <><h3 className="order-section-heading">Status history</h3><div className="order-history">{order.history.map(item => <div key={String(item.id)}><strong>{String(item.previous_status ?? 'created').replaceAll('_',' ')} → {String(item.new_status).replaceAll('_',' ')}</strong><span>{date(item.created_at)}{item.note ? ` · ${String(item.note)}` : ''}</span></div>)}</div></>}
      <div className="order-actions">{status === 'pending' && order.payment_status === 'paid' && <button className="primary-button" disabled={busy} onClick={() => onStatus('confirmed')}>Confirm order</button>}{status === 'confirmed' && order.payment_status === 'paid' && <button className="primary-button" disabled={busy} onClick={() => onStatus('preparing')}>Mark preparing</button>}{canCancel && <button className="secondary-button danger-button" disabled={busy} onClick={onCancelOrder}>{busy ? 'Working…' : 'Cancel and release stock'}</button>}<button className="secondary-button" onClick={onClose}>Close</button></div>
    </>}
  </section></div>
}

function CustomerModal({ customer, loading, error, onClose }: { customer: CustomerDetails | null; loading: boolean; error: string; onClose: () => void }) {
  return <div className="product-modal-overlay" onClick={onClose}><section className="product-modal order-modal" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title" onClick={event => event.stopPropagation()}>
    <div className="product-modal-header"><div><p className="eyebrow">CUSTOMER PROFILE</p><h2 id="customer-modal-title">{String(customer?.name ?? 'Customer')}</h2></div><button className="icon-button" aria-label="Close customer details" onClick={onClose}>✕</button></div>
    {loading && <div className="loading-line"><span /> Loading customer…</div>}{error && <div className="error-message">{error}</div>}
    {customer && <><div className="product-details-grid">
      <div className="product-detail-item"><span>Email</span><strong>{String(customer.email ?? '—')}</strong></div><div className="product-detail-item"><span>Phone</span><strong>{String(customer.phone ?? '—')}</strong></div>
      <div className="product-detail-item"><span>Joined</span><strong>{date(customer.created_at)}</strong></div><div className="product-detail-item"><span>Account</span><strong>{customer.is_active === true ? 'Active' : 'Inactive'}</strong></div>
      <div className="product-detail-item"><span>Total orders</span><strong>{String(customer.order_count ?? 0)}</strong></div><div className="product-detail-item"><span>Paid spend</span><strong>{money(customer.total_paid)}</strong></div>
      <div className="product-detail-item"><span>Delivered / cancelled</span><strong>{String(customer.delivered_orders ?? 0)} / {String(customer.cancelled_orders ?? 0)}</strong></div><div className="product-detail-item"><span>Last order</span><strong>{date(customer.last_order_at)}</strong></div>
    </div><h3 className="order-section-heading">Recent orders</h3>{customer.recent_orders?.length ? <div className="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Payment</th><th>Total</th></tr></thead><tbody>{customer.recent_orders.map(order => <tr key={String(order.id)}><td>{String(order.id).slice(0,8).toUpperCase()}</td><td>{date(order.created_at)}</td><td className="capitalize">{String(order.status).replaceAll('_',' ')}</td><td className="capitalize">{String(order.payment_status)}</td><td>{money(order.total_amount)}</td></tr>)}</tbody></table></div> : <p className="muted">No orders yet.</p>}</>}
  </section></div>
}

function PartnerModal({ partner, loading, error, onClose }: { partner: PartnerDetails | null; loading: boolean; error: string; onClose: () => void }) {
  return <div className="product-modal-overlay" onClick={onClose}><section className="product-modal order-modal" role="dialog" aria-modal="true" aria-labelledby="partner-modal-title" onClick={event => event.stopPropagation()}>
    <div className="product-modal-header"><div><p className="eyebrow">DELIVERY PARTNER</p><h2 id="partner-modal-title">{String(partner?.name ?? 'Partner')}</h2></div><button className="icon-button" aria-label="Close partner details" onClick={onClose}>✕</button></div>
    {loading && <div className="loading-line"><span /> Loading partner…</div>}{error && <div className="error-message">{error}</div>}
    {partner && <><div className="product-details-grid"><div className="product-detail-item"><span>Contact</span><strong>{String(partner.email ?? '—')} · {String(partner.phone ?? '—')}</strong></div><div className="product-detail-item"><span>Vehicle</span><strong>{String(partner.vehicle_type ?? '—')} · {String(partner.vehicle_number ?? '—')}</strong></div><div className="product-detail-item"><span>Verification / availability</span><strong>{partner.is_verified === true ? 'Verified' : 'Not verified'} · {partner.is_available === true ? 'Available' : 'Unavailable'}</strong></div><div className="product-detail-item"><span>Delivery activity</span><strong>{String(partner.active_deliveries ?? 0)} active · {String(partner.completed_deliveries ?? 0)} completed · {String(partner.rejected_deliveries ?? 0)} rejected</strong></div>
      {partner.current_latitude != null && partner.current_longitude != null && <div className="product-detail-item full-width"><span>Latest partner GPS location</span><strong>{String(partner.current_latitude)}, {String(partner.current_longitude)}{partner.updated_at ? ` · Updated ${date(partner.updated_at)}` : ''}</strong><a href={`https://maps.google.com/?q=${encodeURIComponent(`${String(partner.current_latitude)},${String(partner.current_longitude)}`)}`} target="_blank" rel="noreferrer">Open map ↗</a></div>}</div>
      <h3 className="order-section-heading">Assignments and tracking</h3>{partner.assignments?.length ? <div className="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Delivery status</th><th>Order status</th><th>Last GPS update</th><th>Location</th></tr></thead><tbody>{partner.assignments.map(item => <tr key={String(item.assignment_id)}><td>{String(item.order_id).slice(0,8).toUpperCase()}</td><td>{String(item.customer_name ?? '—')}</td><td className="capitalize">{String(item.assignment_status).replaceAll('_',' ')}</td><td className="capitalize">{String(item.order_status).replaceAll('_',' ')}</td><td>{date(item.location_recorded_at)}</td><td>{item.latitude != null && item.longitude != null ? <a href={`https://maps.google.com/?q=${encodeURIComponent(`${String(item.latitude)},${String(item.longitude)}`)}`} target="_blank" rel="noreferrer">View ↗</a> : '—'}</td></tr>)}</tbody></table></div> : <p className="muted">No delivery assignments yet.</p>}</>}
  </section></div>
}

function AssignmentModal({ partners, orders, busy, error, onClose, onAssign }: { partners: Row[]; orders: Row[]; busy: boolean; error: string; onClose: () => void; onAssign: (orderId: string, partnerUserId: string) => void }) {
  const [orderId, setOrderId] = useState('')
  const [partnerId, setPartnerId] = useState('')
  const eligiblePartners = partners.filter(partner => partner.is_verified === true && partner.is_available === true)
  return <ProductModal title="Assign delivery partner" onClose={onClose}><form className="product-editor" onSubmit={event => { event.preventDefault(); onAssign(orderId, partnerId) }}><p className="muted">Only paid orders being prepared and verified, available partners can be assigned.</p><label>Order<select required value={orderId} onChange={event => setOrderId(event.target.value)}><option value="">Choose an order</option>{orders.map(order => <option key={String(order.id)} value={String(order.id)}>{String(order.id).slice(0,8).toUpperCase()} · {String(order.customer_name ?? 'Customer')} · {money(order.total_amount)}</option>)}</select></label><label>Delivery partner<select required value={partnerId} onChange={event => setPartnerId(event.target.value)}><option value="">Choose an available partner</option>{eligiblePartners.map(partner => <option key={String(partner.user_id)} value={String(partner.user_id)}>{String(partner.name)} · {String(partner.vehicle_type ?? 'Vehicle')} · {String(partner.vehicle_number ?? '')}</option>)}</select></label>{orders.length === 0 && <p className="muted">No eligible orders are ready for assignment.</p>}{eligiblePartners.length === 0 && <p className="muted">No verified available partners are currently eligible.</p>}{error && <div className="error-message">{error}</div>}<div className="editor-actions"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Close</button><button className="primary-button" disabled={busy || !orderId || !partnerId}>{busy ? 'Assigning…' : 'Assign partner'}</button></div></form></ProductModal>
}

function TrendChart({ title, subtitle, rows, valueKey, moneyValues = false }: { title: string; subtitle: string; rows: Row[]; valueKey: string; moneyValues?: boolean }) {
  const values = rows.map(row => Number(row[valueKey] ?? 0))
  const max = Math.max(1, ...values)
  const points = values.map((value, index) => `${rows.length === 1 ? 300 : 28 + index * 544 / (rows.length - 1)},${185 - value / max * 150}`).join(' ')
  return <article className="analytics-panel"><div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div></div>{rows.length ? <><svg className="trend-svg" viewBox="0 0 600 220" role="img" aria-label={`${title} chart`}><line x1="25" y1="185" x2="580" y2="185" /><line x1="25" y1="110" x2="580" y2="110" /><line x1="25" y1="35" x2="580" y2="35" /><polyline points={points} /><circle cx={rows.length === 1 ? 300 : 28 + (rows.length - 1) * 544 / (rows.length - 1)} cy={185 - values.at(-1)! / max * 150} r="4" /></svg><div className="chart-foot"><span>{String(rows[0].date)}</span><strong>{moneyValues ? money(values.at(-1)) : values.at(-1)}</strong><span>{String(rows.at(-1)?.date)}</span></div></> : <p className="chart-empty">No records in this date range.</p>}</article>
}

function AnalyticsBarChart({ title, subtitle, rows, valueKey, labelKey }: { title: string; subtitle: string; rows: Row[]; valueKey: string; labelKey: string }) {
  const values = rows.map(row => Number(row[valueKey] ?? 0))
  const max = Math.max(1, ...values)
  const slot = rows.length ? 560 / rows.length : 560
  return <article className="analytics-panel"><div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div></div>{rows.length ? <svg className="bar-svg" viewBox="0 0 600 240" role="img" aria-label={`${title} chart`}><line x1="20" y1="190" x2="585" y2="190" />{rows.map((row, index) => { const value = values[index]; const height = value / max * 150; const x = 25 + index * slot; const showLabel = rows.length <= 12 || index % Math.ceil(rows.length / 8) === 0 || index === rows.length - 1; const label = String(row[labelKey] ?? ''); return <g key={label || index}><rect x={x + slot * .2} y={190 - height} width={Math.max(4, slot * .58)} height={height} rx="4" />{showLabel && <text x={x + slot / 2} y="211" textAnchor="middle">{label.length > 7 ? label.slice(5) : label}</text>}<title>{label}: {value}</title></g> })}</svg> : <p className="chart-empty">No records in this date range.</p>}</article>
}

function AnalyticsDashboard({ data, filters, setFilters, onExport, exporting }: { data: AnalyticsData | null; filters: { dateFrom: string; dateTo: string; category: string }; setFilters: (value: { dateFrom: string; dateTo: string; category: string }) => void; onExport: (type: string) => void; exporting: string }) {
  const sumNew = (data?.customerTrend ?? []).reduce((sum, row) => sum + Number(row.new_customers ?? 0), 0)
  return <div className="analytics-dashboard"><section className="panel analytics-filter-panel"><div className="analytics-filters"><label>From<input type="date" value={filters.dateFrom} onChange={event => setFilters({ ...filters, dateFrom: event.target.value })} /></label><label>To<input type="date" value={filters.dateTo} onChange={event => setFilters({ ...filters, dateTo: event.target.value })} /></label><label>Category<select value={filters.category} onChange={event => setFilters({ ...filters, category: event.target.value })}><option value="all">All categories</option>{['cold','fever','combo','general'].map(category => <option value={category} key={category}>{category[0].toUpperCase() + category.slice(1)}</option>)}</select></label><div className="csv-actions">{['revenue','orders','products','inventory','delivery'].map(type => <button className="secondary-button" key={type} disabled={!!exporting} onClick={() => onExport(type)}>{exporting === type ? 'Preparing…' : `Export ${type}`}</button>)}</div></div></section>
    {!data ? <section className="panel chart-empty">Analytics will appear when data is loaded.</section> : <>
      <section className="stats-grid analytics-stats">{[
        { label: 'Paid revenue', value: money(data.summary.revenue), note: `${data.summary.paid_orders ?? 0} paid orders` },
        { label: 'Orders', value: data.summary.total_orders ?? 0, note: 'In selected period' },
        { label: 'Average paid order', value: money(data.summary.average_order_value), note: 'Paid orders only' },
        { label: 'Active customers', value: data.summary.active_customers ?? 0, note: `${data.summary.repeat_customers ?? 0} repeat customers` },
        { label: 'New customers', value: sumNew, note: 'Joined in selected period' },
        { label: 'Delivery completion', value: `${data.delivery.completionRate ?? 0}%`, note: `${data.delivery.completed ?? 0} completed assignments` },
      ].map(item => <article className="stat-card" key={item.label}><div className="stat-top"><span>{item.label}</span></div><strong className="stat-value analytics-stat-value">{String(item.value)}</strong><span className="stat-note">{item.note}</span></article>)}</section>
      <section className="analytics-grid"><TrendChart title="Revenue trend" subtitle="Paid revenue by order date" rows={data.revenueTrend} valueKey="revenue" moneyValues /><AnalyticsBarChart title="Order trends" subtitle="Daily orders in selected range" rows={data.orderTrend} valueKey="total" labelKey="date" /><AnalyticsBarChart title="Top products" subtitle="Units sold in selected range" rows={data.productPerformance.slice(0, 8)} valueKey="units_sold" labelKey="name" /><TrendChart title="Customer growth" subtitle="New customer registrations by date" rows={data.customerTrend} valueKey="new_customers" /></section>
      <section className="analytics-grid lower-analytics"><article className="analytics-panel"><div className="panel-heading"><div><h2>Inventory by category</h2><p>Current stock from store inventory records</p></div></div>{data.inventory.length ? <div className="table-wrap"><table><thead><tr><th>Category</th><th>Available</th><th>Reserved</th><th>Low stock products</th><th>Out of stock</th></tr></thead><tbody>{data.inventory.map(item => <tr key={String(item.category)}><td className="capitalize">{String(item.category)}</td><td>{String(item.available_stock)}</td><td>{String(item.reserved_stock)}</td><td>{String(item.low_stock_products)}</td><td>{String(item.out_of_stock_products)}</td></tr>)}</tbody></table></div> : <p className="chart-empty">No inventory data.</p>}</article><article className="analytics-panel"><div className="panel-heading"><div><h2>Delivery performance</h2><p>{String(data.delivery.totalAssignments ?? 0)} assignments · {String(data.delivery.rejected ?? 0)} rejected</p></div></div><div className="delivery-analytics"><strong>{data.delivery.averageCompletionMinutes ? `${data.delivery.averageCompletionMinutes} min` : '—'}</strong><span>Average assignment to delivery</span></div>{data.delivery.statuses?.map(row => <div className="snapshot-row" key={String(row.status)}><span className="capitalize">{String(row.status).replaceAll('_',' ')}</span><strong>{String(row.assignments)}</strong></div>)}</article><article className="analytics-panel"><div className="panel-heading"><div><h2>Product performance</h2><p>Units sold and paid revenue in selected period</p></div></div>{data.productPerformance.length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Units sold</th><th>Paid revenue</th></tr></thead><tbody>{data.productPerformance.map(item => <tr key={String(item.id)}><td>{String(item.name)}</td><td className="capitalize">{String(item.category)}</td><td>{String(item.units_sold)}</td><td>{money(item.revenue)}</td></tr>)}</tbody></table></div> : <p className="chart-empty">No product data.</p>}</article></section>
    </>}
  </div>
}

function AdminApp() {
  const [token, setToken] = useState(() => sessionStorage.getItem('cfo_admin_token') || '')
  const [user, setUser] = useState<User | null>(null)
  const [page, setPage] = useState('dashboard')
  const [stats, setStats] = useState<Stats | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [selectedProduct, setSelectedProduct] = useState<Row | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [productSearch, setProductSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [stockFilter, setStockFilter] = useState('all')
  const [editingProduct, setEditingProduct] = useState(false)
  const [addingProduct, setAddingProduct] = useState(false)
  const [productDraft, setProductDraft] = useState<ProductDraft>(emptyProduct)
  const [productBusy, setProductBusy] = useState(false)
  const [productMessage, setProductMessage] = useState('')
  const [productError, setProductError] = useState('')
  const [orderFilters, setOrderFilters] = useState({ search: '', status: 'all', paymentStatus: 'all', dateFrom: '', dateTo: '' })
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [orderDetails, setOrderDetails] = useState<OrderDetails | null>(null)
  const [orderDetailLoading, setOrderDetailLoading] = useState(false)
  const [orderDetailError, setOrderDetailError] = useState('')
  const [orderActionBusy, setOrderActionBusy] = useState(false)
  const [customerFilters, setCustomerFilters] = useState({ search: '', active: 'all', dateFrom: '', dateTo: '' })
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [customerDetails, setCustomerDetails] = useState<CustomerDetails | null>(null)
  const [customerDetailLoading, setCustomerDetailLoading] = useState(false)
  const [customerDetailError, setCustomerDetailError] = useState('')
  const [partnerFilters, setPartnerFilters] = useState({ search: '', availability: 'all', verification: 'all' })
  const [selectedPartnerId, setSelectedPartnerId] = useState('')
  const [partnerDetails, setPartnerDetails] = useState<PartnerDetails | null>(null)
  const [partnerDetailLoading, setPartnerDetailLoading] = useState(false)
  const [partnerDetailError, setPartnerDetailError] = useState('')
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [assignableOrders, setAssignableOrders] = useState<Row[]>([])
  const [assignmentBusy, setAssignmentBusy] = useState(false)
  const [assignmentError, setAssignmentError] = useState('')
  const [analyticsFilters, setAnalyticsFilters] = useState(() => ({ dateFrom: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), dateTo: new Date().toISOString().slice(0, 10), category: 'all' }))
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [analyticsExporting, setAnalyticsExporting] = useState('')
  const [approvalStatus, setApprovalStatus] = useState('pending_approval')
  const [analystDraft, setAnalystDraft] = useState({ name: '', email: '', phone: '', password: '' })
  const [analystMessage, setAnalystMessage] = useState('')
  const [analystActivity, setAnalystActivity] = useState<Row[]>([])

  const logout = useCallback(() => {
    sessionStorage.removeItem('cfo_admin_token')
    setToken('')
    setUser(null)
    setStats(null)
    setRows([])
  }, [])

  useEffect(() => {
    if (!token) return
    let alive = true
    request('/auth/me', token)
      .then(result => {
        if (!alive) return
        if (result.data.role !== 'admin') throw new Error('Administrator access required')
        setUser(result.data)
      })
      .catch(() => { if (alive) logout() })
    return () => { alive = false }
  }, [token, logout])

  useEffect(() => {
    if (!token || !user) return
    let alive = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        if (page === 'dashboard') {
          const result = await request('/admin/dashboard', token)
          if (alive) setStats(result.data)
        } else if (page === 'analytics') {
          const query = new URLSearchParams({ dateFrom: analyticsFilters.dateFrom, dateTo: analyticsFilters.dateTo, category: analyticsFilters.category === 'all' ? '' : analyticsFilters.category })
          const result = await request(`/admin/analytics?${query}`, token)
          if (alive) setAnalytics(result.data as AnalyticsData)
        } else {
          const paths: Record<string, string> = {
            orders: `/admin/orders?limit=50&offset=0&search=${encodeURIComponent(orderFilters.search)}&status=${orderFilters.status === 'all' ? '' : orderFilters.status}&paymentStatus=${orderFilters.paymentStatus === 'all' ? '' : orderFilters.paymentStatus}&dateFrom=${orderFilters.dateFrom}&dateTo=${orderFilters.dateTo}`,
            products: '/products',
            approvals: `/admin/product-submissions?status=${approvalStatus}`,
            analysts: '/admin/analysts',
            customers: `/admin/customers?limit=50&offset=0&search=${encodeURIComponent(customerFilters.search)}&active=${customerFilters.active === 'all' ? '' : customerFilters.active}&dateFrom=${customerFilters.dateFrom}&dateTo=${customerFilters.dateTo}`,
            delivery: '/admin/delivery-partners',
          }
          const result = await request(paths[page], token)
          if (alive) setRows(Array.isArray(result.data) ? result.data : [])
          if (page === 'analysts') {
            const activityResult = await request('/admin/analyst-activity?limit=20&offset=0', token)
            if (alive) setAnalystActivity(Array.isArray(activityResult.data) ? activityResult.data : [])
          }
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Unable to load data')
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    return () => { alive = false }
  }, [token, user, page, refresh, orderFilters, customerFilters, analyticsFilters, approvalStatus])

  useEffect(() => {
    if (!token || !selectedOrderId) return
    let alive = true
    const load = async () => {
      setOrderDetailLoading(true); setOrderDetailError('')
      try { const result = await request(`/admin/orders/${selectedOrderId}`, token); if (alive) setOrderDetails(result.data as OrderDetails) }
      catch (err) { if (alive) setOrderDetailError(err instanceof Error ? err.message : 'Unable to load order details') }
      finally { if (alive) setOrderDetailLoading(false) }
    }
    void load()
    return () => { alive = false }
  }, [token, selectedOrderId])

  useEffect(() => {
    if (!token || !selectedCustomerId) return
    let alive = true
    const load = async () => {
      setCustomerDetailLoading(true); setCustomerDetailError('')
      try { const result = await request(`/admin/customers/${selectedCustomerId}`, token); if (alive) setCustomerDetails(result.data as CustomerDetails) }
      catch (err) { if (alive) setCustomerDetailError(err instanceof Error ? err.message : 'Unable to load customer details') }
      finally { if (alive) setCustomerDetailLoading(false) }
    }
    void load()
    return () => { alive = false }
  }, [token, selectedCustomerId])

  useEffect(() => {
    if (!token || !selectedPartnerId) return
    let alive = true
    const load = async () => {
      setPartnerDetailLoading(true); setPartnerDetailError('')
      try { const result = await request(`/admin/delivery-partners/${selectedPartnerId}`, token); if (alive) setPartnerDetails(result.data as PartnerDetails) }
      catch (err) { if (alive) setPartnerDetailError(err instanceof Error ? err.message : 'Unable to load partner details') }
      finally { if (alive) setPartnerDetailLoading(false) }
    }
    void load()
    return () => { alive = false }
  }, [token, selectedPartnerId])

  async function openAssignmentModal() {
    setAssignmentOpen(true); setAssignmentError('')
    try {
      const result = await request('/admin/delivery-assignable-orders', token)
      setAssignableOrders(Array.isArray(result.data) ? result.data as Row[] : [])
    } catch (err) { setAssignmentError(err instanceof Error ? err.message : 'Unable to load eligible orders') }
  }

  function openOrder(id: string) {
    setOrderDetails(null); setOrderDetailError(''); setSelectedOrderId(id)
  }

  function openCustomer(id: string) {
    setCustomerDetails(null); setCustomerDetailError(''); setSelectedCustomerId(id)
  }

  function openPartner(id: string) {
    setPartnerDetails(null); setPartnerDetailError(''); setSelectedPartnerId(id)
  }

  async function assignPartner(orderId: string, deliveryPartnerUserId: string) {
    setAssignmentBusy(true); setAssignmentError('')
    try {
      await request('/delivery-assignments', token, { method: 'POST', body: JSON.stringify({ orderId, deliveryPartnerUserId }) })
      setAssignmentOpen(false); setSelectedPartnerId(deliveryPartnerUserId); setRefresh(value => value + 1)
    } catch (err) { setAssignmentError(err instanceof Error ? err.message : 'Unable to assign delivery partner') }
    finally { setAssignmentBusy(false) }
  }

  async function exportAnalytics(type: string) {
    setAnalyticsExporting(type); setError('')
    try {
      const query = new URLSearchParams({ type, dateFrom: analyticsFilters.dateFrom, dateTo: analyticsFilters.dateTo, category: analyticsFilters.category === 'all' ? '' : analyticsFilters.category })
      const response = await fetch(`${API}/admin/analytics/export?${query}`, { headers: { Authorization: `Bearer ${token}` } })
      if (!response.ok) { const body = await response.json(); throw new Error(body.message || 'Unable to export analytics') }
      const blob = await response.blob(); const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `cold-fever-${type}.csv`; anchor.click(); URL.revokeObjectURL(url)
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to export analytics') }
    finally { setAnalyticsExporting('') }
  }

  async function changeOrderStatus(status: 'confirmed' | 'preparing') {
    if (!selectedOrderId) return
    setOrderActionBusy(true); setOrderDetailError('')
    try {
      await request(`/orders/${selectedOrderId}/lifecycle`, token, { method: 'PATCH', body: JSON.stringify({ status }) })
      setRefresh(value => value + 1)
      const refreshed = await request(`/admin/orders/${selectedOrderId}`, token)
      setOrderDetails(refreshed.data as OrderDetails)
    } catch (err) { setOrderDetailError(err instanceof Error ? err.message : 'Unable to update order') }
    finally { setOrderActionBusy(false) }
  }

  async function cancelSelectedOrder() {
    if (!selectedOrderId) return
    setOrderActionBusy(true); setOrderDetailError('')
    try {
      await request(`/admin/orders/${selectedOrderId}/cancel`, token, { method: 'PATCH', body: JSON.stringify({ note: 'Cancelled by administrator' }) })
      setRefresh(value => value + 1)
      const refreshed = await request(`/admin/orders/${selectedOrderId}`, token)
      setOrderDetails(refreshed.data as OrderDetails)
    } catch (err) { setOrderDetailError(err instanceof Error ? err.message : 'Unable to cancel order') }
    finally { setOrderActionBusy(false) }
  }

  function login(newToken: string, newUser: User) {
    sessionStorage.setItem('cfo_admin_token', newToken)
    setToken(newToken)
    setUser(newUser)
  }

  function draftFromProduct(product: Row): ProductDraft {
    return { name: String(product.name ?? ''), description: String(product.description ?? ''), price: String(product.price ?? ''), stock: String(product.stock ?? 0), category: String(product.category ?? 'general') }
  }

  async function saveProduct(event: React.FormEvent) {
    event.preventDefault()
    const name = productDraft.name.trim()
    const price = productDraft.price.trim()
    const stock = Number(productDraft.stock)
    if (!name) { setProductError('Enter a product name.'); return }
    if (!/^(?!0+(\.0{1,2})?$)[0-9]+(\.[0-9]{1,2})?$/.test(price)) { setProductError('Enter a price greater than zero with up to two decimal places.'); return }
    if (!Number.isInteger(stock) || stock < 0) { setProductError('Stock must be a whole number of zero or more.'); return }
    setProductBusy(true); setProductError(''); setProductMessage('')
    try {
      const payload = { name, description: productDraft.description, price, stock, category: productDraft.category }
      const result = await request(addingProduct ? '/products' : `/products/${String(selectedProduct?.id)}`, token, { method: addingProduct ? 'POST' : 'PATCH', body: JSON.stringify(payload) })
      const saved = result.data as Row
      setRows(current => addingProduct ? [saved, ...current] : current.map(row => row.id === saved.id ? saved : row))
      setSelectedProduct(saved)
      setAddingProduct(false); setEditingProduct(false); setProductMessage('Product saved successfully.')
    } catch (err) { setProductError(err instanceof Error ? err.message : 'Unable to save product.') }
    finally { setProductBusy(false) }
  }

  async function reviewSubmission(id: string, action: 'approve' | 'reject' | 'corrections' | 'publish') {
    const note = ['reject', 'corrections'].includes(action) ? window.prompt('Enter the reason to send to the analyst:')?.trim() : undefined
    if (['reject', 'corrections'].includes(action) && !note) return
    setLoading(true); setError('')
    try {
      await request(`/admin/product-submissions/${id}`, token, { method: 'PATCH', body: JSON.stringify({ action, ...(note ? { note } : {}) }) })
      setRefresh(v => v + 1)
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update product review') }
    finally { setLoading(false) }
  }

  async function createAnalyst(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(''); setAnalystMessage('')
    try {
      await request('/admin/analysts', token, { method: 'POST', body: JSON.stringify(analystDraft) })
      setAnalystDraft({ name: '', email: '', phone: '', password: '' }); setAnalystMessage('Analyst account created. Share the initial password securely.'); setRefresh(v => v + 1)
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to create analyst account') }
    finally { setLoading(false) }
  }

  async function updateAnalyst(id: string, payload: Record<string, unknown>) {
    setLoading(true); setError('')
    try { await request(`/admin/analysts/${id}`, token, { method: 'PATCH', body: JSON.stringify(payload) }); setRefresh(v => v + 1) }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to update analyst') }
    finally { setLoading(false) }
  }

  async function deactivateSelectedProduct() {
    if (!selectedProduct) return
    setProductBusy(true); setProductError(''); setProductMessage('')
    try {
      const result = await request(`/products/${String(selectedProduct.id)}`, token, { method: 'DELETE' })
      setRows(current => current.map(row => row.id === selectedProduct.id ? result.data as Row : row))
      setSelectedProduct(result.data as Row); setProductMessage('Product deactivated.')
    } catch (err) { setProductError(err instanceof Error ? err.message : 'Unable to deactivate product.') }
    finally { setProductBusy(false) }
  }

  if (!token || !user) return <Login onLogin={login} />

  const titles: Record<string, string> = {
    dashboard: 'Overview', analytics: 'Analyst dashboard', orders: 'Order management', products: 'Product catalogue', approvals: 'Product approvals', analysts: 'Analyst accounts',
    customers: 'Customers', delivery: 'Delivery partners',
  }

  const columns: Record<string, { key: string; label: string }[]> = {
    orders: [
      { key: 'id', label: 'Order ID' }, { key: 'customer_name', label: 'Customer' },
      { key: 'store_name', label: 'Dark store' }, { key: 'total_amount', label: 'Amount' },
      { key: 'status', label: 'Order status' }, { key: 'payment_status', label: 'Payment' },
      { key: 'created_at', label: 'Date' },
    ],
    products: [
      { key: 'name', label: 'Product' }, { key: 'category', label: 'Category' },
      { key: 'price', label: 'Price' }, { key: 'stock', label: 'Stock' },
      { key: 'isActive', label: 'Active' },
    ],
    customers: [
      { key: 'name', label: 'Customer' }, { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' }, { key: 'order_count', label: 'Orders' },
      { key: 'total_paid', label: 'Paid spend' }, { key: 'last_order_at', label: 'Last order' },
      { key: 'created_at', label: 'Joined' }, { key: 'is_active', label: 'Active' },
    ],
    delivery: [
      { key: 'name', label: 'Partner' }, { key: 'phone', label: 'Phone' },
      { key: 'vehicle_type', label: 'Vehicle' }, { key: 'vehicle_number', label: 'Vehicle number' },
      { key: 'is_verified', label: 'Verified' }, { key: 'is_available', label: 'Available' },
      { key: 'active_deliveries', label: 'Active deliveries' }, { key: 'completed_deliveries', label: 'Completed' },
    ],
  }

  function cell(row: Row, key: string) {
    const value = row[key]
    if (key === 'id') return String(value || '').slice(0, 8).toUpperCase()
    if (key === 'total_amount' || key === 'price') return money(value)
    if (key.endsWith('_at')) return date(value)
    if (typeof value === 'boolean') return value ? 'Yes' : 'No'
    if (value === null || value === undefined || value === '') return '—'
    return String(value)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="side-brand"><div className="brand-mark small">C<span>+</span></div><div><strong>cold fever</strong><small>OTC ADMIN</small></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          {nav.map(item => (
            <button key={item.id} className={page === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(item.id); setError('') }}>
              <span className="nav-icon">{item.icon}</span>{item.label}
              {item.id === 'orders' && stats?.active_orders ? <span className="nav-count">{stats.active_orders}</span> : null}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span>✳</span><strong>Need a hand?</strong><p>Your operations workspace, all in one place.</p></div>
          <button className="profile-button" onClick={logout}><div className="avatar">{user.name?.charAt(0).toUpperCase() || 'A'}</div><div className="profile-info"><strong>{user.name}</strong><small>Administrator</small></div><span className="logout-icon">↗</span></button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>{titles[page]}</strong></div>
          <div className="top-actions"><span className="live-status"><i /> System connected</span><button className="icon-button" title="Refresh data" onClick={() => setRefresh(v => v + 1)}>↻</button><div className="top-avatar">{user.name?.charAt(0).toUpperCase() || 'A'}</div></div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div><p className="eyebrow">COLD FEVER OTC / OPERATIONS</p><h1>{titles[page]}</h1><p className="muted">{page === 'dashboard' ? 'Here’s what’s happening across your operations today.' : page === 'analytics' ? 'Explore live revenue, orders, products, customers, inventory and delivery performance.' : `Monitor and manage your ${titles[page].toLowerCase()}.`}</p></div>
            <div className="heading-actions">{page === 'products' && <button className="primary-button add-product-button" onClick={() => { setSelectedProduct(null); setProductDraft(emptyProduct); setProductError(''); setProductMessage(''); setAddingProduct(true) }}>＋ Add product</button>}{page === 'delivery' && <button className="primary-button add-product-button" onClick={openAssignmentModal}>＋ Assign delivery</button>}<button className="secondary-button" onClick={() => setRefresh(v => v + 1)}>↻ <span>Refresh</span></button></div>
          </div>

          {error && <div className="error-banner"><span>{error}</span><button onClick={() => setRefresh(v => v + 1)}>Try again</button></div>}
          {loading && <div className="loading-line"><span /> Loading live data…</div>}

          {page === 'dashboard' && (
            <>
              <section className="welcome-strip"><div><span className="welcome-icon">✳</span><div><strong>Your operations at a glance</strong><p>Live insights from your Cold Fever OTC database.</p></div></div><span className="welcome-date">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span></section>
              <div className="section-title"><div><h2>Business overview</h2><p>Key performance indicators</p></div><span className="data-label"><i /> LIVE DATA</span></div>
              <section className="stats-grid">
                {[
                  { label: 'Total customers', value: stats?.total_customers, icon: '♙', tone: 'blue', note: 'Registered customers' },
                  { label: 'Active products', value: stats?.active_products, icon: '◇', tone: 'violet', note: 'Available in catalogue' },
                  { label: 'Total orders', value: stats?.total_orders, icon: '▤', tone: 'orange', note: 'All-time orders' },
                  { label: 'Active orders', value: stats?.active_orders, icon: '⌁', tone: 'green', note: 'Currently in progress' },
                  { label: 'Total revenue', value: stats ? money(stats.total_revenue) : undefined, icon: '₹', tone: 'green', note: 'Paid orders only' },
                  { label: 'Verified partners', value: stats?.verified_delivery_partners, icon: '♧', tone: 'blue', note: 'Approved delivery team' },
                  { label: 'Active dark stores', value: stats?.active_dark_stores, icon: '⌂', tone: 'violet', note: 'Operational locations' },
                ].map(item => (
                  <article className="stat-card" key={item.label}><div className="stat-top"><span>{item.label}</span><span className={`stat-icon ${item.tone}`}>{item.icon}</span></div><strong className="stat-value">{item.value === undefined ? '—' : item.value}</strong><span className="stat-note">{item.note}</span></article>
                ))}
              </section>
              <section className="bottom-grid"><article className="panel"><div className="panel-heading"><div><h2>Operations snapshot</h2><p>Your current platform footprint</p></div><span className="panel-symbol">◫</span></div><div className="snapshot-row"><span>Orders in progress</span><strong>{stats?.active_orders ?? '—'}</strong></div><div className="snapshot-row"><span>Active catalogue items</span><strong>{stats?.active_products ?? '—'}</strong></div><div className="snapshot-row"><span>Verified delivery partners</span><strong>{stats?.verified_delivery_partners ?? '—'}</strong></div></article><article className="panel highlight-panel"><span className="highlight-kicker">BUILT FOR QUICK RELIEF</span><h2>Care that moves<br />at your pace.</h2><p>Manage your catalogue, customers and fulfilment from one operational command centre.</p><button onClick={() => setPage('orders')}>Explore orders <span>→</span></button><div className="highlight-decoration">✳</div></article></section>
            </>
          )}

          {page === 'analytics' && <AnalyticsDashboard data={analytics} filters={analyticsFilters} setFilters={setAnalyticsFilters} onExport={exportAnalytics} exporting={analyticsExporting} />}

          {page === 'approvals' && <section className="panel table-panel"><div className="panel-heading"><div><h2>Product review queue</h2><p>Approvals and publication are performed by authorized staff.</p></div><select aria-label="Filter product review status" value={approvalStatus} onChange={e => setApprovalStatus(e.target.value)}>{['pending_approval','approved','rejected','draft'].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></div>{rows.length ? <div className="approval-cards">{rows.map(row => <article className="approval-card" key={String(row.id)}><div className="approval-card-main"><div><p className="eyebrow">{String(row.category)} · SKU {String(row.sku ?? '—')}</p><h3>{String(row.name)}</h3><p>{String(row.brand ?? 'Brand not provided')} · {money(row.price)}</p><p>{String(row.description ?? 'No product description supplied.')}</p>{Boolean(row.safety_information) && <p><strong>Warnings:</strong> {String(row.safety_information)}</p>}<small>Submitted by {String(row.analyst_name ?? 'Analyst')} · {date(row.created_at)}</small>{Boolean(row.rejection_reason) && <div className="error-message">Reason: {String(row.rejection_reason)}</div>}</div><span className="status-pill capitalize">{String(row.approval_status).replaceAll('_',' ')}</span></div><div className="approval-actions">{approvalStatus === 'pending_approval' && <><button className="primary-button" disabled={loading} onClick={() => void reviewSubmission(String(row.id), 'approve')}>Approve</button><button className="secondary-button" disabled={loading} onClick={() => void reviewSubmission(String(row.id), 'corrections')}>Request corrections</button><button className="secondary-button danger-button" disabled={loading} onClick={() => void reviewSubmission(String(row.id), 'reject')}>Reject</button></>}{approvalStatus === 'approved' && <button className="primary-button" disabled={loading} onClick={() => void reviewSubmission(String(row.id), 'publish')}>Publish to storefront</button>}</div></article>)}</div> : <div className="empty-state"><span>✓</span><strong>No products in this review queue</strong><p>Submitted products will appear here.</p></div>}</section>}

          {page === 'analysts' && <section className="analyst-admin-grid"><article className="panel analyst-admin-create"><div className="panel-heading"><div><h2>Create analyst account</h2><p>Analyst roles are assigned only by administrators.</p></div></div>{analystMessage && <div className="success-message">{analystMessage}</div>}<form className="product-editor" onSubmit={createAnalyst}><label>Full name<input required minLength={2} maxLength={100} value={analystDraft.name} onChange={e => setAnalystDraft(v => ({ ...v, name: e.target.value }))} /></label><label>Email address<input type="email" required value={analystDraft.email} onChange={e => setAnalystDraft(v => ({ ...v, email: e.target.value }))} /></label><label>Phone number<input type="tel" pattern="[0-9]{10,15}" required value={analystDraft.phone} onChange={e => setAnalystDraft(v => ({ ...v, phone: e.target.value }))} /></label><label>Temporary password<input type="password" required minLength={8} maxLength={72} value={analystDraft.password} onChange={e => setAnalystDraft(v => ({ ...v, password: e.target.value }))} /></label><p className="muted">The analyst can change this password from their profile. Do not send it in an unprotected message.</p><button className="primary-button" disabled={loading}>{loading ? 'Creating…' : 'Create analyst'}</button></form></article><article className="panel table-panel"><div className="panel-heading"><div><h2>Analyst team</h2><p>Active status and current permissions</p></div><span className="data-label"><i /> LIVE DATA</span></div>{rows.length ? <div className="table-wrap"><table><thead><tr><th>Analyst</th><th>Account</th><th>Permissions</th><th>Access</th></tr></thead><tbody>{rows.map(row => { const permissions = (row.analyst_permissions || {}) as Record<string, boolean>; return <tr key={String(row.id)}><td><strong>{String(row.name)}</strong><small>{String(row.email)} · {String(row.phone)}</small></td><td>{row.is_active ? 'Active' : 'Inactive'}<button className="inline-action" disabled={loading} onClick={() => void updateAnalyst(String(row.id), { isActive: !row.is_active })}>{row.is_active ? 'Deactivate' : 'Activate'}</button></td><td><div className="analyst-permissions">{['catalog','inventory','imports','reports'].map(permission => <label key={permission}><input type="checkbox" checked={permissions[permission] === true} disabled={loading || !row.is_active} onChange={e => void updateAnalyst(String(row.id), { permissions: { [permission]: e.target.checked } })} />{permission}</label>)}</div></td><td>{date(row.created_at)}</td></tr> })}</tbody></table></div> : <div className="empty-state"><strong>No analyst accounts yet</strong><p>Create an account to start the analyst workspace.</p></div>}</article><article className="panel analyst-activity-panel"><div className="panel-heading"><div><h2>Recent analyst activity</h2><p>Product lifecycle changes by team members</p></div></div>{analystActivity.map((item,i) => <div className="admin-analyst-event" key={String(item.id || i)}><b>{String(item.analyst_name)} · {String(item.new_status).replaceAll('_',' ')}</b><span>{String(item.product_name || 'Product')} · {date(item.created_at)}{item.note ? ` · ${String(item.note)}` : ''}</span></div>)}</article></section>}

          {page !== 'dashboard' && page !== 'analytics' && page !== 'approvals' && page !== 'analysts' && (
            <section className="panel table-panel">
              <div className="panel-heading"><div><h2>{titles[page]}</h2><p>{rows.length} record{rows.length === 1 ? '' : 's'} returned by the API</p></div><span className="data-label"><i /> LIVE DATA</span></div>
              {page === 'products' && <div className="product-filters"><input aria-label="Search products" placeholder="Search products…" value={productSearch} onChange={event => setProductSearch(event.target.value)} /><select aria-label="Filter by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{['cold','fever','combo','general'].map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select><select aria-label="Filter by stock" value={stockFilter} onChange={event => setStockFilter(event.target.value)}><option value="all">All stock levels</option><option value="in">In stock</option><option value="low">Low stock (1–10)</option><option value="out">Out of stock</option></select></div>}
              {page === 'orders' && <div className="order-filters"><input aria-label="Search orders" placeholder="Search order, customer, email, phone…" value={orderFilters.search} onChange={event => setOrderFilters(value => ({ ...value, search: event.target.value }))} /><select aria-label="Filter order status" value={orderFilters.status} onChange={event => setOrderFilters(value => ({ ...value, status: event.target.value }))}><option value="all">All order statuses</option>{['pending','confirmed','preparing','out_for_delivery','delivered','cancelled'].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select><select aria-label="Filter payment status" value={orderFilters.paymentStatus} onChange={event => setOrderFilters(value => ({ ...value, paymentStatus: event.target.value }))}><option value="all">All payment statuses</option>{['pending','paid','failed','refunded'].map(value => <option key={value} value={value}>{value}</option>)}</select><label>From<input type="date" value={orderFilters.dateFrom} onChange={event => setOrderFilters(value => ({ ...value, dateFrom: event.target.value }))} /></label><label>To<input type="date" value={orderFilters.dateTo} onChange={event => setOrderFilters(value => ({ ...value, dateTo: event.target.value }))} /></label></div>}
              {page === 'customers' && <div className="order-filters"><input aria-label="Search customers" placeholder="Search name, email, phone…" value={customerFilters.search} onChange={event => setCustomerFilters(value => ({ ...value, search: event.target.value }))} /><select aria-label="Filter customer account" value={customerFilters.active} onChange={event => setCustomerFilters(value => ({ ...value, active: event.target.value }))}><option value="all">All accounts</option><option value="active">Active accounts</option><option value="inactive">Inactive accounts</option></select><label>Joined from<input type="date" value={customerFilters.dateFrom} onChange={event => setCustomerFilters(value => ({ ...value, dateFrom: event.target.value }))} /></label><label>Joined to<input type="date" value={customerFilters.dateTo} onChange={event => setCustomerFilters(value => ({ ...value, dateTo: event.target.value }))} /></label></div>}
              {page === 'delivery' && <div className="order-filters"><input aria-label="Search delivery partners" placeholder="Search name, email, phone, vehicle…" value={partnerFilters.search} onChange={event => setPartnerFilters(value => ({ ...value, search: event.target.value }))} /><select aria-label="Filter partner availability" value={partnerFilters.availability} onChange={event => setPartnerFilters(value => ({ ...value, availability: event.target.value }))}><option value="all">All availability</option><option value="available">Available</option><option value="unavailable">Unavailable</option></select><select aria-label="Filter partner verification" value={partnerFilters.verification} onChange={event => setPartnerFilters(value => ({ ...value, verification: event.target.value }))}><option value="all">All verification</option><option value="verified">Verified</option><option value="unverified">Not verified</option></select></div>}
              {rows.length === 0 && !loading && !error ? <div className="empty-state"><span>◇</span><strong>No records found</strong><p>There is no data to display in this section yet.</p></div> : (
                <div className="table-wrap"><table><thead><tr>{(columns[page] || []).map(col => <th key={col.key}>{col.label}</th>)}</tr></thead><tbody>{rows.filter(row => page === 'products' ? (String(row.name ?? '').toLowerCase().includes(productSearch.toLowerCase()) && (categoryFilter === 'all' || row.category === categoryFilter) && (stockFilter === 'all' || (stockFilter === 'out' ? Number(row.stock) === 0 : stockFilter === 'low' ? Number(row.stock) > 0 && Number(row.stock) <= 10 : Number(row.stock) > 10))) : page === 'delivery' ? (['name','email','phone','vehicle_type','vehicle_number'].some(key => String(row[key] ?? '').toLowerCase().includes(partnerFilters.search.toLowerCase())) && (partnerFilters.availability === 'all' || (partnerFilters.availability === 'available' ? row.is_available === true : row.is_available === false)) && (partnerFilters.verification === 'all' || (partnerFilters.verification === 'verified' ? row.is_verified === true : row.is_verified === false))) : true).map((row, index) => (
  <tr
    key={String(row.id || row.profile_id || index)}
                    className={page === 'products' || page === 'orders' || page === 'customers' || page === 'delivery' ? 'clickable-row' : ''}
    onClick={() => {
      if (page === 'products') setSelectedProduct(row)
                      if (page === 'orders') openOrder(String(row.id ?? ''))
                      if (page === 'customers') openCustomer(String(row.id ?? ''))
                      if (page === 'delivery') openPartner(String(row.user_id ?? ''))
    }}
                    tabIndex={page === 'products' || page === 'orders' || page === 'customers' || page === 'delivery' ? 0 : undefined}
    onKeyDown={event => {
      if (page === 'products' && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault()
        setSelectedProduct(row)
      }
                      if (page === 'orders' && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openOrder(String(row.id ?? '')) }
                      if (page === 'customers' && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openCustomer(String(row.id ?? '')) }
                      if (page === 'delivery' && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openPartner(String(row.user_id ?? '')) }
    }}
  >
    {(columns[page] || []).map(col => (
      <td key={col.key}>{cell(row, col.key)}</td>
    ))}
  </tr>
))}</tbody></table></div>
              )}
            </section>
          )}
{selectedProduct && page === 'products' && (
  <div
    className="product-modal-overlay"
    onClick={() => setSelectedProduct(null)}
  >
    <section
      className="product-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={event => event.stopPropagation()}
    >
      <div className="product-modal-header">
        <div>
          <p className="eyebrow">PRODUCT DETAILS</p>
          <h2 id="product-modal-title">
            {String(selectedProduct.name ?? 'Product')}
          </h2>
        </div>

        <button
          className="icon-button"
          onClick={() => setSelectedProduct(null)}
          aria-label="Close product details"
        >
          ✕
        </button>
      </div>

          {editingProduct ? <ProductEditor draft={productDraft} setDraft={setProductDraft} onSubmit={saveProduct} busy={productBusy} error={productError} onCancel={() => { setEditingProduct(false); setProductError('') }} /> : <div className="product-details-grid">
        <div className="product-detail-item">
          <span>Category</span>
          <strong>{String(selectedProduct.category ?? '—')}</strong>
        </div>
        <div className="product-detail-item">
          <span>Price</span>
          <strong>{money(selectedProduct.price)}</strong>
        </div>

        <div className="product-detail-item">
          <span>Available stock</span>
          <strong>{String(selectedProduct.stock ?? '—')}</strong>
        </div>

        <div className="product-detail-item">
          <span>Active status</span>
          <strong>
            {(selectedProduct.isActive ?? selectedProduct.is_active) === true
              ? 'Active'
              : (selectedProduct.isActive ?? selectedProduct.is_active) === false
                ? 'Inactive'
                : '—'}
          </strong>
        </div>

        <div className="product-detail-item full-width">
          <span>Description</span>
          <strong>
            {String(selectedProduct.description ?? 'No description available.')}
          </strong>
        </div>

        <div className="product-detail-item full-width">
          <span>Product ID</span>
          <strong>{String(selectedProduct.id ?? '—')}</strong>
        </div>
      </div>}
      {!editingProduct && <>{productMessage && <div className="success-message">{productMessage}</div>}{productError && <div className="error-message">{productError}</div>}</>}

      <div className="product-modal-footer">
        {!editingProduct && <><button className="secondary-button" disabled={productBusy || selectedProduct.isActive === false || selectedProduct.is_active === false} onClick={() => { setProductDraft(draftFromProduct(selectedProduct)); setProductError(''); setProductMessage(''); setEditingProduct(true) }}>Edit product</button><button className="secondary-button danger-button" disabled={productBusy || selectedProduct.isActive === false || selectedProduct.is_active === false} onClick={deactivateSelectedProduct}>{productBusy ? 'Working…' : 'Deactivate'}</button></>}
        <button
          className="primary-button"
          onClick={() => setSelectedProduct(null)}
        >
          Close details
        </button>
      </div>
    </section>
  </div>
)}
{addingProduct && <ProductModal title="Add product" onClose={() => { if (!productBusy) setAddingProduct(false) }}><ProductEditor draft={productDraft} setDraft={setProductDraft} onSubmit={saveProduct} busy={productBusy} error={productError} onCancel={() => setAddingProduct(false)} /></ProductModal>}
{page === 'orders' && selectedOrderId && <OrderModal order={orderDetails} loading={orderDetailLoading} error={orderDetailError} busy={orderActionBusy} onClose={() => setSelectedOrderId('')} onStatus={changeOrderStatus} onCancelOrder={cancelSelectedOrder} />}
{page === 'customers' && selectedCustomerId && <CustomerModal customer={customerDetails} loading={customerDetailLoading} error={customerDetailError} onClose={() => setSelectedCustomerId('')} />}
{page === 'delivery' && selectedPartnerId && <PartnerModal partner={partnerDetails} loading={partnerDetailLoading} error={partnerDetailError} onClose={() => setSelectedPartnerId('')} />}
{page === 'delivery' && assignmentOpen && <AssignmentModal partners={rows} orders={assignableOrders} busy={assignmentBusy} error={assignmentError} onClose={() => { if (!assignmentBusy) setAssignmentOpen(false) }} onAssign={assignPartner} />}
          <footer className="footer"><span>© 2026 Cold Fever OTC</span><span>Healthcare operations, simplified.</span></footer>
        </div>
      </main>
    </div>
  )
}

// export default function App() {
//   if (window.location.pathname === '/analyst' || window.location.pathname.startsWith('/analyst/')) return <AnalystPortal />
//   return window.location.pathname === '/shop' || window.location.pathname.startsWith('/shop/')
//     ? <CustomerStorefront />
//     : <AdminApp />
// }
export default function App() {
  const path = window.location.pathname;

  if (path === "/analyst" || path.startsWith("/analyst/")) {
    return <AnalystPortal />;
  }

  if (path === "/admin" || path.startsWith("/admin/")) {
    return <AdminApp />;
  }

  return <CustomerStorefront />;
}
