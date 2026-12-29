export type StepId =
  | "home"
  | "login1"
  | "add_to_cart"
  | "product_page"
  | "home_return"
  | "logout_login"
  | "open_cart"
  | "remove_from_cart";

export interface StepDefinition {
  id: StepId;
  order: number;
  label: string;
  shortLabel: string;
}

export const LOAD_TEST_STEPS: StepDefinition[] = [
  {
    id: "home",
    order: 1,
    label: "زيارة الصفحة الرئيسية",
    shortLabel: "الرئيسية",
  },
  {
    id: "login1",
    order: 2,
    label: "تسجيل الدخول (OTP 999999)",
    shortLabel: "دخول 1",
  },
  {
    id: "add_to_cart",
    order: 3,
    label: "إضافة منتج للسلة",
    shortLabel: "إضافة للسلة",
  },
  {
    id: "product_page",
    order: 4,
    label: "دخول لصفحة المنتج",
    shortLabel: "صفحة المنتج",
  },
  {
    id: "home_return",
    order: 5,
    label: "رجوع للصفحة الرئيسية",
    shortLabel: "رجوع للرئيسية",
  },
  {
    id: "logout_login",
    order: 6,
    label: "تسجيل خروج ثم تسجيل دخول",
    shortLabel: "خروج + دخول",
  },
  {
    id: "open_cart",
    order: 7,
    label: "فتح السلة والتحقق",
    shortLabel: "فتح السلة",
  },
  {
    id: "remove_from_cart",
    order: 8,
    label: "حذف المنتج من السلة",
    shortLabel: "حذف من السلة",
  },
];

export type VariantKind =
  | "color_and_size"
  | "color_only"
  | "size_only"
  | "simple";

export const VARIANT_KIND_LABELS: Record<VariantKind, string> = {
  color_and_size: "لون + قياس",
  color_only: "لون فقط",
  size_only: "قياس فقط",
  simple: "بدون لون وقياس",
};

export type ProductMode = "auto" | "specific";

export type TestMode = "full" | "api";

export type StepStatus = "pending" | "running" | "success" | "failed";

export type ErrorCategory =
  | "OUT_OF_STOCK"
  | "PRICE_MISMATCH"
  | "RDB_LOCK"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "VALIDATION_ERROR"
  | "SERVER_ERROR"
  | "NETWORK_OR_TIMEOUT"
  | "CART_VERIFICATION_FAILED"
  | "PRODUCT_NOT_FOUND"
  | "UNKNOWN";

export const ERROR_CATEGORY_LABELS: Record<ErrorCategory, string> = {
  OUT_OF_STOCK: "نفاد المخزون / كمية غير متوفرة",
  PRICE_MISMATCH: "تعارض بالسعر المعروض (403)",
  RDB_LOCK: "قفل دفع RDB معلق على الحساب",
  RATE_LIMITED: "حظر طلبات متكررة (Rate Limit)",
  UNAUTHORIZED: "انتهاء الجلسة / غير مصرح (401)",
  VALIDATION_ERROR: "رفض تحقق من البيانات (400/422)",
  SERVER_ERROR: "خطأ من السيرفر (5xx)",
  NETWORK_OR_TIMEOUT: "انقطاع شبكة أو انتهاء مهلة",
  CART_VERIFICATION_FAILED: "المنتج غير موجود بالسلة بعد إعادة الدخول",
  PRODUCT_NOT_FOUND: "لم يتم العثور على منتج فعال",
  UNKNOWN: "خطأ غير مصنّف",
};

export interface SelectedProductSummary {
  id: number | string;
  slug: string;
  name: string;
  variantKind: VariantKind;
  colorName: string | null;
  sizeName: string | null;
  variationId: number | string | null;
  stockBeforeAdd: number | null;
  packedAfterOrdering: boolean;
  price: number | null;
  isLuck: boolean;
  image: string | null;
  cartItemId?: number | string | null;
}

export interface StepResult {
  stepId: StepId;
  status: StepStatus;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  offsetFromStartMs?: number;
  httpStatus?: number;
  requestId?: string | null;
  summary?: string;
  errorCategory?: ErrorCategory;
  errorMessage?: string;
  diagnostics?: Record<string, unknown>;
}

export type ParticipantStatus =
  | "idle"
  | "ready"
  | "countdown"
  | "running"
  | "passed"
  | "failed";

export interface ParticipantState {
  id: string;
  name: string;
  phone: string;
  locale: string;
  otpAllowlisted: boolean;
  joinedAt: number;
  lastSeenAt: number;
  online: boolean;
  ready: boolean;
  runId: string | null;
  status: ParticipantStatus;
  currentStepIndex: number;
  totalDurationMs?: number;
  product?: SelectedProductSummary | null;
  steps: Record<StepId, StepResult>;
}

export interface RunHistoryEntry {
  runId: string;
  startedAt: number;
  finishedAt: number;
  testMode?: TestMode;
  productMode: ProductMode;
  specificProductSlug: string;
  totalParticipants: number;
  passedCount: number;
  failedCount: number;
  avgTotalMs: number;
  addToCartPassed: number;
  addToCartFailed: number;
}

export interface MetricsPoint {
  ts: number;
  cpuPct: number;
  cpuCoresUsed: number;
  cpuCoresTotal: number;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  memScope?: "container" | "host";
  hostMemUsedPct: number;
  hostMemUsedGb: number;
  hostMemTotalGb: number;
  loadAvg1m: number;
  eventLoopLagMs: number;
  eventLoopLagMeanMs: number;
  httpRps: number;
  httpAvgMs: number;
  httpP95Ms: number;
  http5xxRate: number;
  prometheusConnected: boolean;
}

export interface BackendEndpointMetric {
  service: string;
  backend: string;
  method: string;
  path: string;
  calls: number;
  errors: number;
  networkErrors?: number;
  status4xx: number;
  status5xx: number;
  avgMs: number;
  p95Ms: number;
}

export interface RunServerDelta {
  httpTotal: number;
  http2xx: number;
  http4xx: number;
  http5xx: number;
  httpAvgMs: number;
  httpP95Ms: number;
  backendTotal: number;
  backendCoreCalls: number;
  backendGatewayCalls: number;
  backendOtherCalls?: number;
  backendErrors: number;
  backend4xx?: number;
  backend5xx?: number;
  backendNetworkErrors?: number;
  topEndpoints: BackendEndpointMetric[];
}

export interface RunTelemetry {
  runId: string;
  baseline: MetricsPoint | null;
  peak: MetricsPoint | null;
  after: MetricsPoint | null;
  delta: RunServerDelta | null;
}

export interface RoomState {
  roomId: string;
  status: "lobby" | "countdown" | "running" | "completed";
  runId: string | null;
  startAt: number | null;
  startedBy: string | null;
  testMode: TestMode;
  productMode: ProductMode;
  specificProductSlug: string;
  updatedAt: number;
  participants: ParticipantState[];
  history: RunHistoryEntry[];
  telemetry?: RunTelemetry | null;
}

export function createEmptySteps(): Record<StepId, StepResult> {
  return {
    home: { stepId: "home", status: "pending" },
    login1: { stepId: "login1", status: "pending" },
    add_to_cart: { stepId: "add_to_cart", status: "pending" },
    product_page: { stepId: "product_page", status: "pending" },
    home_return: { stepId: "home_return", status: "pending" },
    logout_login: { stepId: "logout_login", status: "pending" },
    open_cart: { stepId: "open_cart", status: "pending" },
    remove_from_cart: { stepId: "remove_from_cart", status: "pending" },
  };
}
