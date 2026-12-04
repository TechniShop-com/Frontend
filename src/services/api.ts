import { CartItem, Product, ProductCategory, User, Order, DiscountCoupon, ProductReview, ReviewStats } from '../types';
import { supabase } from '../lib/supabase';
import { toStringArray } from '../utils/toStringArray';
import { FREE_SHIPPING_THRESHOLD, type DeliveryMethod } from '../config/shipping';

type ProductRow = Record<string, unknown>;

const parseProduct = (product: ProductRow): Product => ({
  ...(product as unknown as Product),
  imageUrl: typeof product.imageUrl === 'string' ? product.imageUrl : '',
  price: Number(product.price) || 0,
  stock: typeof product.stock === 'number' ? product.stock : null,
  categoryId: (product.category_id as string | null | undefined) ?? null,
  images: toStringArray(product.images),
  isActive: product.is_active !== false,
  colors: toStringArray(product.colors),
  sizes: toStringArray(product.sizes),
});

export const DEFAULT_AVATAR = 'https://api.dicebear.com/7.x/adventurer/svg?seed=TechniHero&backgroundColor=b6e3f4,c0aede,d1d4f9';

export const profileFromRow = (row: any): User => ({
  id: row.id,
  name: row.name,
  email: row.email,
  avatarUrl: row.avatarUrl || DEFAULT_AVATAR,
  role: (row.role === 'admin' || row.role === 'ADMIN') ? 'admin' : 'customer',
});

// Cache pełnego katalogu (wywołania bez parametrów) na 60 s.
const PRODUCTS_CACHE_TTL = 60_000;
let productsCache: { at: number; promise: Promise<Product[]> } | null = null;

export const invalidateProductsCache = () => {
  productsCache = null;
};

const fetchProducts = async (params?: { brand?: string; gender?: string; search?: string }): Promise<Product[]> => {
  let query = supabase.from('Product').select('*').eq('is_active', true).order('createdAt', { ascending: false });
  if (params?.brand) query = query.eq('brand', params.brand);
  if (params?.gender) query = query.eq('gender', params.gender);
  if (params?.search) query = query.ilike('title', `%${params.search}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(parseProduct);
};

// Public catalogue: return only products currently published in the store.
export const getProducts = async (params?: { brand?: string; gender?: string; search?: string }): Promise<Product[]> => {
  const hasParams = !!(params && (params.brand || params.gender || params.search));
  if (hasParams) return fetchProducts(params);
  if (productsCache && Date.now() - productsCache.at < PRODUCTS_CACHE_TTL) return productsCache.promise;
  const entry = { at: Date.now(), promise: fetchProducts() };
  productsCache = entry;
  entry.promise.catch(() => {
    if (productsCache === entry) productsCache = null;
  });
  return entry.promise;
};

export const getProductById = async (id: string): Promise<Product | null> => {
  const { data, error } = await supabase.from('Product').select('*').eq('id', id).eq('is_active', true).maybeSingle();
  if (error) throw error;
  return data ? parseProduct(data) : null;
};

export const getCategories = async (): Promise<ProductCategory[]> => {
  const { data, error } = await supabase.from('product_categories').select('id,name').order('name');
  if (error) throw error;
  return data ?? [];
};

// ==========================================
// KOSZYK I ZAMÓWIENIA (ORDERS & CART)
// ==========================================

const currentUserId = async () => {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Musisz być zalogowany');
  return id;
};

// Kwoty liczone w groszach, tak jak numeric w bazie (round half away from zero).
// toPrecision(15) usuwa szum zmiennoprzecinkowy (np. 128.7 * 100 = 12869.999…).
const toCents = (value: number) => Math.round(Number((value * 100).toPrecision(15)));

// Suma koszyka jak w create_order: cena jednostkowa zaokrąglona do groszy × ilość.
export const cartSubtotal = (items: CartItem[]): number =>
  items.reduce((sum, item) => sum + toCents(Number(item.product.price) || 0) * item.quantity, 0) / 100;

const formatCart = (row: any): CartItem => ({
  id: row.id,
  product: parseProduct(row.product),
  selectedColor: row.selectedColor,
  selectedSize: row.selectedSize,
  quantity: row.quantity,
});

export const getCart = async () => {
  const user_id = await currentUserId();
  const { data, error } = await supabase
    .from('cart_items')
    .select('*, product:Product(*)')
    .eq('user_id', user_id)
    .order('createdAt');
  if (error) throw error;
  const rows = data || [];
  const items = rows.filter(row => row.product && row.product.is_active !== false).map(formatCart);
  return {
    items,
    unavailableCount: rows.length - items.length,
    unavailableIds: rows.filter(row => !row.product || row.product.is_active === false).map(row => row.id as number),
    totalPrice: cartSubtotal(items),
    totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
  };
};

export const addToCartApi = async (
  productId: string,
  selectedColor: string,
  selectedSize: string,
  quantity = 1
) => {
  const user_id = await currentUserId();
  const { data: rows, error: selectError } = await supabase
    .from('cart_items')
    .select('id, quantity')
    .match({ user_id, productId, selectedColor, selectedSize })
    .order('id')
    .limit(1);
  if (selectError) throw selectError;
  const existing = rows?.[0];
  const result = existing
    ? await supabase
        .from('cart_items')
        .update({ quantity: existing.quantity + quantity })
        .eq('id', existing.id)
        .select('*, product:Product(*)')
        .single()
    : await supabase
        .from('cart_items')
        .insert({ user_id, productId, selectedColor, selectedSize, quantity })
        .select('*, product:Product(*)')
        .single();
  if (result.error) throw result.error;
  return formatCart(result.data);
};

export const updateCartItemApi = async (id: number, quantity: number) => {
  if (quantity <= 0) return removeCartItemApi(id);
  const { data, error } = await supabase
    .from('cart_items')
    .update({ quantity })
    .eq('id', id)
    .select('*, product:Product(*)')
    .single();
  if (error) throw error;
  return formatCart(data);
};

export const removeCartItemApi = async (id: number) => {
  const { error } = await supabase.from('cart_items').delete().eq('id', id);
  if (error) throw error;
};

export const clearCartApi = async () => {
  const user_id = await currentUserId();
  const { error } = await supabase.from('cart_items').delete().eq('user_id', user_id);
  if (error) throw error;
};

// ==========================================
// ZARZĄDZANIE ZAMÓWIENIAMI (ORDERS MANAGEMENT)
// ==========================================

export type CheckoutPaymentMethod = 'blik' | 'karta' | 'paypo' | 'odbior';

export interface CreateOrderResult {
  orderId: number;
  status: 'PENDING';
  subtotal: number;
  discountAmount: number;
  deliveryCost: number;
  totalPrice: number;
  couponCode: string | null;
  freeShipping: boolean;
  items: CartItem[];
}

// Błąd zamówienia z komunikatem gotowym do pokazania klientowi.
export class OrderError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = 'OrderError';
  }
}

const orderErrorMessage = (
  error: { code?: string; message?: string; details?: string | null },
  items: CartItem[]
): string => {
  const detail = error.details ?? '';
  const title = items.find((item) => item.product.id === detail)?.product.title;
  const product = title ? `„${title}”` : 'z koszyka';
  if (error.code === '42501') {
    return 'Sesja wygasła lub konto jest nieaktywne. Zaloguj się ponownie, aby złożyć zamówienie.';
  }
  switch (error.message) {
    case 'INVALID_CUSTOMER_NAME': return 'Podaj poprawne imię i nazwisko (maksymalnie 200 znaków).';
    case 'INVALID_EMAIL': return 'Podaj poprawny adres email.';
    case 'INVALID_ADDRESS': return 'Podaj poprawny adres dostawy (maksymalnie 500 znaków).';
    case 'INVALID_PHONE': return 'Numer telefonu może mieć maksymalnie 40 znaków.';
    case 'INVALID_PAYMENT_METHOD': return 'Wybierz poprawną metodę płatności.';
    case 'INVALID_DELIVERY_METHOD': return 'Wybierz poprawny sposób dostawy.';
    case 'INVALID_ITEMS': return 'Koszyk zawiera nieprawidłowe pozycje (maksymalnie 50). Odśwież koszyk i spróbuj ponownie.';
    case 'ORDER_TOO_LARGE': return 'Jedno zamówienie może zawierać maksymalnie 99 sztuk. Przy większym zamówieniu skontaktuj się ze sklepem.';
    case 'TOO_MANY_PENDING_ORDERS': return 'Masz już 5 nieopłaconych zamówień oczekujących na realizację. Poczekaj na ich obsłużenie lub skontaktuj się ze sklepem.';
    case 'TOO_MANY_COUPON_ATTEMPTS': return 'Zbyt wiele prób użycia kodów rabatowych. Odczekaj 15 minut lub złóż zamówienie bez kodu.';
    case 'ORDER_TOTAL_UNAVAILABLE': return 'Nie udało się wyliczyć kwoty zamówienia. Odśwież koszyk i spróbuj ponownie.';
    case 'INVALID_QUANTITY': return `Nieprawidłowa ilość produktu ${product}. Dozwolone jest od 1 do 99 sztuk.`;
    case 'PRODUCT_UNAVAILABLE': return `Produkt ${product} jest już niedostępny. Usuń go z koszyka, aby kontynuować.`;
    case 'STOCK_UNKNOWN': return `Nie można potwierdzić dostępności produktu ${product}. Spróbuj później lub skontaktuj się ze sklepem.`;
    case 'INSUFFICIENT_STOCK': return `Niewystarczający stan produktu ${product}. Zmień ilość w koszyku.`;
    case 'INVALID_VARIANT': return `Wybrany wariant produktu ${product} jest niedostępny. Usuń go z koszyka i wybierz aktualny wariant.`;
    case 'COUPON_NOT_AVAILABLE': return `Kod rabatowy "${detail}" nie istnieje, wygasł lub wyczerpał limit użyć. Usuń go i spróbuj ponownie.`;
    case 'COUPON_MIN_ORDER_NOT_MET': {
      const min = Number(detail);
      return Number.isFinite(min)
        ? `Kod rabatowy wymaga minimalnej kwoty zamówienia ${min.toFixed(2)} zł.`
        : 'Kod rabatowy wymaga wyższej kwoty zamówienia.';
    }
    default: return 'Nie udało się zapisać zamówienia. Sprawdź połączenie i spróbuj ponownie.';
  }
};

// Zamówienie tworzy serwer (RPC create_order): ceny, stany magazynowe, kupon i koszt
// dostawy są liczone i blokowane w bazie. Klient wysyła tylko identyfikatory, warianty i ilości.
export const createOrderApi = async (orderData: {
  name: string;
  email: string;
  address: string;
  phone?: string;
  paymentMethod: CheckoutPaymentMethod;
  deliveryMethod: DeliveryMethod;
  couponCode?: string | null;
  items: CartItem[];
}): Promise<CreateOrderResult> => {
  const { data, error } = await supabase.rpc('create_order', {
    p_items: orderData.items.map((item) => ({
      product_id: item.product.id,
      color: item.selectedColor ?? null,
      size: item.selectedSize ?? null,
      quantity: item.quantity,
      // Serwer usuwa z koszyka tylko te wiersze (pozycje dodane w innej karcie zostają).
      cart_item_id: typeof item.id === 'number' ? item.id : null,
    })),
    p_customer_name: orderData.name,
    p_email: orderData.email,
    p_address: orderData.address,
    p_phone: orderData.phone?.trim() || null,
    p_payment_method: orderData.paymentMethod,
    p_delivery_method: orderData.deliveryMethod,
    p_coupon_code: orderData.couponCode?.trim() || null,
  });

  if (error) throw new OrderError(orderErrorMessage(error, orderData.items), error.message);
  // Niedostępny kod rabatowy jest zwracany jako obiekt błędu (serwer liczy nieudane próby).
  if (data && typeof data.error === 'string') {
    throw new OrderError(
      orderErrorMessage({ message: data.error, details: typeof data.detail === 'string' ? data.detail : null }, orderData.items),
      data.error
    );
  }
  if (!data || data.order_id == null) throw new OrderError('Nie udało się zapisać zamówienia.');

  const result: CreateOrderResult = {
    orderId: Number(data.order_id),
    status: 'PENDING',
    subtotal: Number(data.subtotal) || 0,
    discountAmount: Number(data.discount_amount) || 0,
    deliveryCost: Number(data.delivery_cost) || 0,
    totalPrice: Number(data.total_price) || 0,
    couponCode: data.coupon_code ?? null,
    freeShipping: data.free_shipping === true,
    items: Array.isArray(data.items) ? data.items : [],
  };

  try {
    const { error: emailError } = await supabase.functions.invoke('send-order-email', {
      body: { orderId: result.orderId },
    });
    if (emailError) console.warn('Nie udało się wysłać potwierdzenia zamówienia:', emailError);
  } catch (err) {
    console.warn('Nie udało się wysłać potwierdzenia zamówienia:', err);
  }
  return result;
};

const optionalNumber = (value: unknown) => (value == null ? undefined : Number(value));

export const getMyOrdersApi = async (): Promise<Order[]> => {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('orders').select('*').eq('user_id', userId).order('createdAt', { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => ({
    id: row.id, customerName: row.customerName, email: row.email, address: row.address,
    phone: row.phone ?? undefined,
    paymentMethod: row.paymentMethod, totalPrice: Number(row.totalPrice), status: row.status,
    createdAt: row.createdAt, items: typeof row.items === 'string' ? JSON.parse(row.items) : row.items || [],
    subtotal: optionalNumber(row.subtotal),
    discountAmount: optionalNumber(row.discount_amount),
    deliveryCost: optionalNumber(row.delivery_cost),
    deliveryMethod: row.delivery_method ?? undefined,
    couponCode: row.coupon_code ?? undefined,
  }));
};

// ==========================================
// UŻYTKOWNICY I AUTORYZACJA (USERS & AUTH)
// ==========================================

export const registerUserApi = async (name: string, email: string, password: string) => {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  });
  if (error) throw error;
  if (!data.user) throw new Error('Nie udało się utworzyć użytkownika');
  if (!data.session) {
    return {
      message: 'Konto utworzone. Sprawdź skrzynkę i potwierdź adres email.',
      user: null,
      requiresEmailConfirmation: true,
    };
  }
  const profile = {
    id: data.user.id,
    name,
    email,
    avatarUrl: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(name)}`,
  };
  const { data: row, error: profileError } = await supabase.from('profiles').upsert(profile).select().single();
  if (profileError) throw profileError;
  return { message: 'Rejestracja zakończona sukcesem', user: profileFromRow(row) };
};

// ==========================================
// STAN KONTA I DEZAKTYWACJA
// ==========================================

/** Stan konta zalogowanego użytkownika (RLS ukrywa profil dezaktywowanego konta przed nim samym). */
export type AccountState = 'none' | 'active' | 'deactivating' | 'deactivated' | 'restoring';

export const getMyAccountStateApi = async (): Promise<AccountState | null> => {
  const { data, error } = await supabase.rpc('my_account_state');
  if (error || typeof data !== 'string') return null;
  return data as AccountState;
};

/**
 * Wynik dezaktywacji:
 * - completed   — konto zablokowane i potwierdzone;
 * - pending     — dane są już zablokowane, blokada logowania zostanie dokończona
 *                 (ponowne wywołanie albo skrypt operatora ją kończy);
 * - not_started — nic nie zmieniono, konto jest aktywne.
 */
export type DeactivationResult =
  | { status: 'completed' }
  | { status: 'pending' }
  | { status: 'not_started'; reason?: string };

const invokeDeactivation = async (): Promise<DeactivationResult> => {
  const { data, error } = await supabase.functions.invoke('deactivate-account');
  if (!error && (data?.status === 'completed' || data?.status === 'pending')) return { status: data.status };
  // Błąd sieci lub odpowiedź inna niż oczekiwana nie mówi, czy coś się zmieniło —
  // rozstrzyga stan konta w bazie.
  const state = await getMyAccountStateApi();
  if (state === 'deactivated') return { status: 'completed' };
  if (state === 'deactivating') return { status: 'pending' };
  let reason: string | undefined;
  try {
    const body = await (error as { context?: Response } | null)?.context?.json?.();
    reason = typeof body?.reason === 'string' ? body.reason : undefined;
  } catch {}
  return { status: 'not_started', reason };
};

export const deactivateAccountApi = async (): Promise<DeactivationResult> => {
  const first = await invokeDeactivation();
  if (first.status !== 'pending') return first;
  // Kroki są idempotentne — jedna ponowna próba zwykle wystarcza przy chwilowej awarii Auth.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  try {
    return await invokeDeactivation();
  } catch {
    return first;
  }
};

export class AccountUnavailableError extends Error {}

const accountUnavailableMessage = (state: AccountState | null) =>
  state === 'restoring'
    ? 'To konto jest właśnie przywracane przez obsługę sklepu. Spróbuj ponownie później.'
    : state === 'deactivating' || state === 'deactivated'
    ? 'To konto zostało dezaktywowane. Jeśli chcesz je przywrócić, skontaktuj się z obsługą sklepu.'
    : 'Nie udało się wczytać profilu tego konta. Spróbuj ponownie lub skontaktuj się z obsługą sklepu.';

/**
 * Sesja Supabase bez dostępnego profilu (konto dezaktywowane, przywracane albo sesja
 * sprzed przywrócenia) — zamykamy ją lokalnie, żeby aplikacja nie utknęła w stanie
 * „zalogowany w Auth, wylogowany w sklepie”. Rozpoczętą dezaktywację dokańczamy.
 */
export const closeUnusableSession = async (knownState?: AccountState | null): Promise<AccountState | null> => {
  const state = knownState !== undefined ? knownState : await getMyAccountStateApi();
  if (state === 'deactivating') {
    try {
      await supabase.functions.invoke('deactivate-account');
    } catch {}
  }
  await supabase.auth.signOut({ scope: 'local' });
  return state;
};

export const loginUserApi = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle();
  if (profileError || !profile) {
    const state = await closeUnusableSession();
    throw new AccountUnavailableError(accountUnavailableMessage(state));
  }
  return { message: 'Logowanie udane', user: profileFromRow(profile) };
};

// Potwierdza obecne hasło przed jego zmianą. Ponowne logowanie tego samego użytkownika
// jedynie odświeża sesję; nieudana próba nie usuwa bieżącej sesji.
const verifyCurrentPassword = async (userId: string, currentPassword?: string) => {
  if (!currentPassword) throw new Error('Podaj obecne hasło, aby ustawić nowe.');
  const { data: sessionData } = await supabase.auth.getSession();
  const sessionUser = sessionData.session?.user;
  if (!sessionUser?.email || sessionUser.id !== userId) {
    throw new Error('Sesja wygasła. Zaloguj się ponownie, aby zmienić hasło.');
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: sessionUser.email,
    password: currentPassword,
  });
  if (error) {
    if (error.status === 429) throw new Error('Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.');
    if (error.code === 'invalid_credentials' || error.status === 400) {
      throw new Error('Obecne hasło jest nieprawidłowe.');
    }
    throw new Error('Nie udało się zweryfikować obecnego hasła. Spróbuj ponownie.');
  }
  if (data.user?.id !== userId) throw new Error('Nie udało się potwierdzić tożsamości. Zaloguj się ponownie.');
};

// Czy konto ma logowanie e-mailem i hasłem. Konta założone przez Google nie mają
// obecnego hasła, więc ustawiają je kodem wysłanym na adres e-mail konta.
export const hasPasswordIdentityApi = async (): Promise<boolean> => {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sesja wygasła. Zaloguj się ponownie.');
  if (data.user.identities?.some((identity) => identity.provider === 'email')) return true;
  const providers = data.user.app_metadata?.providers;
  if (Array.isArray(providers)) return providers.includes('email');
  return data.user.app_metadata?.provider === 'email';
};

// Wysyła jednorazowy kod (nonce) na adres e-mail konta, potrzebny do ustawienia hasła.
export const sendPasswordCodeApi = async () => {
  const { error } = await supabase.auth.reauthenticate();
  if (error) {
    if (error.status === 429) throw new Error('Kod został wysłany niedawno. Odczekaj chwilę przed ponowną wysyłką.');
    throw new Error('Nie udało się wysłać kodu weryfikacyjnego. Spróbuj ponownie.');
  }
};

export const updateUserProfileApi = async (
  userId: string,
  data: {
    name?: string;
    email?: string;
    avatarUrl?: string;
    password?: string;
    currentPassword?: string;
    newPassword?: string;
    // Kod z e-maila (reauthenticate) dla kont bez hasła, np. logujących się przez Google.
    nonce?: string;
  }
) => {
  const profileData: Record<string, string> = {};
  let message = 'Profil został pomyślnie zaktualizowany';
  if (data.name) profileData.name = data.name;
  if (data.email) {
    const { data: sessionData } = await supabase.auth.getSession();
    const currentAuthEmail = sessionData.session?.user.email;
    if (currentAuthEmail && data.email.trim().toLowerCase() !== currentAuthEmail.toLowerCase()) {
      // Zmiana adresu logowania wymaga potwierdzenia; profiles.email zsynchronizuje się po potwierdzeniu.
      const { error } = await supabase.auth.updateUser({ email: data.email.trim() });
      if (error) throw error;
      message = 'Wysłaliśmy link potwierdzający na nowy adres email. Zmiana zacznie obowiązywać po potwierdzeniu.';
    }
  }
  if (data.avatarUrl !== undefined) profileData.avatarUrl = data.avatarUrl;
  if (Object.keys(profileData).length) {
    const { error } = await supabase.from('profiles').update(profileData).eq('id', userId);
    if (error) throw error;
  }
  const newPassword = data.newPassword || data.password;
  if (newPassword) {
    const nonce = data.nonce?.trim();
    if (nonce) {
      const { error } = await supabase.auth.updateUser({ password: newPassword, nonce });
      if (error) {
        if (error.status === 429) throw new Error('Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.');
        throw new Error('Kod weryfikacyjny jest nieprawidłowy lub wygasł. Wyślij nowy kod i spróbuj ponownie.');
      }
    } else {
      await verifyCurrentPassword(userId, data.currentPassword);
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
    }
  }
  const { data: row, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (error) throw error;
  return { message, user: profileFromRow(row) };
};

export const googleAuthApi = async () => {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/login` },
  });
  if (error) throw error;
};

// ==========================================
// KODY RABATOWE (COUPONS & PROMOTIONS)
// ==========================================

const couponFromRow = (row: any): DiscountCoupon => ({
  id: row.id,
  code: row.code,
  type: row.type,
  value: Number(row.value) || 0,
  description: row.description ?? '',
  minOrderValue: row.min_order_value == null ? undefined : Number(row.min_order_value),
  active: row.active !== false,
  expiresAt: row.expires_at ?? null,
  usageLimit: row.usage_limit ?? null,
  usageCount: Number(row.usage_count) || 0,
});

const normalizeCouponCode = (code: string) => (code || '').trim().toUpperCase();

// Zarządzanie kuponami (tylko personel sklepu; RLS na discount_coupons).
export const getCouponsApi = async (): Promise<DiscountCoupon[]> => {
  const { data, error } = await supabase.from('discount_coupons').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(couponFromRow);
};

export const createCouponApi = async (coupon: DiscountCoupon): Promise<DiscountCoupon[]> => {
  const { error } = await supabase.from('discount_coupons').insert({
    code: normalizeCouponCode(coupon.code),
    type: coupon.type,
    value: coupon.type === 'FREE_SHIPPING' ? 0 : coupon.value,
    description: coupon.description ?? '',
    min_order_value: coupon.minOrderValue ?? null,
    active: coupon.active ?? true,
    expires_at: coupon.expiresAt ?? null,
    usage_limit: coupon.usageLimit ?? null,
  });
  if (error) {
    if (error.code === '23505') throw new Error(`Kod rabatowy "${normalizeCouponCode(coupon.code)}" już istnieje.`);
    throw error;
  }
  return getCouponsApi();
};

export const toggleCouponApi = async (code: string): Promise<DiscountCoupon[]> => {
  const normalized = normalizeCouponCode(code);
  const { data, error } = await supabase.from('discount_coupons').select('id, active').eq('code', normalized).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`Kod rabatowy "${normalized}" nie istnieje.`);
  const { error: updateError } = await supabase.from('discount_coupons').update({ active: !data.active }).eq('id', data.id);
  if (updateError) throw updateError;
  return getCouponsApi();
};

export const deleteCouponApi = async (code: string): Promise<DiscountCoupon[]> => {
  const { error } = await supabase.from('discount_coupons').delete().eq('code', normalizeCouponCode(code));
  if (error) throw error;
  return getCouponsApi();
};

// Podgląd rabatu w koszyku (0, gdy nie spełniono minimum). Odpowiada
// private.coupon_discount w bazie; ostateczną kwotę wylicza serwer w create_order.
export const computeCouponDiscount = (coupon: DiscountCoupon | null | undefined, subtotal: number): number => {
  if (!coupon) return 0;
  const cents = toCents(subtotal);
  if (coupon.minOrderValue && cents < toCents(coupon.minOrderValue)) return 0;
  if (coupon.type === 'PERCENTAGE') {
    return Math.round(Number((cents * coupon.value / 100).toPrecision(15))) / 100;
  }
  if (coupon.type === 'FIXED') {
    return Math.min(toCents(coupon.value), cents) / 100;
  }
  return 0;
};

export interface ValidateCouponResult {
  valid: boolean;
  // Powód odrzucenia zwrócony przez serwer (EMPTY_CODE, COUPON_NOT_AVAILABLE, COUPON_MIN_ORDER_NOT_MET).
  reason?: string;
  message: string;
  coupon?: DiscountCoupon;
  /** Minimalna kwota zamówienia (przy COUPON_MIN_ORDER_NOT_MET). */
  minOrderValue?: number;
  discountAmount?: number;
  finalTotal?: number;
  isFreeShipping?: boolean;
}

// Walidacja kodu przez RPC validate_coupon (podgląd, bez zużycia kodu).
export const validateCouponApi = async (
  code: string,
  cartTotal: number
): Promise<ValidateCouponResult> => {
  const trimmed = normalizeCouponCode(code);
  if (!trimmed) {
    return { valid: false, reason: 'EMPTY_CODE', message: 'Wpisz kod rabatowy przed zatwierdzeniem.' };
  }

  const { data, error } = await supabase.rpc('validate_coupon', { p_code: trimmed, p_subtotal: cartTotal });  if (error) {
    if (error.code === '42501') {
      return { valid: false, reason: 'ACCESS_DENIED', message: 'Zaloguj się, aby skorzystać z kodu rabatowego.' };
    }
    throw error;
  }

  if (!data?.valid) {
    if (data?.reason === 'COUPON_MIN_ORDER_NOT_MET') {
      const min = Number(data.min_order_value) || 0;
      const missing = Number(data.missing_amount) || Math.max(0, min - cartTotal);
      return {
        valid: false,
        reason: data.reason,
        minOrderValue: min,
        message: `Kod "${data.code ?? trimmed}" wymaga minimalnej kwoty zamówienia ${min.toFixed(2)} zł (brakuje Ci ${missing.toFixed(2)} zł).`,
      };
    }
    if (data?.reason === 'TOO_MANY_ATTEMPTS') {
      return {
        valid: false,
        reason: data.reason,
        message: 'Zbyt wiele nieudanych prób wpisania kodu. Odczekaj 15 minut i spróbuj ponownie.',
      };
    }
    if (data?.reason === 'EMPTY_CODE') {
      return { valid: false, reason: data.reason, message: 'Wpisz kod rabatowy przed zatwierdzeniem.' };
    }
    return {
      valid: false,
      reason: data?.reason ?? 'COUPON_NOT_AVAILABLE',
      message: `Kod rabatowy "${trimmed}" nie istnieje lub jest obecnie nieaktywny.`,
    };
  }

  const coupon: DiscountCoupon = {
    code: data.code,
    type: data.type,
    value: Number(data.value) || 0,
    description: data.description ?? '',
    minOrderValue: data.min_order_value == null ? undefined : Number(data.min_order_value),
    active: true,
  };
  const discountAmount = Number(data.discount_amount) || 0;

  return {
    valid: true,
    message: `Kod "${coupon.code}" został naliczony pomyślnie!`,
    coupon,
    discountAmount,
    finalTotal: Number(data.subtotal_after_discount) || Math.max(0, cartTotal - discountAmount),
    // Próg darmowej dostawy nie jest uwzględniany przez serwer w free_shipping — doliczamy go tutaj.
    isFreeShipping: data.free_shipping === true || cartTotal >= FREE_SHIPPING_THRESHOLD,
  };
};

// ==========================================
// SYSTEM RECENZJI I OCEN (PRODUCT REVIEWS)
// ==========================================

export const INITIAL_REVIEWS: ProductReview[] = [
  {
    id: 'rev-1',
    productId: 'hoodie-1',
    authorName: 'Kacper M. (Techni Lublin)',
    rating: 5,
    comment: 'Jakość materiału jest rewelacyjna. Bardzo wygodna, krój idealnie leży i świetnie wygląda na korytarzach szkoły!',
    date: '2 dni temu',
    verifiedPurchase: true,
    helpfulCount: 14,
    isStudent: true,
  },
  {
    id: 'rev-2',
    productId: 'hoodie-1',
    authorName: 'Weronika K.',
    rating: 5,
    comment: 'Szybka dostawa paczkomatem i genialny fioletowy odcień. Rozmiar M pasuje idealnie zgodnie z tabelą.',
    date: 'W zeszłym tygodniu',
    verifiedPurchase: true,
    helpfulCount: 8,
    isStudent: false,
  },
  {
    id: 'rev-3',
    productId: 'hoodie-1',
    authorName: 'Michał Z. (Techni Zdalni)',
    rating: 4,
    comment: 'Ciepła i miła w dotyku bawełna. Dobrze znosi pranie, nadruk nie pęka. Polecam każdemu z platformy zdalnej.',
    date: '2 tygodnie temu',
    verifiedPurchase: true,
    helpfulCount: 5,
    isStudent: true,
  },
  {
    id: 'rev-4',
    productId: 'tshirt-1',
    authorName: 'Bartek P.',
    rating: 5,
    comment: 'Świetny minimalistyczny t-shirt z logiem. Materiał oddychający, idealny na codzienne zajęcia.',
    date: '3 dni temu',
    verifiedPurchase: true,
    helpfulCount: 6,
    isStudent: true,
  },
  {
    id: 'rev-5',
    productId: 'backpack-1',
    authorName: 'Oliwia S.',
    rating: 5,
    comment: 'Pojemny plecak, bez problemu mieści laptopa 15.6 cala i wszystkie zeszyty. Dużo wygodnych przegródek.',
    date: 'Wczoraj',
    verifiedPurchase: true,
    helpfulCount: 11,
    isStudent: true,
  },
];

export function getLocalStoredReviews(): ProductReview[] {
  try {
    const saved = localStorage.getItem('technishop_reviews');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return INITIAL_REVIEWS;
}

export function saveLocalReviews(reviews: ProductReview[]) {
  try {
    localStorage.setItem('technishop_reviews', JSON.stringify(reviews));
    window.dispatchEvent(new Event('technishop_reviews_updated'));
  } catch {}
}

export function computeReviewStats(reviews: ProductReview[]): ReviewStats {
  if (reviews.length === 0) {
    return {
      averageRating: 5.0,
      totalReviews: 0,
      recommendationPercentage: 100,
      ratingDistribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    };
  }

  const distribution: { 5: number; 4: number; 3: number; 2: number; 1: number } = {
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  };
  let sum = 0;
  let recommended = 0;

  for (const r of reviews) {
    const star = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[star] = (distribution[star] || 0) + 1;
    sum += r.rating;
    if (r.rating >= 4) recommended++;
  }

  return {
    averageRating: Math.round((sum / reviews.length) * 10) / 10,
    totalReviews: reviews.length,
    recommendationPercentage: Math.round((recommended / reviews.length) * 100),
    ratingDistribution: distribution,
  };
}

export const getProductReviewsApi = async (
  productId: string
): Promise<{ reviews: ProductReview[]; stats: ReviewStats }> => {
  const allLocal = getLocalStoredReviews();
  const productReviews = allLocal.filter((r) => r.productId === productId);
  return {
    reviews: productReviews,
    stats: computeReviewStats(productReviews),
  };
};

export const getAllReviewsApi = async (): Promise<ProductReview[]> => {
  return getLocalStoredReviews();
};

export const deleteReviewApi = async (reviewId: string): Promise<ProductReview[]> => {
  const allLocal = getLocalStoredReviews();
  const updated = allLocal.filter((r) => r.id !== reviewId);
  saveLocalReviews(updated);
  return updated;
};

export const addProductReviewApi = async (
  productId: string,
  data: { authorName: string; rating: number; comment: string; isStudent?: boolean }
): Promise<{ review: ProductReview; stats: ReviewStats; message: string }> => {
  const allLocal = getLocalStoredReviews();
  const newRev: ProductReview = {
    id: `rev-${Date.now()}`,
    productId,
    authorName: data.authorName.trim(),
    rating: data.rating,
    comment: data.comment.trim(),
    date: 'Dzisiaj',
    verifiedPurchase: true,
    helpfulCount: 0,
    isStudent: Boolean(data.isStudent),
  };
  const updatedAll = [newRev, ...allLocal];
  saveLocalReviews(updatedAll);

  const productReviews = updatedAll.filter((r) => r.productId === productId);
  return {
    review: newRev,
    stats: computeReviewStats(productReviews),
    message: 'Opinia została pomyślnie dodana!',
  };
};

// Głos „pomocna” można oddać raz na opinię (pamiętane w przeglądarce, także po
// przełączeniu zakładek, które odmontowuje sekcję opinii).
const LIKED_REVIEWS_KEY = 'technishop_liked_reviews';

export function getLikedReviewIds(): Set<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(LIKED_REVIEWS_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export const likeReviewApi = async (reviewId: string): Promise<number> => {
  const allLocal = getLocalStoredReviews();
  const rev = allLocal.find((r) => r.id === reviewId);
  if (!rev) return 0;
  const liked = getLikedReviewIds();
  if (liked.has(reviewId)) return rev.helpfulCount;
  liked.add(reviewId);
  try {
    localStorage.setItem(LIKED_REVIEWS_KEY, JSON.stringify(Array.from(liked)));
  } catch {}
  rev.helpfulCount += 1;
  saveLocalReviews(allLocal);
  return rev.helpfulCount;
};
