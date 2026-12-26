import { useEffect, useMemo, useState, type FormEvent } from 'react'
import './AnalystPortal.css'

const API = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? ''
type Obj = Record<string, unknown>
type Analyst = { id: string; name: string; email: string; phone: string; role: string; analyst_permissions: Record<string, boolean> }
type Product = Obj & { id: string; name: string; category: string; approval_status: string; price: string; image_url?: string | null }
const PERMISSIONS = ['catalog', 'inventory', 'imports', 'reports']
const expiryWarningThreshold = Date.now() + 60 * 86400000
const LABELS: Record<string, string> = { catalog: 'Medicine catalog', inventory: 'Inventory', imports: 'Bulk imports', reports: 'Reports' }
const FIELDS: Array<{ key: string; label: string; required?: boolean; area?: boolean }> = [
  { key: 'name', label: 'Medicine name', required: true }, { key: 'category', label: 'Category', required: true },
  { key: 'brand', label: 'Brand', required: true }, { key: 'manufacturer', label: 'Manufacturer' },
  { key: 'sku', label: 'SKU', required: true }, { key: 'barcode', label: 'Barcode' },
  { key: 'dosage_form', label: 'Dosage form' }, { key: 'strength', label: 'Strength' },
  { key: 'composition', label: 'Composition', area: true }, { key: 'pack_size', label: 'Pack size' },
  { key: 'mrp', label: 'MRP (₹)' }, { key: 'price', label: 'Selling price (₹)', required: true },
  { key: 'description', label: 'Product description', area: true }, { key: 'storage_instructions', label: 'Storage instructions', area: true },
  { key: 'expiry_date', label: 'Expiry date' }, { key: 'safety_information', label: 'Warnings and regulatory information', area: true },
]
const blankProduct = Object.fromEntries(FIELDS.map(field => [field.key, field.key === 'category' ? 'general' : ''])) as Record<string, string>
const money = (value: unknown) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0))
const stamp = (value: unknown) => value ? new Date(String(value)).toLocaleString('en-IN') : '—'

async function request(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, { ...init, headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } })
  const body = response.headers.get('content-type')?.includes('json') ? await response.json() : null
  if (!response.ok) throw new Error(body?.message || `Request failed (${response.status})`)
  return body
}

function imageSrc(value: unknown) { return typeof value === 'string' && value.startsWith('/uploads/') ? `${API}${value}` : '' }

export default function AnalystPortal() {
  const [token, setToken] = useState(() => sessionStorage.getItem('cfo_analyst_token') || '')
  const [user, setUser] = useState<Analyst | null>(null)
  const [page, setPage] = useState(() => window.location.pathname.replace('/analyst/', '').replace('/analyst', '') || 'overview')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [login, setLogin] = useState({ email: '', password: '' })
  const [dashboard, setDashboard] = useState<Obj | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [productCount, setProductCount] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [offset, setOffset] = useState(0)
  const [draft, setDraft] = useState(blankProduct)
  const [editId, setEditId] = useState('')
  const [imageData, setImageData] = useState('')
  const [stores, setStores] = useState<Obj[]>([])
  const [storeId, setStoreId] = useState('')
  const [inventory, setInventory] = useState<Obj[]>([])
  const [inventoryProducts, setInventoryProducts] = useState<Product[]>([]);
  const [inventoryProductId, setInventoryProductId] = useState("");
  const [adjustment, setAdjustment] = useState<Record<string, string>>({})
  const [csv, setCsv] = useState('')
  const [csvName, setCsvName] = useState('')
  const [preview, setPreview] = useState<{ rows: Array<{ rowNumber: number; data: Record<string, string> }>; errors: Array<{ rowNumber: number; reason: string }>; validCount: number; totalRows: number } | null>(null)
  const [importRuns, setImportRuns] = useState<Obj[]>([])
  const [submissions, setSubmissions] = useState<Obj[]>([])
  const [reports, setReports] = useState<Obj[]>([])
  const [activity, setActivity] = useState<Obj[]>([])
  const [notifications, setNotifications] = useState<Obj[]>([])
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [reportFilters, setReportFilters] = useState({ dateFrom: '', dateTo: '', analystId: '', category: '' })

  const go = (next: string) => { setPage(next); window.history.pushState({}, '', next === 'overview' ? '/analyst' : `/analyst/${next}`); setError(''); setNotice('') }
  useEffect(() => { const pop = () => setPage(window.location.pathname.replace('/analyst/', '').replace('/analyst', '') || 'overview'); window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop) }, [])
  useEffect(() => {
    if (!token) return
    let live = true
    request('/analyst/profile', token).then(r => { if (live) setUser(r.data as Analyst) }).catch(e => { if (live) { setError(e.message); sessionStorage.removeItem('cfo_analyst_token'); setToken('') } })
    return () => { live = false }
  }, [token])
  useEffect(() => {
    if (!token || !user) return
    let live = true
    const load = async () => {
      setBusy(true); setError('')
      try {
        if (page === 'overview') { const r = await request('/analyst/dashboard', token); if (live) setDashboard(r.data) }
        if (page === 'catalog') { const q = new URLSearchParams({ limit: '20', offset: String(offset), search, category, status }); const r = await request(`/analyst/products?${q}`, token); if (live) { setProducts(r.data); setProductCount(r.total) } }
        if (page === "inventory") {
          const [s, h, p] = await Promise.all([
           request("/stores", token),
           request("/analyst/inventory/history?limit=50", token),
           request(
             "/analyst/products?limit=100&offset=0&status=published",
             token,
            ),
          ]);
         if (live) {
           setStores((s.stores || []).filter((x: Obj) => x.activeStatus));
           setActivity(h.data);
           setInventoryProducts(p.data || []);
         }
       }
        if (page === 'reports') { const q = new URLSearchParams(Object.entries(reportFilters).filter(([,v]) => v)); const r = await request(`/analyst/reports?${q}`, token); if (live) setReports(r.data) }
        if (page === 'approvals') { const r = await request('/analyst/submissions', token); if (live) setSubmissions(r.data) }
        if (page === 'imports') { const r = await request('/analyst/import/history', token); if (live) setImportRuns(r.data) }
        if (page === 'activity') { const r = await request('/analyst/activity', token); if (live) setActivity(r.data) }
        if (page === 'notifications') { const r = await request('/notifications?limit=50', token); if (live) setNotifications(r.data) }
      } catch (e) { if (live) setError(e instanceof Error ? e.message : 'Unable to load this page') }
      finally { if (live) setBusy(false) }
    }
    void load(); return () => { live = false }
  }, [page, token, user, offset, search, category, status, reportFilters])
  useEffect(() => {
    if (!token || page !== 'inventory' || !storeId) return
    let live = true
    request(`/analyst/stores/${storeId}/inventory`, token).then(r => { if (live) setInventory(r.data) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [token, page, storeId])

  const permissions = user?.analyst_permissions || {}
  const nav = useMemo(() => [
    { id: 'overview', icon: '◫', label: 'Overview' }, { id: 'catalog', icon: '◇', label: 'Medicine catalog', permission: 'catalog' },
    { id: 'add', icon: '＋', label: 'Add new medicine', permission: 'catalog' }, { id: 'approvals', icon: '✓', label: 'Product approvals' },
    { id: 'inventory', icon: '▦', label: 'Inventory', permission: 'inventory' }, { id: 'imports', icon: '⇧', label: 'Bulk import', permission: 'imports' },
    { id: 'reports', icon: '▥', label: 'Reports & analytics', permission: 'reports' }, { id: 'activity', icon: '◷', label: 'Activity history' },
    { id: 'notifications', icon: '♧', label: 'Notifications' }, { id: 'profile', icon: '♙', label: 'My profile' },
  ], [])

  async function submitLogin(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const r = await request('/auth/login', '', { method: 'POST', body: JSON.stringify(login) })
      if (r.data.user.role !== 'analyst') throw new Error('This login is not an analyst account. Ask an administrator to create or activate your analyst access.')
      const profile = await request('/analyst/profile', r.data.token)
      sessionStorage.setItem('cfo_analyst_token', r.data.token); setToken(r.data.token); setUser(profile.data)
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to sign in') } finally { setBusy(false) }
  }
  function signOut() { sessionStorage.removeItem('cfo_analyst_token'); setToken(''); setUser(null); window.history.pushState({}, '', '/analyst'); setPage('overview') }
  function newProduct() { setDraft(blankProduct); setEditId(''); setImageData(''); go('add') }
  async function saveProduct(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      let imageUrl = draft.image_url || ''
      if (imageData) { const saved = await request('/analyst/uploads/product-image', token, { method: 'POST', body: JSON.stringify({ dataUrl: imageData }) }); imageUrl = saved.data.imageUrl }
      const payload: Record<string, unknown> = { ...draft, price: draft.price, mrp: draft.mrp || null, stock: 0, expiry_date: draft.expiry_date || null, image_url: imageUrl || null }
      const response = await request(editId ? `/analyst/products/${editId}` : '/analyst/products', token, { method: editId ? 'PATCH' : 'POST', body: JSON.stringify(payload) })
      setDraft({ ...blankProduct, ...Object.fromEntries(FIELDS.map(f => [f.key, String(response.data[f.key] ?? '')])) }); setEditId(response.data.id); go('catalog'); setNotice('Draft saved. Submit it for review when product information is complete.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save product') } finally { setBusy(false) }
  }
    async function editProduct(product: Product) {
  setBusy(true)
  try {
    const r = await request(`/analyst/products/${product.id}`, token)

    const productDraft = Object.fromEntries(
      FIELDS.map(f => [
        f.key,
        String(r.data.product[f.key] ?? '')
      ])
    )

    if (productDraft.expiry_date) {
      productDraft.expiry_date = productDraft.expiry_date.slice(0, 10)
    }

    setDraft({ ...blankProduct, ...productDraft })
    setEditId(product.id)
    setImageData('')
    go('add')
  } catch (e) {
    setError(e instanceof Error ? e.message : 'Unable to load product')
  } finally {
    setBusy(false)
  }
}
  async function submitForReview(id: string) { setBusy(true); setError(''); try { await request(`/analyst/products/${id}/submit`, token, { method: 'POST' }); setProducts(current => current.map(p => p.id === id ? { ...p, approval_status: 'pending_approval' } : p)); setNotice('Product submitted for approval.') } catch (e) { setError(e instanceof Error ? e.message : 'Unable to submit product') } finally { setBusy(false) } }
  async function chooseImage(file?: File) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError('Choose a PNG, JPEG or WebP image up to 5 MB.'); return }
    const reader = new FileReader(); reader.onload = () => setImageData(String(reader.result)); reader.onerror = () => setError('Unable to read image'); reader.readAsDataURL(file)
  }
  async function adjustStock(event: FormEvent, row: Obj) {
    event.preventDefault(); const delta = Number(adjustment[String(row.product_id)] || 0); if (!Number.isInteger(delta) || delta === 0) { setError('Enter a non-zero whole number adjustment.'); return }
    setBusy(true); try { await request(`/analyst/stores/${storeId}/inventory/${String(row.product_id)}`, token, { method: 'PATCH', body: JSON.stringify({ quantityChange: delta }) }); setInventory(await request(`/analyst/stores/${storeId}/inventory`, token).then(r => r.data)); setAdjustment(v => ({ ...v, [String(row.product_id)]: '' })); setNotice('Inventory adjustment saved and recorded.') } catch (e) { setError(e instanceof Error ? e.message : 'Unable to adjust inventory') } finally { setBusy(false) }
  }
    async function addInventory(row: Obj) {
      if (!storeId) return;
      setBusy(true);
      setError("");
      try {
        await request(
          `/analyst/stores/${storeId}/inventory/${String(row.id)}`,
          token,
          { method: "POST" },
        );
        setInventory(
          await request(`/analyst/stores/${storeId}/inventory`, token).then(
            (r) => r.data,
          ),
        );
        setInventoryProductId("");
        setNotice("Product added to store inventory with zero initial stock.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unable to add inventory");
      } finally {
        setBusy(false);
      }
    }
  async function previewCSV(event: FormEvent) { event.preventDefault(); setBusy(true); setError(''); try { setPreview((await request('/analyst/import/preview', token, { method: 'POST', body: JSON.stringify({ csv }) })).data) } catch (e) { setError(e instanceof Error ? e.message : 'Could not preview this CSV') } finally { setBusy(false) } }
  async function commitImport() { if (!preview || preview.errors.length) return; setBusy(true); setError(''); try { const r = await request('/analyst/import/commit', token, { method: 'POST', body: JSON.stringify({ csv, filename: csvName }) }); setNotice(`${r.data.imported} products imported as drafts.`); setPreview(null); setCsv(''); setCsvName(''); setImportRuns(await request('/analyst/import/history', token).then(x => x.data)) } catch (e) { setError(e instanceof Error ? e.message : 'Unable to import CSV'); setImportRuns(await request('/analyst/import/history', token).then(x => x.data).catch(() => importRuns)) } finally { setBusy(false) } }
  async function changePassword(event: FormEvent) { event.preventDefault(); setBusy(true); setError(''); try { await request('/auth/password', token, { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) }); setCurrentPassword(''); setNewPassword(''); setNotice('Password updated successfully.') } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update password') } finally { setBusy(false) } }
  function downloadTemplate() { const header = FIELDS.map(f => f.key).join(','); const blob = new Blob([`${header}\r\n`], { type: 'text/csv' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'medicine-catalog-template.csv'; a.click(); URL.revokeObjectURL(url) }
  async function exportInventory() { if (!storeId) return; try { const response = await fetch(`${API}/analyst/inventory/export?storeId=${encodeURIComponent(storeId)}`, { headers: { Authorization: `Bearer ${token}` } }); if (!response.ok) throw new Error('Unable to export inventory'); const blob = await response.blob(); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download='store-inventory.csv'; a.click(); URL.revokeObjectURL(url) } catch (e) { setError(e instanceof Error ? e.message : 'Inventory export failed') } }

  if (!token || !user) return <main className="analyst-login"><section className="analyst-login-card"><a className="analyst-brand" href="/analyst"><span>C<span>+</span></span><b>cold fever <small>ANALYST PORTAL</small></b></a><p className="analyst-eyebrow">CATALOG & INVENTORY OPERATIONS</p><h1>Analyst sign in</h1><p>Use the analyst account provided by your administrator.</p><form onSubmit={submitLogin}><label>Email address<input type="email" autoComplete="username" required value={login.email} onChange={e => setLogin(v => ({ ...v, email: e.target.value }))} /></label><label>Password<input type="password" autoComplete="current-password" required value={login.password} onChange={e => setLogin(v => ({ ...v, password: e.target.value }))} /></label>{error && <div className="an-error">{error}</div>}<button className="an-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to analyst portal'} <span>→</span></button></form><a className="an-back" href="/shop">← Back to customer storefront</a></section><aside className="analyst-login-aside"><span>CF / OTC</span><div><small>PRODUCT DATA, WELL MANAGED</small><h2>Clear records.<br />Confident decisions.</h2><p>Maintain accurate catalog information, support careful review and keep store inventory accountable.</p></div><small>AUTHORIZED TEAM ACCESS</small></aside></main>

  const title = nav.find(n => n.id === page)?.label || 'Analyst portal'
  return (
    <div className="analyst-app">
      <aside className="an-sidebar">
        <a
          className="an-brand"
          href="/analyst"
          onClick={(e) => {
            e.preventDefault();
            go("overview");
          }}
        >
          <span>
            C<span>+</span>
          </span>
          <b>
            cold fever<small>DATA ANALYST PORTAL</small>
          </b>
        </a>
        <span className="an-nav-label">WORKSPACE</span>
        <nav>
          {nav.map((item) => (
            <button
              key={item.id}
              className={page === item.id ? "current" : ""}
              onClick={() => (item.id === "add" ? newProduct() : go(item.id))}
            >
              <i>{item.icon}</i>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="an-sidebar-foot">
          <span className="an-avatar">{user.name[0]}</span>
          <span>
            <b>{user.name}</b>
            <small>Data analyst</small>
          </span>
          <button onClick={signOut} title="Sign out" aria-label="Sign out">
            ↗
          </button>
        </div>
      </aside>
      <main className="an-main">
        <header className="an-topbar">
          <div>
            <span>Cold Fever OTC</span>
            <i>/</i>
            <b>{title}</b>
          </div>
          <div>
            <span className="an-live">
              <i /> Live database
            </span>
            <span className="an-top-avatar">{user.name[0]}</span>
          </div>
        </header>
        <section className="an-content">
          <div className="an-heading">
            <div>
              <small className="analyst-eyebrow">PRODUCT OPERATIONS</small>
              <h1>{title}</h1>
              <p>
                {page === "overview"
                  ? "A current view of catalog quality, submissions and store inventory."
                  : `Manage ${title.toLowerCase()} using verified product and inventory records.`}
              </p>
            </div>
            {page === "catalog" && permissions.catalog && (
              <button className="an-primary compact" onClick={newProduct}>
                ＋ Add medicine
              </button>
            )}
            {page === "imports" && permissions.imports && (
              <button className="an-secondary" onClick={downloadTemplate}>
                ↓ CSV template
              </button>
            )}
          </div>
          {(error || notice) && (
            <div className={`an-alert ${error ? "bad" : "good"}`} role="status">
              {error || notice}
              <button
                onClick={() => {
                  setError("");
                  setNotice("");
                }}
              >
                ×
              </button>
            </div>
          )}
          {busy && (
            <div className="an-loading">
              <i /> Updating workspace…
            </div>
          )}

          {page === "overview" && dashboard && (
            <>
              <div className="an-kpi-grid">
                {[
                  [
                    "Total products",
                    dashboard.total_products,
                    "Catalog records",
                  ],
                  [
                    "Published products",
                    dashboard.published_products,
                    "Visible in storefront",
                  ],
                  [
                    "Pending approval",
                    dashboard.pending_approval,
                    "Awaiting reviewer",
                  ],
                  [
                    "Rejected products",
                    dashboard.rejected_products,
                    "Needs corrections",
                  ],
                  [
                    "Out of stock",
                    (dashboard.inventory as Obj)?.out_of_stock,
                    "Across eligible stores",
                  ],
                  [
                    "Low stock",
                    (dashboard.inventory as Obj)?.low_stock,
                    "At or below 10 units",
                  ],
                  [
                    "Categories",
                    dashboard.total_categories,
                    "Active catalog groups",
                  ],
                  [
                    "Added this month",
                    dashboard.products_added_this_month,
                    "New records",
                  ],
                ].map(([label, value, hint]) => (
                  <article className="an-kpi" key={String(label)}>
                    <span>{String(label)}</span>
                    <strong>
                      {Number(value || 0).toLocaleString("en-IN")}
                    </strong>
                    <small>{String(hint)}</small>
                  </article>
                ))}
              </div>
              <div className="an-overview-grid">
                <article className="an-panel">
                  <div className="an-panel-title">
                    <div>
                      <h2>Catalog additions</h2>
                      <p>Product records added by week</p>
                    </div>
                    <span>LAST 12 WEEKS</span>
                  </div>
                  <div className="an-bars">
                    {((dashboard.additions as Obj[]) || []).map(
                      (x, _i, all) => (
                        <div key={String(x.week)}>
                          <span
                            style={{
                              height: `${Math.max(7, (Number(x.count) / Math.max(1, ...all.map((a) => Number(a.count)))) * 100)}%`,
                            }}
                            title={`${x.count} products`}
                          />
                          <small>{String(x.week).slice(5)}</small>
                        </div>
                      ),
                    )}
                  </div>
                </article>
                <article className="an-panel">
                  <div className="an-panel-title">
                    <div>
                      <h2>Category mix</h2>
                      <p>Live catalog distribution</p>
                    </div>
                  </div>
                  {((dashboard.categories as Obj[]) || []).map((x, i) => (
                    <div className="an-category-row" key={String(x.category)}>
                      <span className={`an-dot dot-${i % 4}`} />
                      {String(x.category)}
                      <b>{String(x.count)}</b>
                    </div>
                  ))}
                </article>
              </div>
              <div className="an-overview-grid">
                <article className="an-panel">
                  <div className="an-panel-title">
                    <div>
                      <h2>Top sellers</h2>
                      <p>Paid order units · all time</p>
                    </div>
                  </div>
                  {((dashboard.topProducts as Obj[]) || []).map((p) => (
                    <div className="an-top-seller" key={String(p.id)}>
                      <span>{String(p.name)}</span>
                      <b>{String(p.units_sold)} units</b>
                    </div>
                  ))}
                </article>
                <article className="an-panel">
                  <div className="an-panel-title">
                    <div>
                      <h2>Recent catalog activity</h2>
                      <p>Latest status and data changes</p>
                    </div>
                  </div>
                  {((dashboard.recentActivity as Obj[]) || [])
                    .slice(0, 5)
                    .map((a, i) => (
                      <div className="an-activity-row" key={String(a.id || i)}>
                        <span className="an-timeline-dot" />
                        <div>
                          <b>
                            {String(a.actor_name || "System")} ·{" "}
                            {String(a.new_status || "updated").replaceAll(
                              "_",
                              " ",
                            )}
                          </b>
                          <small>
                            {String(a.product_name || "Product")} ·{" "}
                            {stamp(a.created_at)}
                          </small>
                        </div>
                      </div>
                    ))}
                </article>
              </div>
            </>
          )}

          {page === "overview" && dashboard && (
            <article className="an-panel an-replenishment">
              <div className="an-panel-title">
                <div>
                  <h2>Stock replenishment queue</h2>
                  <p>
                    Published products with 10 or fewer available units per
                    store.
                  </p>
                </div>
                {permissions.inventory && (
                  <button className="an-inline" onClick={() => go("inventory")}>
                    Open inventory →
                  </button>
                )}
              </div>
              {((dashboard.replenishment as Obj[]) || []).map((r, i) => (
                <div
                  className="an-top-seller"
                  key={`${String(r.id)}-${String(r.store_name)}-${i}`}
                >
                  <span>
                    {String(r.name)} · {String(r.store_name)}
                    <small>
                      SKU {String(r.sku || "—")} · {String(r.reserved_stock)}{" "}
                      reserved
                    </small>
                  </span>
                  <b
                    className={
                      Number(r.available_stock) === 0
                        ? "move-minus"
                        : "stock-low"
                    }
                  >
                    {String(r.available_stock)} available
                  </b>
                </div>
              ))}
              {!(dashboard.replenishment as Obj[] | undefined)?.length && (
                <div className="an-empty">
                  No published products need replenishment.
                </div>
              )}
            </article>
          )}

          {page === "catalog" && (
            <>
              <div className="an-filters">
                <input
                  aria-label="Search products"
                  placeholder="Search name, brand or SKU"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setOffset(0);
                  }}
                />
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="">All categories</option>
                  {["cold", "fever", "combo", "general"].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Approval status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="">All statuses</option>
                  {[
                    "draft",
                    "pending_approval",
                    "approved",
                    "published",
                    "rejected",
                    "archived",
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="an-table-wrap">
                <table className="an-table">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Category</th>
                      <th>Brand / SKU</th>
                      <th>Price</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div className="an-product-cell">
                            {imageSrc(p.image_url) ? (
                              <img src={imageSrc(p.image_url)} alt="" />
                            ) : (
                              <span>✳</span>
                            )}
                            <b>{p.name}</b>
                          </div>
                        </td>
                        <td>{p.category}</td>
                        <td>
                          {String(p.brand || "—")}
                          <small>{String(p.sku || "")}</small>
                        </td>
                        <td>{money(p.price)}</td>
                        <td>
                          <span className={`an-status s-${p.approval_status}`}>
                            {p.approval_status.replaceAll("_", " ")}
                          </span>
                          {Boolean(p.rejection_reason) && (
                            <small className="an-reason">
                              {String(p.rejection_reason)}
                            </small>
                          )}
                        </td>
                        <td>{stamp(p.updated_at)}</td>
                        <td>
                          <button
                            className="an-inline"
                            onClick={() => void editProduct(p)}
                          >
                            Edit
                          </button>
                          {["draft", "rejected"].includes(
                            p.approval_status,
                          ) && (
                            <button
                              className="an-inline"
                              disabled={busy}
                              onClick={() => void submitForReview(p.id)}
                            >
                              Submit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!products.length && (
                  <div className="an-empty">
                    No medicines match these filters.
                  </div>
                )}
              </div>
              <div className="an-pagination">
                <span>
                  {productCount
                    ? `${offset + 1}–${Math.min(offset + 20, productCount)} of ${productCount}`
                    : "0 products"}
                </span>
                <button
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 20))}
                >
                  ← Previous
                </button>
                <button
                  disabled={offset + 20 >= productCount}
                  onClick={() => setOffset(offset + 20)}
                >
                  Next →
                </button>
              </div>
            </>
          )}

          {page === "add" && (
            <form className="an-form-panel" onSubmit={saveProduct}>
              <div className="an-form-intro">
                <h2>
                  {editId ? "Edit medicine draft" : "New medicine record"}
                </h2>
                <p>
                  Enter the verified product data. Saved changes remain drafts
                  until submitted and reviewed.
                </p>
              </div>
              <div className="an-form-grid">
                {FIELDS.map((f) => (
                  <label className={f.area ? "wide" : ""} key={f.key}>
                    {f.label}
                    {f.key === "category" ? (
                      <select
                        required
                        value={draft[f.key]}
                        onChange={(e) =>
                          setDraft((v) => ({ ...v, [f.key]: e.target.value }))
                        }
                      >
                        <option value="cold">Cold</option>
                        <option value="fever">Fever</option>
                        <option value="combo">Combo</option>
                        <option value="general">General</option>
                      </select>
                    ) : f.area ? (
                      <textarea
                        required={f.required}
                        rows={3}
                        value={draft[f.key]}
                        onChange={(e) =>
                          setDraft((v) => ({ ...v, [f.key]: e.target.value }))
                        }
                      />
                    ) : (
                      <input
                        required={f.required}
                        type={
                          f.key === "expiry_date"
                            ? "date"
                            : f.key === "price" || f.key === "mrp"
                              ? "number"
                              : "text"
                        }
                        step={
                          f.key === "price" || f.key === "mrp"
                            ? "0.01"
                            : undefined
                        }
                        min={
                          f.key === "price" || f.key === "mrp" ? "0" : undefined
                        }
                        value={draft[f.key]}
                        onChange={(e) =>
                          setDraft((v) => ({ ...v, [f.key]: e.target.value }))
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
              <label className="an-upload-label">
                Medicine image{" "}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void chooseImage(e.target.files?.[0])}
                />
                <small>
                  PNG, JPEG or WebP · max 5 MB. Image preview is illustrative,
                  not medical guidance.
                </small>
              </label>
              {imageData && (
                <img
                  className="an-image-preview"
                  src={imageData}
                  alt="Medicine image preview"
                />
              )}
              {!imageData && draft.image_url && (
                <img
                  className="an-image-preview"
                  src={imageSrc(draft.image_url)}
                  alt="Current medicine image"
                />
              )}
              <div className="an-form-actions">
                <button
                  type="button"
                  className="an-secondary"
                  onClick={() => go("catalog")}
                >
                  Cancel
                </button>
                <button className="an-primary" disabled={busy}>
                  {busy ? "Saving…" : "Save draft"} →
                </button>
              </div>
            </form>
          )}

          {page === "approvals" && (
            <div className="an-panel">
              <div className="an-panel-title">
                <div>
                  <h2>My product submissions</h2>
                  <p>
                    Review decisions are made by an authorized admin or
                    pharmacist. Analysts cannot approve their own work.
                  </p>
                </div>
              </div>
              {submissions.length ? (
                <div className="an-table-wrap">
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>SKU</th>
                        <th>Status</th>
                        <th>Submitted</th>
                        <th>Review feedback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {submissions.map((s, i) => (
                        <tr key={String(s.id || i)}>
                          <td>
                            <b>{String(s.name)}</b>
                            <small>
                              {String(s.brand || "—")} · {String(s.category)}
                            </small>
                          </td>
                          <td>{String(s.sku || "—")}</td>
                          <td>
                            <span
                              className={`an-status s-${String(s.approval_status)}`}
                            >
                              {String(s.approval_status).replaceAll("_", " ")}
                            </span>
                          </td>
                          <td>{stamp(s.created_at)}</td>
                          <td>{String(s.rejection_reason || "—")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="an-empty">
                  You have not submitted any products yet.
                </div>
              )}
            </div>
          )}

          {page === "inventory" && (
            <>
              <div className="an-filters inventory-select">
                <label>
                  Dark store
                  <select
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value)}
                  >
                    <option value="">Choose a store</option>
                    {stores.map((s) => (
                      <option key={String(s.id)} value={String(s.id)}>
                        {String(s.name)} · {String(s.address)}
                      </option>
                    ))}
                  </select>
                </label>
                {storeId && (
                  <button
                    className="an-secondary"
                    onClick={() => void exportInventory()}
                  >
                    ↓ Export inventory CSV
                  </button>
                )}
              </div>
              {storeId && (
                <div className="an-filters inventory-select">
                  <label>
                    Add published medicine
                    <select
                      value={inventoryProductId}
                      onChange={(e) => setInventoryProductId(e.target.value)}
                    >
                      <option value="">Choose a product</option>
                      {inventoryProducts
                        .filter(
                          (p) =>
                            p.approval_status === "published" &&
                            p.is_active === true &&
                            !inventory.some(
                              (row) => String(row.product_id) === p.id,
                            ),
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    className="an-secondary"
                    disabled={!inventoryProductId || busy}
                    onClick={() => {
                      const product = inventoryProducts.find(
                        (p) => p.id === inventoryProductId,
                      );
                      if (product) void addInventory(product);
                    }}
                  >
                    Add to store
                  </button>
                </div>
              )}
              {storeId && (
                <div className="an-table-wrap">
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th>Product / SKU</th>
                        <th>Available</th>
                        <th>Reserved</th>
                        <th>Expiry</th>
                        <th>Adjust available stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventory.map((row) => {
                        const expiry = row.expiry_date
                          ? new Date(String(row.expiry_date))
                          : null;
                        const nearExpiry =
                          expiry && expiry.getTime() < expiryWarningThreshold;
                        return (
                          <tr key={String(row.id)}>
                            <td>
                              <b>{String(row.name)}</b>
                              <small>{String(row.sku || "—")}</small>
                            </td>
                            <td>
                              <span
                                className={
                                  Number(row.available_stock) === 0
                                    ? "stock-zero"
                                    : Number(row.available_stock) <= 10
                                      ? "stock-low"
                                      : "stock-ok"
                                }
                              >
                                {String(row.available_stock)}
                              </span>
                            </td>
                            <td>{String(row.reserved_stock)}</td>
                            <td className={nearExpiry ? "stock-low" : ""}>
                              {expiry
                                ? expiry.toLocaleDateString("en-IN")
                                : "—"}
                              {nearExpiry && <small>Check expiry</small>}
                            </td>
                            <td>
                              <form
                                className="an-adjust"
                                onSubmit={(e) => void adjustStock(e, row)}
                              >
                                <input
                                  aria-label={`Stock adjustment for ${String(row.name)}`}
                                  type="number"
                                  step="1"
                                  placeholder="± units"
                                  value={
                                    adjustment[String(row.product_id)] || ""
                                  }
                                  onChange={(e) =>
                                    setAdjustment((v) => ({
                                      ...v,
                                      [String(row.product_id)]: e.target.value,
                                    }))
                                  }
                                />
                                <button disabled={busy}>Record</button>
                              </form>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!inventory.length && (
                    <div className="an-empty">
                      No inventory records for this store.
                    </div>
                  )}
                </div>
              )}
              {!storeId && (
                <div className="an-empty">
                  Choose a store to review its inventory.
                </div>
              )}
              <article className="an-panel an-history">
                <div className="an-panel-title">
                  <div>
                    <h2>Stock movement history</h2>
                    <p>
                      Audited available-stock changes; reserved stock is
                      protected.
                    </p>
                  </div>
                </div>
                {activity.map((m, i) => (
                  <div className="an-top-seller" key={String(m.id || i)}>
                    <span>
                      {String(m.store_name)} · {String(m.product_name)}{" "}
                      <small>
                        by {String(m.actor_name || "System")} ·{" "}
                        {stamp(m.created_at)}
                      </small>
                    </span>
                    <b
                      className={
                        Number(m.quantity_change) > 0
                          ? "move-plus"
                          : "move-minus"
                      }
                    >
                      {Number(m.quantity_change) > 0 ? "+" : ""}
                      {String(m.quantity_change)}
                    </b>
                  </div>
                ))}
              </article>
            </>
          )}

          {page === "imports" && (
            <>
              <div className="an-panel an-import-panel">
                <div className="an-panel-title">
                  <div>
                    <h2>Import medicine records</h2>
                    <p>
                      CSV only. Each row is validated; successful imports enter
                      draft for review.
                    </p>
                  </div>
                  <button className="an-secondary" onClick={downloadTemplate}>
                    ↓ Download template
                  </button>
                </div>
                <form onSubmit={previewCSV}>
                  <label className="an-file-drop">
                    ⇧<b>{csvName || "Choose a CSV file"}</b>
                    <small>Maximum 2 MB · UTF-8 CSV</small>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        if (f.size > 2_000_000) {
                          setError("CSV file must be 2 MB or smaller.");
                          return;
                        }
                        setCsvName(f.name);
                        setCsv(await f.text());
                        setPreview(null);
                      }}
                    />
                  </label>
                  <textarea
                    className="an-csv-preview-input"
                    aria-label="CSV source"
                    value={csv}
                    onChange={(e) => {
                      setCsv(e.target.value);
                      setPreview(null);
                    }}
                    placeholder="CSV content preview"
                  />
                  <button className="an-primary" disabled={busy || !csv}>
                    {busy ? "Validating…" : "Validate and preview"}
                  </button>
                </form>
                {preview && (
                  <>
                    <div
                      className={`an-import-result ${preview.errors.length ? "has-errors" : ""}`}
                    >
                      <b>
                        {preview.validCount} valid of {preview.totalRows} rows
                      </b>
                      <span>{preview.errors.length} validation issues</span>
                    </div>
                    {preview.errors.length > 0 && (
                      <div className="an-import-errors">
                        {preview.errors.map((e, i) => (
                          <p key={`${e.rowNumber}-${i}`}>
                            Row {e.rowNumber}: {e.reason}
                          </p>
                        ))}
                      </div>
                    )}
                    <div className="an-table-wrap">
                      <table className="an-table">
                        <thead>
                          <tr>
                            <th>Row</th>
                            <th>Name</th>
                            <th>SKU</th>
                            <th>Category</th>
                            <th>Price</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.slice(0, 25).map((row) => (
                            <tr key={row.rowNumber}>
                              <td>{row.rowNumber}</td>
                              <td>{row.data.name}</td>
                              <td>{row.data.sku}</td>
                              <td>{row.data.category}</td>
                              <td>{row.data.price}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      className="an-primary"
                      disabled={busy || preview.errors.length > 0}
                      onClick={() => void commitImport()}
                    >
                      Import {preview.validCount} draft products →
                    </button>
                  </>
                )}
              </div>
              <article className="an-panel an-history">
                <div className="an-panel-title">
                  <div>
                    <h2>Import history</h2>
                    <p>Recent validation and import attempts</p>
                  </div>
                </div>
                {importRuns.length ? (
                  <div className="an-table-wrap">
                    <table className="an-table">
                      <thead>
                        <tr>
                          <th>File</th>
                          <th>Status</th>
                          <th>Rows</th>
                          <th>Imported</th>
                          <th>Validation details</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importRuns.map((run, i) => (
                          <tr key={String(run.id || i)}>
                            <td>{String(run.filename || "CSV import")}</td>
                            <td>
                              <span
                                className={`an-status s-${String(run.status)}`}
                              >
                                {String(run.status)}
                              </span>
                            </td>
                            <td>{String(run.total_rows)}</td>
                            <td>{String(run.imported_rows)}</td>
                            <td>
                              {Array.isArray(run.error_rows)
                                ? (run.error_rows as Obj[])
                                    .map((x) =>
                                      String(
                                        x.reason ||
                                          `Row ${x.rowNumber}: ${x.reason}`,
                                      ),
                                    )
                                    .join("; ") || "—"
                                : "—"}
                            </td>
                            <td>{stamp(run.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="an-empty">No imports have been run.</div>
                )}
              </article>
            </>
          )}

          {page === "reports" && (
            <>
              <div className="an-panel-title report-title">
                <div>
                  <h2>Analyst performance</h2>
                  <p>Actual catalog history grouped by team member.</p>
                </div>
                <button
                  className="an-secondary"
                  onClick={async () => {
                    try {
                      const q = new URLSearchParams({
                        ...reportFilters,
                        format: "csv",
                      });
                      const r = await fetch(`${API}/analyst/reports?${q}`, {
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (!r.ok) throw new Error("Unable to export report");
                      const b = await r.blob();
                      const u = URL.createObjectURL(b);
                      const a = document.createElement("a");
                      a.href = u;
                      a.download = "analyst-performance.csv";
                      a.click();
                      URL.revokeObjectURL(u);
                    } catch (e) {
                      setError(
                        e instanceof Error ? e.message : "Export failed",
                      );
                    }
                  }}
                >
                  ↓ Export CSV
                </button>
              </div>
              <div className="an-filters">
                <label>
                  From{" "}
                  <input
                    type="date"
                    value={reportFilters.dateFrom}
                    onChange={(e) =>
                      setReportFilters((v) => ({
                        ...v,
                        dateFrom: e.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  To{" "}
                  <input
                    type="date"
                    value={reportFilters.dateTo}
                    onChange={(e) =>
                      setReportFilters((v) => ({
                        ...v,
                        dateTo: e.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  Category{" "}
                  <select
                    value={reportFilters.category}
                    onChange={(e) =>
                      setReportFilters((v) => ({
                        ...v,
                        category: e.target.value,
                      }))
                    }
                  >
                    <option value="">All categories</option>
                    {["cold", "fever", "combo", "general"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <select
                  aria-label="Filter analyst"
                  value={reportFilters.analystId}
                  onChange={(e) =>
                    setReportFilters((v) => ({
                      ...v,
                      analystId: e.target.value,
                    }))
                  }
                >
                  <option value="">All analysts</option>
                  {reports.map((r) => (
                    <option
                      key={String(r.analyst_id)}
                      value={String(r.analyst_id)}
                    >
                      {String(r.analyst_name)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="an-table-wrap">
                <table className="an-table">
                  <thead>
                    <tr>
                      <th>Analyst</th>
                      <th>Products added</th>
                      <th>Updated</th>
                      <th>Approved</th>
                      <th>Rejected</th>
                      <th>Approval rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((r, i) => {
                      const reviewed =
                        Number(r.approvals) + Number(r.rejections);
                      return (
                        <tr key={String(r.analyst_id || i)}>
                          <td>
                            <b>{String(r.analyst_name)}</b>
                          </td>
                          <td>{String(r.products_added)}</td>
                          <td>{String(r.products_updated)}</td>
                          <td>{String(r.approvals)}</td>
                          <td>{String(r.rejections)}</td>
                          <td>
                            {reviewed
                              ? `${Math.round((Number(r.approvals) / reviewed) * 100)}%`
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!reports.length && (
                  <div className="an-empty">
                    No analyst activity is recorded for this period.
                  </div>
                )}
              </div>
            </>
          )}

          {page === "activity" && (
            <div className="an-panel">
              <div className="an-panel-title">
                <div>
                  <h2>Product change history</h2>
                  <p>Creation, submissions and review decisions</p>
                </div>
              </div>
              {activity.map((a, i) => (
                <div className="an-activity-row" key={String(a.id || i)}>
                  <span className="an-timeline-dot" />
                  <div>
                    <b>
                      {String(a.actor_name || "System")} ·{" "}
                      {String(a.new_status || "updated").replaceAll("_", " ")}
                    </b>
                    <small>
                      {String(a.product_name || "Product")}
                      {a.note ? ` · ${String(a.note)}` : ""} ·{" "}
                      {stamp(a.created_at)}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
          {page === "notifications" && (
            <div className="an-panel">
              <div className="an-panel-title">
                <div>
                  <h2>Notifications</h2>
                  <p>Messages for this account</p>
                </div>
                <button
                  className="an-secondary"
                  onClick={async () => {
                    try {
                      await request("/notifications/read-all", token, {
                        method: "PATCH",
                      });
                      setNotifications(
                        await request("/notifications?limit=50", token).then(
                          (r) => r.data,
                        ),
                      );
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "Unable to mark notifications read",
                      );
                    }
                  }}
                >
                  Mark all read
                </button>
              </div>
              {notifications.map((n, i) => (
                <div className="an-activity-row" key={String(n.id || i)}>
                  <span className="an-timeline-dot" />
                  <div>
                    <b>{String(n.title)}</b>
                    <small>
                      {String(n.message)} · {stamp(n.created_at)}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
          {page === "profile" && (
            <div className="an-profile-grid">
              <article className="an-panel">
                <div className="an-panel-title">
                  <div>
                    <h2>Profile</h2>
                    <p>Account details are managed by your administrator.</p>
                  </div>
                </div>
                <div className="an-profile-row">
                  <span>Name</span>
                  <b>{user.name}</b>
                </div>
                <div className="an-profile-row">
                  <span>Email</span>
                  <b>{user.email}</b>
                </div>
                <div className="an-profile-row">
                  <span>Phone</span>
                  <b>{user.phone}</b>
                </div>
                <div className="an-profile-row">
                  <span>Role</span>
                  <b>Data analyst</b>
                </div>
              </article>
              <form
                className="an-panel an-password-form"
                onSubmit={changePassword}
              >
                <div className="an-panel-title">
                  <div>
                    <h2>Change password</h2>
                    <p>Use your current password to set a new one.</p>
                  </div>
                </div>
                <label>
                  Current password
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </label>
                <label>
                  New password
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </label>
                <button className="an-primary" disabled={busy}>
                  Update password →
                </button>
              </form>
              <article className="an-panel an-permission-card">
                <h2>Assigned permissions</h2>
                {PERMISSIONS.map((p) => (
                  <div key={p} className="an-permission-row">
                    <span>{LABELS[p]}</span>
                    <b className={permissions[p] ? "perm-on" : "perm-off"}>
                      {permissions[p] ? "Enabled" : "Not assigned"}
                    </b>
                  </div>
                ))}
              </article>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
