import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Checkout } from 'capacitor-razorpay'
import './CustomerStorefront.css'

const API = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? ''
const SUPPORT_EMAIL = import.meta.env.VITE_CUSTOMER_SUPPORT_EMAIL?.trim() ?? ''
type Product = { id: string; name: string; description?: string | null; price: string | number; stock?: number; category?: string; brand?: string | null; manufacturer?: string | null; strength?: string | null; dosageForm?: string | null; composition?: string | null; packSize?: string | null; mrp?: string | number | null; storageInstructions?: string | null; expiryDate?: string | null; safetyInformation?: string | null; imageUrl?: string | null; isActive?: boolean }
type Store = { id: string; name: string; address: string; activeStatus: boolean }
type User = { id: string; name: string; email: string; phone?: string; role: string }
type Order = { id: string; status: string; paymentStatus: string; totalAmount: string | number; createdAt: string; deliveryAddress: string; storeId: string }
type OrderDetails = { order: Order; items: { id: string; productName: string; quantity: number; unitPrice: string; subtotal: string }[]; delivery?: { assignmentId: string; status: string } | null }
type DeliveryCoverage = { coverageConfigured: boolean; serviceable: boolean; message: string; nearestStore: { id: string; name: string; address: string; distanceKm: number } | null; deliveryEstimate: { minMinutes: number; maxMinutes: number } | null }
type AvailabilityLine = { productId: string; name: string | null; requestedQuantity: number; availableQuantity: number; unitPrice: string | null; available: boolean }
type DeliveryTracking = { assignment_id: string; delivery_status: string; latitude: number | null; longitude: number | null; accuracy: number | null; recorded_at: string | null }
type Cart = Record<string, number>
const money = (v: unknown) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v || 0))
const savedCart = (): Cart => { try { return JSON.parse(localStorage.getItem('cfo_cart') || '{}') as Cart } catch { return {} } }
const currentPath = () => window.location.pathname
const CHECKOUT_REDIRECT_KEY = "cfo_post_login_redirect";

function savePostLoginRedirect(path: string) {
  // Only allow internal customer storefront destinations.
  if (
    path.startsWith("/shop/") &&
    !path.startsWith("//") &&
    !path.includes("\\")
  ) {
    sessionStorage.setItem(CHECKOUT_REDIRECT_KEY, path);
  }
}

function getPostLoginRedirect() {
  const destination = sessionStorage.getItem(CHECKOUT_REDIRECT_KEY);

  sessionStorage.removeItem(CHECKOUT_REDIRECT_KEY);

  // Only restore the checkout destination for this workflow.
  return destination === "/shop/checkout" ? destination : "/shop/account";
}
const imageUrl = (value?: string | null) => value?.startsWith('/uploads/') ? `${API}${value}` : ''

async function api(path: string, token = '', init: RequestInit = {}) {
  let response: Response
  try {
    response = await fetch(`${API}${path}`, { ...init, headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } })
  } catch {
    throw new Error(navigator.onLine ? 'The service could not be reached. Check your connection and try again.' : 'You appear to be offline. Reconnect and retry your request.')
  }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.message || `Request failed (${response.status})`)
  return body
}

function loadRazorpay() {
  return new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true)
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void } } }

type NativeCheckoutPayload = {
  key: string
  amount: string
  currency: string
  name: string
  description: string
  order_id: string
  prefill: { name?: string; email?: string; contact?: string }
  theme: { color: string }
}

type NativeCheckoutResult = { response?: unknown }

export default function CustomerStorefront({ customerOnlyApp = false }: { customerOnlyApp?: boolean }) {
  const [path, setPath] = useState(currentPath)
  const [menuOpen, setMenuOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [product, setProduct] = useState<Product | null>(null)
  const [stores, setStores] = useState<Store[]>([])
  const [storeId, setStoreId] = useState('')
  const [cart, setCart] = useState<Cart>(savedCart)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [token, setToken] = useState(() => sessionStorage.getItem('cfo_customer_token') || '')
  const [user, setUser] = useState<User | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [detail, setDetail] = useState<OrderDetails | null>(null)
  const [history, setHistory] = useState<{ previous_status?: string; new_status: string; created_at: string; note?: string }[]>([])
  const [deliveryCoordinates, setDeliveryCoordinates] = useState<{ latitude: number; longitude: number } | null>(null)
  const [latitudeDraft, setLatitudeDraft] = useState('')
  const [longitudeDraft, setLongitudeDraft] = useState('')
  const [coordinatesConfirmed, setCoordinatesConfirmed] = useState(false)
  const [coverage, setCoverage] = useState<DeliveryCoverage | null>(null)
  const [availability, setAvailability] = useState<{ fingerprint: string; lines: AvailabilityLine[] } | null>(null)
  const [tracking, setTracking] = useState<{ data: DeliveryTracking | null; checkedAt: number; error: string } | null>(null)
  const [orderLoading, setOrderLoading] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [address, setAddress] = useState('')
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const go = useCallback((to: string) => {
    historyReplace(to)
    setPath(to)
    setMenuOpen(false)
    setError("")
    setNotice("")
  }, [])
  useEffect(() => { const onPop = () => setPath(currentPath()); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop) }, [])
  useEffect(() => {
    if (path !== "/shop/checkout" || token) return;

    savePostLoginRedirect("/shop/checkout");

    go("/shop/account");
  }, [path, token, go]);

  useEffect(() => { localStorage.setItem('cfo_cart', JSON.stringify(cart)) }, [cart])
  useEffect(() => { api('/products').then(r => setProducts(Array.isArray(r.data) ? r.data : [])).catch(e => setError(e.message)).finally(() => setProductsLoading(false)) }, [])
  useEffect(() => {
    if (!token) return
    let live = true
    Promise.all([api('/auth/me', token), api('/stores', token), api('/orders', token)]).then(([me, storeResult, orderResult]) => {
      if (!live) return
      if (me.data.role !== 'customer') throw new Error('Please sign in with a customer account.')
      setUser(me.data); setStores((storeResult.stores || []).filter((s: Store) => s.activeStatus)); setOrders(Array.isArray(orderResult.data) ? orderResult.data : [])
    }).catch(e => { if (live) { setError(e.message); sessionStorage.removeItem('cfo_customer_token'); setToken('') } })
    return () => { live = false }
  }, [token])
  useEffect(() => {
    const id = path.match(/^\/shop\/product\/([^/]+)$/)?.[1]
    if (!id) return
    let live = true
    api(`/products/${id}`).then(r => { if (live) setProduct(r.data) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [path])
  useEffect(() => {
    const id = path.match(/^\/shop\/orders\/([^/]+)$/)?.[1]
    if (!id || !token) return
    let live = true
    setDetail(null); setHistory([]); setTracking(null); setOrderLoading(true); setOrderError('')
    const refresh = () => Promise.all([api(`/orders/${id}`, token), api(`/orders/${id}/lifecycle`, token)]).then(([r, h]) => { if (live) { setDetail(r.data); setHistory(h.data.history || []); setOrderError('') } }).catch(e => { if (live) setOrderError(e instanceof Error ? e.message : 'Unable to refresh this order') }).finally(() => { if (live) setOrderLoading(false) })
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, 30000)
    return () => { live = false; window.clearInterval(timer) }
  }, [path, token])
  useEffect(() => {
    const assignmentId = detail?.delivery?.assignmentId
    if (!assignmentId || !token) return
    let live = true
    let fetching = false
    const refresh = async () => {
      if (fetching) return
      fetching = true
      try {
        const response = await api(`/delivery-assignments/${assignmentId}/tracking`, token)
        if (live) setTracking({ data: response.data, checkedAt: Date.now(), error: '' })
      } catch (e) {
        if (live) setTracking(value => ({ data: value?.data ?? null, checkedAt: Date.now(), error: e instanceof Error ? e.message : 'Tracking could not be refreshed' }))
      } finally { fetching = false }
    }
    void refresh()
    const timer = window.setInterval(() => { if (['accepted', 'picked_up'].includes(detail.delivery?.status || '')) void refresh() }, 30000)
    return () => { live = false; window.clearInterval(timer) }
  }, [detail?.delivery?.assignmentId, detail?.delivery?.status, token])

  const itemCount = Object.values(cart).reduce((sum, n) => sum + n, 0)
  const cartLines = useMemo(() => Object.entries(cart).map(([id, quantity]) => ({ product: products.find(p => p.id === id), quantity })).filter((line): line is { product: Product; quantity: number } => Boolean(line.product)), [cart, products])
  const subtotal = cartLines.reduce((sum, line) => sum + Number(line.product.price) * line.quantity, 0)
  const checkoutFingerprint = `${storeId}|${deliveryCoordinates?.latitude ?? ''},${deliveryCoordinates?.longitude ?? ''}|${cartLines.map(({ product: p, quantity }) => `${p.id}:${quantity}:${p.price}`).sort().join('|')}`
  const filtered = products.filter(p => p.name.toLowerCase().includes(query.trim().toLowerCase()) && (category === 'all' || p.category === category))
  const setQuantity = (id: string, quantity: number) => setCart(value => { const next = { ...value }; if (quantity <= 0) delete next[id]; else next[id] = Math.min(100, quantity); return next })

  async function verifyNativePayment(orderId: string, checkout: { keyId: string; amount: number | string; currency: string; razorpayOrderId: string }) {
    const result = await (Checkout as unknown as { open: (options: NativeCheckoutPayload) => Promise<NativeCheckoutResult> }).open({
      key: checkout.keyId,
      amount: String(checkout.amount),
      currency: checkout.currency,
      name: 'Cold Fever OTC',
      description: `Order ${orderId.slice(0, 8)}`,
      order_id: checkout.razorpayOrderId,
      prefill: { name: user?.name, email: user?.email, contact: user?.phone || '' },
      theme: { color: '#087e72' },
    })
    let payment: Record<string, unknown>
    try {
      payment = typeof result.response === 'string'
        ? JSON.parse(result.response) as Record<string, unknown>
        : result.response as Record<string, unknown>
    } catch {
      throw new Error('The payment response could not be read. Check Orders before retrying.')
    }
    const razorpayPaymentId = payment?.razorpay_payment_id
    const razorpaySignature = payment?.razorpay_signature
    const razorpayOrderId = payment?.razorpay_order_id || checkout.razorpayOrderId
    if (typeof razorpayPaymentId !== 'string' || typeof razorpaySignature !== 'string' || typeof razorpayOrderId !== 'string') {
      throw new Error('The payment response was incomplete. Check Orders before retrying.')
    }
    await api('/payments/verify', token, {
      method: 'POST',
      body: JSON.stringify({ razorpayOrderId, razorpayPaymentId, razorpaySignature }),
    })
    setOrders(await api('/orders', token).then(r => r.data))
    go(`/shop/orders/${orderId}`)
    setNotice('Payment verified by the server. Your order is confirmed.')
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const form = new FormData(event.currentTarget)
    const payload = Object.fromEntries(form.entries())
    try {
      if (authMode === 'register') {
        await api('/auth/register', '', { method: 'POST', body: JSON.stringify(payload) })
        setNotice('Account created. Sign in to continue.')
        setAuthMode('login')
      } else {
        const r = await api('/auth/login', '', { method: 'POST', body: JSON.stringify(payload) })
        if (r.data.user.role !== 'customer') throw new Error('This is not a customer account. Use the staff dashboard for staff access.')
        sessionStorage.setItem("cfo_customer_token", r.data.token);

        setToken(r.data.token);

        const destination = getPostLoginRedirect();

        go(destination);
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to authenticate') } finally { setBusy(false) }
  }

  async function checkAddressCoverage(coords: { latitude: number; longitude: number }) {
    setBusy(true); setError(''); setCoverage(null); setAvailability(null)
    setDeliveryCoordinates(coords)
    setLatitudeDraft(String(coords.latitude)); setLongitudeDraft(String(coords.longitude))
    try {
      const response = await api(`/delivery/serviceability?latitude=${encodeURIComponent(coords.latitude)}&longitude=${encodeURIComponent(coords.longitude)}`)
      const result = response.data as DeliveryCoverage
      setCoverage(result)
      if (result.serviceable && result.nearestStore) setStoreId(result.nearestStore.id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not check this address') }
    finally { setBusy(false) }
  }
async function checkTypedAddress() {
  if (address.trim().length < 10) {
    setError('Please enter a complete delivery address.');
    return;
  }

  setBusy(true);
  setError('');
  setCoverage(null);
  setAvailability(null);
  setCoordinatesConfirmed(false);
  setDeliveryCoordinates(null);

  try {
    const response = await api('/delivery/serviceability/address', '', {
      method: 'POST',
      body: JSON.stringify({ address: address.trim() }),
    });

    const result = response.data as DeliveryCoverage & {
      latitude: number;
      longitude: number;
    };

    setCoverage(result);
    setDeliveryCoordinates({
      latitude: result.latitude,
      longitude: result.longitude,
    });
    setLatitudeDraft(String(result.latitude));
    setLongitudeDraft(String(result.longitude));

    if (result.serviceable && result.nearestStore) {
      setStoreId(result.nearestStore.id);
    }
  } catch (e) {
    setError(e instanceof Error ? e.message : 'Could not identify this delivery address.');
  } finally {
    setBusy(false);
  }
}
  function checkEnteredAddressCoordinates() {
    const latitude = Number(latitudeDraft)
    const longitude = Number(longitudeDraft)
    if (!latitudeDraft.trim() || !longitudeDraft.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      setError('Enter valid map coordinates: latitude from -90 to 90 and longitude from -180 to 180.')
      return
    }
    void checkAddressCoverage({ latitude, longitude })
  }

  async function reloadProducts() {
    setProductsLoading(true); setError('')
    try {
      const response = await api('/products')
      setProducts(Array.isArray(response.data) ? response.data : [])
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load the catalogue') }
    finally { setProductsLoading(false) }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) { setError('Location access is unavailable in this browser. You can contact support to check delivery coverage.'); return }
    setBusy(true); setError(''); setCoordinatesConfirmed(false)
    navigator.geolocation.getCurrentPosition(
      position => { void checkAddressCoverage({ latitude: position.coords.latitude, longitude: position.coords.longitude }) },
      locationError => { setBusy(false); setError(locationError.code === locationError.PERMISSION_DENIED ? 'Location permission was denied. Allow location access or contact support to check serviceability.' : 'Your location could not be read. Try again or contact support.') },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    )
  }

  async function refreshAvailability() {
    if (!storeId || !cartLines.length) { setError('Choose a covered store and add products before checking availability.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await api(`/stores/${storeId}/availability`, token, {
        method: 'POST',
        body: JSON.stringify({ items: cartLines.map(line => ({ productId: line.product.id, quantity: line.quantity })) }),
      })
      const lines = response.data as AvailabilityLine[]
      const currentProducts = new Map(products.map(p => [p.id, p]))
      let priceChanged = false
      for (const line of lines) {
        const current = currentProducts.get(line.productId)
        if (current && line.unitPrice !== null && Number(current.price) !== Number(line.unitPrice)) priceChanged = true
      }
      if (priceChanged) {
        setProducts(value => value.map(p => {
          const latest = lines.find(line => line.productId === p.id)?.unitPrice
          return latest === null || latest === undefined ? p : { ...p, price: latest }
        }))
      }
      setAvailability({ fingerprint: checkoutFingerprint, lines })
      const unavailable = lines.filter(line => !line.available)
      if (unavailable.length) setError(`Stock changed: ${unavailable.map(line => `${line.name || 'An item'} (${line.availableQuantity} available)`).join(', ')}. Adjust your cart to continue.`)
      else if (priceChanged) setNotice('One or more prices changed. Review the updated cart total, then check availability again before ordering.')
      else setNotice('Stock and current prices confirmed. They will be checked again when your order is created.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not check store availability') }
    finally { setBusy(false) }
  }

  async function reloadOrder(orderId: string) {
    setOrderLoading(true); setOrderError('')
    try {
      const [orderResult, historyResult] = await Promise.all([
        api(`/orders/${orderId}`, token),
        api(`/orders/${orderId}/lifecycle`, token),
      ])
      setDetail(orderResult.data); setHistory(historyResult.data.history || [])
    } catch (e) { setOrderError(e instanceof Error ? e.message : 'Unable to load this order') }
    finally { setOrderLoading(false) }
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!user) { go('/shop/account'); return }
    if (!deliveryCoordinates || !coordinatesConfirmed || !coverage?.serviceable || coverage.nearestStore?.id !== storeId) { setError('Confirm the map coordinates match your delivery address and check that the address is covered.'); return }
    if (!cartLines.length) { setError('Your cart is empty.'); return }
    if (!availability || availability.fingerprint !== checkoutFingerprint) { setError('Check current store stock and prices before placing the order.'); return }
    if (availability.lines.some(line => !line.available)) { setError('Resolve unavailable items before placing the order.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const clientRequestId = sessionStorage.getItem('cfo_pending_order_request') || crypto.randomUUID()
      sessionStorage.setItem('cfo_pending_order_request', clientRequestId)
      const placed = await api('/orders', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': clientRequestId },
        body: JSON.stringify({
          storeId,
          deliveryAddress: address.trim(),
          latitude: deliveryCoordinates.latitude,
          longitude: deliveryCoordinates.longitude,
          items: cartLines.map(line => ({ productId: line.product.id, quantity: line.quantity, expectedUnitPrice: String(line.product.price) })),
        }),
      })
      const orderId = placed.data.order.id
      sessionStorage.removeItem('cfo_pending_order_request')
      setCart({}); setAddress(''); setAvailability(null)
      setOrders(await api('/orders', token).then(r => r.data))
      go(`/shop/orders/${orderId}`)
      setNotice('Order placed. Your items are reserved while you complete payment.')
      const checkout = await api('/payments/checkout', token, { method: 'POST', body: JSON.stringify({ orderId }) })
      if (customerOnlyApp) {
        await verifyNativePayment(orderId, checkout.data)
        return
      }
      if (!await loadRazorpay() || !window.Razorpay) throw new Error('Secure checkout could not load. Your order is saved; retry payment from Orders.')
      const options = {
        key: checkout.data.keyId, amount: checkout.data.amount, currency: checkout.data.currency,
        name: 'Cold Fever OTC', description: `Order ${orderId.slice(0, 8)}`, order_id: checkout.data.razorpayOrderId,
        prefill: { name: user.name, email: user.email, contact: user.phone || '' },
        theme: { color: '#087e72' },
        handler: async (result: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          setBusy(true)
          try {
            await api('/payments/verify', token, { method: 'POST', body: JSON.stringify({ razorpayOrderId: result.razorpay_order_id, razorpayPaymentId: result.razorpay_payment_id, razorpaySignature: result.razorpay_signature }) })
            setOrders(await api('/orders', token).then(r => r.data)); go(`/shop/orders/${orderId}`); setNotice('Payment verified by the server. Your order is confirmed.')
          } catch (e) { go(`/shop/orders/${orderId}`); setError(`${e instanceof Error ? e.message : 'Payment verification failed'} Your order remains available in Orders so you can retry.`) }
          finally { setBusy(false) }
        },
        modal: { ondismiss: () => { go(`/shop/orders/${orderId}`); setNotice('Checkout closed. Your order remains unpaid and can be paid from Orders.') } },
      }
      new window.Razorpay(options).open()
      setOrders(await api('/orders', token).then(r => r.data))
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to place order') } finally { setBusy(false) }
  }

  async function cancelCustomerOrder(orderId: string) {
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await api(`/orders/${orderId}/cancel`, token, { method: 'PATCH' })
      const [orderResult, historyResult, orderList] = await Promise.all([
        api(`/orders/${orderId}`, token),
        api(`/orders/${orderId}/lifecycle`, token),
        api('/orders', token),
      ])
      setDetail(orderResult.data); setHistory(historyResult.data.history || []); setOrders(orderList.data || [])
      setNotice(result.message || 'Order cancelled. No refund was requested because this order was unpaid.')
    } catch (e) {
      setError(e instanceof Error ? e.message.includes('cannot be cancelled')
        ? 'This order is no longer eligible for cancellation. Contact customer support for help.'
        : e.message : 'Unable to cancel this order. Please retry or contact support.')
    } finally { setBusy(false) }
  }

  async function retryPayment(orderId: string) {
    setBusy(true); setError('')
    try {
      const checkout = await api('/payments/checkout', token, { method: 'POST', body: JSON.stringify({ orderId }) })
      if (customerOnlyApp) {
        await verifyNativePayment(orderId, checkout.data)
        return
      }
      if (!await loadRazorpay() || !window.Razorpay) throw new Error('Secure checkout could not load. Try again.')
      new window.Razorpay({ key: checkout.data.keyId, amount: checkout.data.amount, currency: checkout.data.currency, name: 'Cold Fever OTC', description: `Order ${orderId.slice(0, 8)}`, order_id: checkout.data.razorpayOrderId, prefill: { name: user?.name, email: user?.email }, handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => { setBusy(true); try { await api('/payments/verify', token, { method: 'POST', body: JSON.stringify({ razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature }) }); setNotice('Payment verified by the server.'); setOrders(await api('/orders', token).then(x => x.data)); setPath(`/shop/orders/${orderId}`) } catch (e) { setError(e instanceof Error ? e.message : 'Payment verification failed') } finally { setBusy(false) } } }).open()
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to retry payment') } finally { setBusy(false) }
  }

  function signOut() { sessionStorage.removeItem('cfo_customer_token'); setToken(''); setUser(null); setOrders([]); go('/shop') }
  const page = path === '/shop/cart' ? 'cart' : path === '/shop/checkout' ? 'checkout' : path === '/shop/account' ? 'account' : path.startsWith('/shop/orders/') ? 'order' : path === '/shop/orders' ? 'orders' : 'catalog'
  const currentOrderId = path.match(/^\/shop\/orders\/([^/]+)$/)?.[1]
  return (
    <div
      className={`storefront${customerOnlyApp ? " customer-native-storefront" : ""}`}
    >
      {/* <header className="store-header">
        <a
          className="store-brand"
          href="/shop"
          onClick={(e) => {
            e.preventDefault();
            go("/shop");
          }}
        >
          <span className="store-logo">
            C<span>+</span>
          </span>
          <span>
            <b>cold fever</b>
            <small>EVERYDAY CARE, DELIVERED</small>
          </span>
        </a>
        <nav aria-label="Customer navigation">
          <a
            href="/shop"
            onClick={(e) => {
              e.preventDefault();
              go("/shop");
            }}
          >
            Shop
          </a>
          <a
            href="/shop/orders"
            onClick={(e) => {
              e.preventDefault();
              if (user) go("/shop/orders");
              else go("/shop/account");
            }}
          >
            Orders
          </a>
          {!customerOnlyApp && (
            <button
              type="button"
              className="mobile-menu-toggle"
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              ⋮
            </button>
          )}
        </nav>
        <div className="store-head-actions">
          <button
            type="button"
            className="mobile-menu-toggle"
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
            style={{
              display: "grid",
              visibility: "visible",
              opacity: 1,
              placeItems: "center",
              width: "38px",
              height: "38px",
              minWidth: "38px",
              background: "#edf5ef",
              color: "#08766b",
              border: "1px solid #cfe3d7",
              borderRadius: "8px",
              fontSize: "28px",
              fontWeight: 700,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            ⋮
          </button>

          <button className="account-link" onClick={() => go("/shop/account")}>
            {user ? `Hi, ${user.name.split(" ")[0]}` : "Sign in"}
          </button>
          <button className="cart-link" onClick={() => go("/shop/cart")}>
            Bag <span>{itemCount}</span>
          </button>
        </div>
        {menuOpen && !customerOnlyApp && (
          <div className="mobile-menu-dropdown">
            <button
              onClick={() => (user ? go("/shop/orders") : go("/shop/account"))}
            >
              <span>▤</span> Orders
            </button>

            <a href="/admin" onClick={() => setMenuOpen(false)}>
              <span>⚙</span> Admin Portal
            </a>

            <a href="/analyst" onClick={() => setMenuOpen(false)}>
              <span>▥</span> Analyst Portal
            </a>
          </div>
        )}
      </header> */}

      <header className="store-header">
        <a
          className="store-brand"
          href="/shop"
          onClick={(e) => {
            e.preventDefault();
            go("/shop");
          }}
        >
          <span className="store-logo">
            C<span>+</span>
          </span>
          <span>
            <b>cold fever</b>
            <small>EVERYDAY CARE, DELIVERED</small>
          </span>
        </a>

        <nav aria-label="Customer navigation">
          <a
            href="/shop"
            onClick={(e) => {
              e.preventDefault();
              go("/shop");
            }}
          >
            Shop
          </a>
          <a
            href="/shop/orders"
            onClick={(e) => {
              e.preventDefault();
              go("/shop/orders");
            }}
          >
            Orders
          </a>
        </nav>

        <div className="store-head-actions">
          <button className="account-link" onClick={() => go("/shop/account")}>
            {user ? `Hi, ${user.name.split(" ")[0]}` : "Sign in"}
          </button>

          <button className="cart-link" onClick={() => go("/shop/cart")}>
            Bag <span>{itemCount}</span>
          </button>

          {!customerOnlyApp && (
            <button
              type="button"
              className="mobile-menu-toggle"
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              ⋮
            </button>
          )}
        </div>

        {menuOpen && !customerOnlyApp && (
          <div className="mobile-menu-dropdown">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                go("/shop/orders");
              }}
            >
              <span>▤</span> Orders
            </button>

            <a href="/admin" onClick={() => setMenuOpen(false)}>
              <span>⚙</span> Admin Portal
            </a>

            <a href="/analyst" onClick={() => setMenuOpen(false)}>
              <span>▥</span> Analyst Portal
            </a>
          </div>
        )}
      </header>

      <main className="store-main">
        {(error || notice) && (
          <div
            className={error ? "store-alert error" : "store-alert success"}
            role="status"
          >
            {error || notice}
            <button
              aria-label="Dismiss message"
              onClick={() => {
                setError("");
                setNotice("");
              }}
            >
              ×
            </button>
          </div>
        )}
        {page === "catalog" && (
          <>
            <section className="store-hero">
              <div>
                <span className="store-kicker">
                  COLD FEVER OTC · ONLINE STORE
                </span>
                <h1>
                  Everyday essentials,
                  <br />
                  delivered with care.
                </h1>
                <p>
                  Browse the active catalogue and order for delivery from an
                  available store.
                </p>
                <a className="hero-button" href="#catalog">
                  Explore catalogue <span>↓</span>
                </a>
              </div>
              <div className="hero-art" aria-hidden="true">
                <div className="hero-circle">
                  <span>+</span>
                </div>
                <div className="hero-caption">
                  CARE, MADE
                  <br />A LITTLE CLOSER
                </div>
              </div>
            </section>
            <section className="catalog-section" id="catalog">
              <div className="section-intro">
                <div>
                  <span className="store-kicker">THE CATALOGUE</span>
                  <h2>Find what you need</h2>
                </div>
                <span className="catalog-count">
                  {filtered.length} products
                </span>
              </div>
              <div className="catalog-tools">
                <label className="search-box">
                  <span aria-hidden="true">⌕</span>
                  <input
                    aria-label="Search products"
                    placeholder="Search products"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label className="category-select">
                  <span className="sr-only">Filter by category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="all">All categories</option>
                    {["cold", "fever", "combo", "general"].map((c) => (
                      <option key={c} value={c}>
                        {c[0].toUpperCase() + c.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {productsLoading ? (
                <div className="loading-state" role="status">
                  Loading active products…
                </div>
              ) : products.length === 0 ? (
                <div className="empty-state">
                  <span>◇</span>
                  <h3>Catalogue unavailable or empty</h3>
                  <p>
                    Check your connection or try again. Products appear here
                    when the backend has active items.
                  </p>
                  <button
                    className="outline-button"
                    onClick={() => void reloadProducts()}
                  >
                    Refresh catalogue
                  </button>
                </div>
              ) : filtered.length === 0 ? (
                <div className="empty-state">
                  <h3>No products match this search</h3>
                  <p>Try another search term or category.</p>
                </div>
              ) : (
                <div className="product-grid">
                  {filtered.map((p, index) => (
                    <article className="shop-card" key={p.id}>
                      <button
                        className={`product-art art-${index % 4}`}
                        aria-label={`View ${p.name} details`}
                        onClick={() => go(`/shop/product/${p.id}`)}
                      >
                        {imageUrl(p.imageUrl) ? (
                          <img src={imageUrl(p.imageUrl)} alt="" />
                        ) : (
                          <span className="art-symbol">
                            {["✳", "＋", "◌", "◇"][index % 4]}
                          </span>
                        )}
                        <span className="art-category">
                          {p.category || "general"}
                        </span>
                      </button>
                      <div className="shop-card-copy">
                        <button
                          className="product-name"
                          onClick={() => go(`/shop/product/${p.id}`)}
                        >
                          {p.name}
                        </button>
                        {p.brand && (
                          <span className="product-brand">
                            {p.brand}
                            {p.strength ? ` · ${p.strength}` : ""}
                            {p.dosageForm ? ` · ${p.dosageForm}` : ""}
                          </span>
                        )}
                        <p>
                          {p.description || "Everyday healthcare essential."}
                        </p>
                        <small className="availability-note">
                          Store availability is checked for your order
                        </small>
                        <div className="card-buy">
                          <strong>{money(p.price)}</strong>
                          <button
                            aria-label={`Add ${p.name} to cart`}
                            onClick={() =>
                              setQuantity(p.id, (cart[p.id] || 0) + 1)
                            }
                          >
                            ＋ Add
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
        {page === "cart" && (
          <section className="content-panel">
            <span className="store-kicker">YOUR BAG</span>
            <h1>Shopping cart</h1>
            {cartLines.length ? (
              <div className="cart-layout">
                <div className="cart-list">
                  {cartLines.map(({ product: p, quantity }) => (
                    <div className="cart-row" key={p.id}>
                      <div className="mini-art">✳</div>
                      <div className="cart-product">
                        <strong>{p.name}</strong>
                        <span>{money(p.price)} each</span>
                      </div>
                      <div className="quantity-control">
                        <button
                          aria-label={`Decrease ${p.name} quantity`}
                          onClick={() => setQuantity(p.id, quantity - 1)}
                        >
                          −
                        </button>
                        <span>{quantity}</span>
                        <button
                          aria-label={`Increase ${p.name} quantity`}
                          onClick={() => setQuantity(p.id, quantity + 1)}
                        >
                          ＋
                        </button>
                      </div>
                      <strong>{money(Number(p.price) * quantity)}</strong>
                      <button
                        className="remove-button"
                        onClick={() => setQuantity(p.id, 0)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <aside className="summary-card">
                  <h2>Order summary</h2>
                  <div>
                    <span>Subtotal</span>
                    <strong>{money(subtotal)}</strong>
                  </div>
                  <div>
                    <span>Delivery</span>
                    <span>Calculated by store</span>
                  </div>
                  <div className="summary-total">
                    <span>Total</span>
                    <strong>{money(subtotal)}</strong>
                  </div>
                  <p>
                    Final item prices and availability are confirmed when your
                    order is submitted.
                  </p>
                  <button
                    className="solid-button"
                    onClick={() => {
                      if (user) {
                        go("/shop/checkout");
                      } else {
                        savePostLoginRedirect("/shop/checkout");
                        go("/shop/account");
                      }
                    }}
                  >
                    Continue to checkout <span>→</span>
                  </button>
                  <button className="text-button" onClick={() => go("/shop")}>
                    Continue shopping
                  </button>
                </aside>
              </div>
            ) : (
              <div className="empty-state">
                <span>◯</span>
                <h2>Your bag is empty</h2>
                <p>Browse the catalogue and add products to get started.</p>
                <button className="solid-button" onClick={() => go("/shop")}>
                  Browse products
                </button>
              </div>
            )}
          </section>
        )}
        {page === "checkout" && (
          <section className="content-panel">
            <span className="store-kicker">SECURE CHECKOUT</span>
            <h1>Delivery details</h1>
            {!user ? (
              <p>Please sign in to place an order.</p>
            ) : (
              <form className="checkout-layout" onSubmit={placeOrder}>
                <div className="checkout-fields">
                  <label>
                    Delivery address
                    <textarea
                      required
                      minLength={10}
                      maxLength={500}
                      rows={4}
                      value={address}
                      onChange={(e) => {
                        setAddress(e.target.value);
                        setCoverage(null);
                        setAvailability(null);
                        setDeliveryCoordinates(null);
                        setCoordinatesConfirmed(false);
                      }}
                      placeholder="House / flat, street, area, city, PIN code"
                    />
                  </label>
                  <button
                    type="button"
                    className="outline-button"
                    disabled={busy || !address.trim()}
                    onClick={checkTypedAddress}
                  >
                    {busy ? "Checking..." : "Check delivery address"}
                  </button>
                  <p className="field-note">
                    Coverage is checked by straight-line distance. Use your
                    current location only when it matches this delivery address;
                    otherwise enter the address coordinates from a map app.
                  </p>
                  <button
                    type="button"
                    className="outline-button"
                    disabled={busy}
                    onClick={useCurrentLocation}
                  >
                    {busy ? "Checking…" : "Use current device location"}
                  </button>
                  <details className="manual-location">
                    <summary>Enter delivery address coordinates</summary>
                    <div className="coordinate-fields">
                      <label>
                        Latitude
                        <input
                          type="number"
                          min="-90"
                          max="90"
                          step="any"
                          inputMode="decimal"
                          value={latitudeDraft}
                          onChange={(e) => {
                            setLatitudeDraft(e.target.value);
                            setCoordinatesConfirmed(false);
                            setCoverage(null);
                          }}
                        />
                      </label>
                      <label>
                        Longitude
                        <input
                          type="number"
                          min="-180"
                          max="180"
                          step="any"
                          inputMode="decimal"
                          value={longitudeDraft}
                          onChange={(e) => {
                            setLongitudeDraft(e.target.value);
                            setCoordinatesConfirmed(false);
                            setCoverage(null);
                          }}
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      className="outline-button"
                      disabled={busy}
                      onClick={checkEnteredAddressCoordinates}
                    >
                      Check these coordinates
                    </button>
                  </details>
                  {deliveryCoordinates && (
                    <label className="coordinate-confirm">
                      <input
                        type="checkbox"
                        checked={coordinatesConfirmed}
                        onChange={(e) =>
                          setCoordinatesConfirmed(e.target.checked)
                        }
                      />{" "}
                      I confirm the checked coordinates match my delivery
                      address above.
                    </label>
                  )}
                  {coverage && (
                    <div
                      className={`coverage-result ${coverage.serviceable ? "available" : "unavailable"}`}
                      role="status"
                    >
                      <strong>{coverage.message}</strong>
                      {coverage.nearestStore && (
                        <span>
                          Nearest store: {coverage.nearestStore.name} ·{" "}
                          {coverage.nearestStore.distanceKm.toFixed(1)} km
                        </span>
                      )}
                      {coverage.deliveryEstimate ? (
                        <span>
                          Estimated delivery:{" "}
                          {coverage.deliveryEstimate.minMinutes}–
                          {coverage.deliveryEstimate.maxMinutes} minutes
                        </span>
                      ) : (
                        coverage.serviceable && (
                          <span>
                            No delivery estimate is configured for this area
                            yet.
                          </span>
                        )
                      )}
                    </div>
                  )}
                  <label>
                    Covered delivery store
                    <select
                      required
                      value={storeId}
                      onChange={(e) => {
                        setStoreId(e.target.value);
                        setAvailability(null);
                      }}
                      disabled={!coverage?.serviceable}
                    >
                      <option value="">Check your address first</option>
                      {stores
                        .filter((s) => s.id === coverage?.nearestStore?.id)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} · {s.address}
                          </option>
                        ))}
                      {coverage?.serviceable &&
                        coverage.nearestStore &&
                        stores.length === 0 && (
                          <option value={coverage.nearestStore.id}>
                            {coverage.nearestStore.name} ·{" "}
                            {coverage.nearestStore.address}
                          </option>
                        )}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="outline-button"
                    disabled={busy || !storeId || !cartLines.length}
                    onClick={refreshAvailability}
                  >
                    {busy ? "Checking…" : "Check stock and current prices"}
                  </button>
                  {availability &&
                    availability.fingerprint === checkoutFingerprint && (
                      <div className="availability-review" aria-live="polite">
                        {availability.lines.map((line) => (
                          <p key={line.productId}>
                            <strong>{line.name || "Product"}</strong>:{" "}
                            {line.available
                              ? `${line.availableQuantity} available · ${money(line.unitPrice)}/unit`
                              : `Only ${line.availableQuantity} available; ${line.requestedQuantity} requested`}
                          </p>
                        ))}
                      </div>
                    )}
                  {availability &&
                    availability.fingerprint !== checkoutFingerprint && (
                      <p className="field-note">
                        Your cart, address or store changed. Check availability
                        again before ordering.
                      </p>
                    )}
                  <p className="field-note">
                    Final price and inventory are checked again by the server
                    while placing the order. If either changes, the order is
                    rejected and you can review the updated information.
                  </p>
                  <button
                    className="solid-button"
                    disabled={
                      busy ||
                      !coverage?.serviceable ||
                      !deliveryCoordinates ||
                      !coordinatesConfirmed ||
                      !storeId ||
                      !availability ||
                      availability.fingerprint !== checkoutFingerprint ||
                      availability.lines.some((line) => !line.available)
                    }
                  >
                    {busy
                      ? "Submitting order…"
                      : "Place order and continue to payment"}{" "}
                    <span>→</span>
                  </button>
                </div>
                <aside className="summary-card">
                  <h2>Review your order</h2>
                  {cartLines.map(({ product: p, quantity }) => (
                    <div className="review-line" key={p.id}>
                      <span>
                        {p.name} × {quantity}
                      </span>
                      <strong>{money(Number(p.price) * quantity)}</strong>
                    </div>
                  ))}
                  <div className="summary-total">
                    <span>Item subtotal</span>
                    <strong>{money(subtotal)}</strong>
                  </div>
                  <p className="field-note">
                    The backend returns the authoritative amount due. Separate
                    delivery fees, tax lines and discounts are not configured in
                    the current order model, so this summary does not estimate
                    them.
                  </p>
                  {SUPPORT_EMAIL && (
                    <p>
                      <a href={`mailto:${SUPPORT_EMAIL}`}>
                        Checkout help: {SUPPORT_EMAIL}
                      </a>
                    </p>
                  )}
                </aside>
              </form>
            )}
          </section>
        )}
        {page === "account" && (
          <section className="account-layout">
            <div className="account-message">
              <span className="store-kicker">YOUR COLD FEVER ACCOUNT</span>
              <h1>
                {user
                  ? `Welcome, ${user.name.split(" ")[0]}.`
                  : "Care that fits your day."}
              </h1>
              <p>
                Sign in to check out and view your orders, or create an account
                to get started.
              </p>
              {user && (
                <>
                  <div className="account-detail">
                    <span>Name</span>
                    <strong>{user.name}</strong>
                  </div>
                  <div className="account-detail">
                    <span>Email</span>
                    <strong>{user.email}</strong>
                  </div>
                  <button className="outline-button" onClick={signOut}>
                    Sign out
                  </button>
                </>
              )}
            </div>
            {!user && (
              <form className="auth-card" onSubmit={authenticate}>
                <div className="auth-tabs">
                  <button
                    type="button"
                    className={authMode === "login" ? "selected" : ""}
                    onClick={() => setAuthMode("login")}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    className={authMode === "register" ? "selected" : ""}
                    onClick={() => setAuthMode("register")}
                  >
                    Create account
                  </button>
                </div>
                {authMode === "register" && (
                  <label>
                    Full name
                    <input
                      name="name"
                      minLength={2}
                      maxLength={100}
                      required
                      autoComplete="name"
                    />
                  </label>
                )}
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    maxLength={255}
                  />
                </label>
                {authMode === "register" && (
                  <label>
                    Phone number
                    <input
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]{10,15}"
                      required
                      autoComplete="tel"
                    />
                  </label>
                )}
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    minLength={8}
                    maxLength={72}
                    required
                    autoComplete={
                      authMode === "login" ? "current-password" : "new-password"
                    }
                  />
                </label>
                <button className="solid-button" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : authMode === "login"
                      ? "Sign in"
                      : "Create account"}{" "}
                  <span>→</span>
                </button>
                <p className="field-note">
                  Passwords are sent securely to the project API and are never
                  stored in the storefront.
                </p>
              </form>
            )}
          </section>
        )}
        {page === "orders" && (
          <section className="content-panel">
            <span className="store-kicker">YOUR ACCOUNT</span>
            <h1>Your orders</h1>
            {!user ? (
              <div className="empty-state">
                <h2>Sign in to view orders</h2>
                <button
                  className="solid-button"
                  onClick={() => go("/shop/account")}
                >
                  Sign in
                </button>
              </div>
            ) : orders.length ? (
              <div className="orders-list">
                {orders.map((o) => (
                  <button
                    className="order-card"
                    key={o.id}
                    onClick={() => go(`/shop/orders/${o.id}`)}
                  >
                    <span>
                      <small>ORDER · {o.id.slice(0, 8).toUpperCase()}</small>
                      <b>
                        {new Date(o.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </b>
                    </span>
                    <span className="status-pill">
                      {o.status.replaceAll("_", " ")}
                    </span>
                    <strong>{money(o.totalAmount)}</strong>
                    <span>View order →</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span>◫</span>
                <h2>No orders yet</h2>
                <p>Your orders will appear here after checkout.</p>
                <button className="solid-button" onClick={() => go("/shop")}>
                  Browse products
                </button>
              </div>
            )}
          </section>
        )}
        {page === "order" && (
          <section className="content-panel">
            <button
              className="text-button back-link"
              onClick={() => go("/shop/orders")}
            >
              ← Back to orders
            </button>
            {detail && detail.order.id === currentOrderId ? (
              <>
                <span className="store-kicker">
                  ORDER · {detail.order.id.slice(0, 8).toUpperCase()}
                </span>
                <h1>Order details</h1>
                {orderError && (
                  <p className="field-note" role="status">
                    Order updates could not be refreshed. Showing the most
                    recent saved details.
                  </p>
                )}
                <div className="order-detail-grid">
                  <div className="order-detail-main">
                    <div className="status-banner">
                      <span className="status-pill">
                        {detail.order.status.replaceAll("_", " ")}
                      </span>
                      <span>Payment: {detail.order.paymentStatus}</span>
                      {detail.delivery && (
                        <span>
                          Delivery:{" "}
                          {detail.delivery.status.replaceAll("_", " ")}
                        </span>
                      )}
                    </div>
                    <h2>Items</h2>
                    {detail.items.map((i) => (
                      <div className="review-line order-item" key={i.id}>
                        <span>
                          {i.productName} × {i.quantity}
                        </span>
                        <strong>{money(i.subtotal)}</strong>
                      </div>
                    ))}
                    <div className="summary-total">
                      <span>Amount due (server-calculated)</span>
                      <strong>{money(detail.order.totalAmount)}</strong>
                    </div>
                    <h2>Order progress</h2>
                    {history.length ? (
                      <div className="timeline">
                        {history.map((h, i) => (
                          <div key={`${h.new_status}-${i}`}>
                            <i />
                            <b>{(h.new_status || "").replaceAll("_", " ")}</b>
                            <span>
                              {new Date(h.created_at).toLocaleString("en-IN")}
                            </span>
                            {h.note && <small>{h.note}</small>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="field-note">
                        No additional status updates have been recorded yet.
                      </p>
                    )}
                    <section className="tracking-card" aria-live="polite">
                      <h2>Delivery location</h2>
                      {!detail.delivery ? (
                        <p className="field-note">
                          A delivery partner has not been assigned yet.
                        </p>
                      ) : tracking?.data?.latitude != null &&
                        tracking.data.longitude != null ? (
                        <>
                          <p>
                            Latest GPS update:{" "}
                            {tracking.data.recorded_at
                              ? new Date(
                                  tracking.data.recorded_at,
                                ).toLocaleString("en-IN")
                              : "time unavailable"}{" "}
                            ·{" "}
                            {Date.now() -
                              new Date(
                                tracking.data.recorded_at || 0,
                              ).getTime() >
                            120000
                              ? "This location may be stale."
                              : "Recent update."}
                          </p>
                          <a
                            href={`https://www.google.com/maps?q=${tracking.data.latitude},${tracking.data.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View latest location on map
                          </a>
                          {tracking.error && (
                            <p className="field-note">
                              Could not refresh tracking. Showing the last
                              successful update.
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="field-note">
                          {tracking?.error
                            ? "Delivery location is temporarily unavailable. Order status history remains available."
                            : "No courier GPS update has been received yet. The app will check for updates while delivery is active."}
                        </p>
                      )}
                    </section>
                    <p className="field-note">
                      The amount shown is the server-calculated order amount.
                      Separate fees, tax, discount and refund breakdowns are not
                      available in the current order API.
                    </p>
                  </div>
                  <aside className="summary-card">
                    <h2>Delivery</h2>
                    <p>{detail.order.deliveryAddress}</p>
                    <span className="field-note">
                      Placed{" "}
                      {new Date(detail.order.createdAt).toLocaleString("en-IN")}
                    </span>
                    {detail.order.paymentStatus === "pending" &&
                      detail.order.status !== "cancelled" && (
                        <button
                          className="solid-button"
                          disabled={busy}
                          onClick={() => retryPayment(detail.order.id)}
                        >
                          {busy ? "Opening checkout…" : "Retry payment"}
                        </button>
                      )}
                    {detail.order.paymentStatus === "refunded" && (
                      <p className="field-note">
                        The backend records this payment as refunded. Contact
                        support for transaction details.
                      </p>
                    )}
                    {["pending", "confirmed"].includes(detail.order.status) &&
                    detail.order.paymentStatus === "pending" ? (
                      <button
                        className="outline-button"
                        disabled={busy}
                        onClick={() => cancelCustomerOrder(detail.order.id)}
                      >
                        {busy ? "Cancelling…" : "Cancel order"}
                      </button>
                    ) : (
                      detail.order.status !== "cancelled" && (
                        <p className="field-note">
                          Cancellation is unavailable for this order state.
                          Contact support for help; the app cannot initiate a
                          refund.
                        </p>
                      )
                    )}
                    {SUPPORT_EMAIL ? (
                      <p>
                        <a
                          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Help with order ${detail.order.id}`)}`}
                        >
                          Contact order support
                        </a>
                      </p>
                    ) : (
                      <p className="field-note">
                        Customer support contact is not configured in this app.
                        Please contact your pharmacy directly.
                      </p>
                    )}
                  </aside>
                </div>
              </>
            ) : orderLoading ? (
              <div className="loading-state" role="status">
                Loading order details…
              </div>
            ) : orderError ? (
              <div className="empty-state">
                <h2>Could not load this order</h2>
                <p>{orderError}</p>
                <button
                  className="outline-button"
                  onClick={() =>
                    currentOrderId && void reloadOrder(currentOrderId)
                  }
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="loading-state">
                Order details are not available.
              </div>
            )}
          </section>
        )}
        {product &&
          page === "catalog" &&
          product.id === path.match(/^\/shop\/product\/([^/]+)$/)?.[1] && (
            <div className="product-overlay" onClick={() => go("/shop")}>
              <section
                className="product-detail"
                role="dialog"
                aria-modal="true"
                aria-labelledby="product-detail-title"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  className="close-detail"
                  onClick={() => go("/shop")}
                  aria-label="Close product details"
                >
                  ×
                </button>
                <div className="detail-art">
                  {imageUrl(product.imageUrl) ? (
                    <img src={imageUrl(product.imageUrl)} alt="" />
                  ) : (
                    <span>✳</span>
                  )}
                </div>
                <span className="store-kicker">
                  {product.category || "GENERAL"}
                </span>
                <h2 id="product-detail-title">{product.name}</h2>
                {product.brand && (
                  <p>
                    {product.brand}
                    {product.manufacturer ? ` · ${product.manufacturer}` : ""}
                  </p>
                )}
                {(product.strength ||
                  product.dosageForm ||
                  product.packSize) && (
                  <p>
                    {[product.strength, product.dosageForm, product.packSize]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {product.composition && (
                  <p>
                    <b>Composition:</b> {product.composition}
                  </p>
                )}
                <p>{product.description || "Everyday healthcare essential."}</p>
                {product.safetyInformation && (
                  <p className="safety-note">
                    <b>Warnings / regulatory information:</b>{" "}
                    {product.safetyInformation}
                  </p>
                )}
                {product.storageInstructions && (
                  <p>
                    <b>Storage:</b> {product.storageInstructions}
                  </p>
                )}
                <div className="detail-price">{money(product.price)}</div>
                <p className="field-note">
                  Store availability is confirmed at checkout. Product
                  information is supplied by the catalog and is not medical
                  advice.
                </p>
                <button
                  className="solid-button"
                  onClick={() => {
                    setQuantity(product.id, (cart[product.id] || 0) + 1);
                    go("/shop/cart");
                  }}
                >
                  Add to bag <span>＋</span>
                </button>
              </section>
            </div>
          )}
      </main>
      <footer className="store-footer">
        <span>Cold Fever OTC</span>
        <span>
          For product questions, consult a qualified healthcare professional.
        </span>
      </footer>
    </div>
  );
}

function historyReplace(path: string) { window.history.pushState({}, '', path) }
