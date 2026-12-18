export const API_CONFIG = {
  BASE_URL:
    import.meta.env.VITE_API_URL || "https://api.happyshoppingindo.com/api",
  ASSET_URL:
    import.meta.env.VITE_ASSET_URL || "https://api.happyshoppingindo.com/",
};
export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: "/auth/login",
    REGISTER: "/auth/register",
    PROFILE: "/auth/profile",
    UPDATE_PROFILE: "/auth/profile",
    VERIFY_OTP: "/auth/verify-otp",
    RESEND_OTP: "/auth/resend-otp",
    FORGOT_PASSWORD: "/auth/forgot-password",
    VERIFY_RESET_OTP: "/auth/verify-reset-otp",
    RESET_PASSWORD: "/auth/reset-password",
  },
  UPLOAD: {
    SINGLE: "/upload",
    MULTIPLE: "/upload/multiple",
  },
  BANNERS: {
    LIST: "/banners",
    DETAIL: (id) => `/banners/${id}`,
  },
  CATEGORIES: {
    LIST: "/categories",
  },
  PRODUCTS: {
    LIST: "/products",
    DETAIL: (id) => `/products/${id}`,
  },
  SELLER: {
    PRODUCTS: "/seller/products",
    PRODUCT: (id) => `/seller/products/${id}`,
    ORDERS: "/seller/orders",
    DASHBOARD: "/seller/dashboard",
    PAYOUT_SETTINGS: "/seller/payout-settings",
    BANK_ACCOUNT: "/seller/bank-account",
    WITHDRAW_PIN: "/seller/withdraw-pin",
    WITHDRAW: "/seller/withdraw",
    WITHDRAWALS: "/seller/withdrawals",
  },
  ADDRESSES: {
    LIST: "/addresses",
    CREATE: "/addresses",
    UPDATE: (id) => `/addresses/${id}`,
    SET_DEFAULT: (id) => `/addresses/${id}/default`,
    DELETE: (id) => `/addresses/${id}`,
  },
  ORDERS: {
    LIST: "/orders",
    DETAIL: (id) => `/orders/${id}`,
    STATUS: (id) => `/orders/${id}/status`,
    TRACKING: (id) => `/orders/${id}/tracking`,
    GENERATE_AWB: (id) => `/orders/${id}/generate-awb`,
    LABEL: (id) => `/orders/${id}/label`,
    CONFIRM_RECEIVED: (id) => `/orders/${id}/confirm-received`,
    CANCEL: (id) => `/orders/${id}/cancel`,
    REQUEST_RETURN: (id) => `/orders/${id}/request-return`,
    RETURN: (id) => `/orders/${id}/return`,
    CREATE: "/orders",
  },
  SHIPPING: {
    PROVINCES: "/shipping/provinces",
    CITIES: "/shipping/cities",
    DISTRICTS: "/shipping/districts",
    DESTINATION: "/shipping/destination",
    COST: "/shipping/cost",
    SELLERS_INFO: "/shipping/sellers-info",
  },
  PAYMENTS: {
    DOKU_CREATE: "/payments/doku/create",
    DOKU_STATUS: (invoiceNumber) =>
      `/payments/doku/status/${encodeURIComponent(invoiceNumber)}`,
  },
  BALANCE: {
    INFO: "/balance",
    TOPUP: "/topup",
    TOPUP_LIST: "/topup",
  },
  PAYMENT_METHODS: {
    LIST: "/payment-methods",
  },
  CHAT: {
    CONVERSATIONS: "/chat/conversations",
    MESSAGES: (id) => `/chat/conversations/${id}/messages`,
  },
  SETTINGS: {
    LIST: "/settings",
  },
  ADMIN: {
    DASHBOARD: "/admin/dashboard",
    USERS: "/admin/users",
    USER: (id) => `/admin/users/${id}`,
    ORDERS: "/admin/orders",
    APPROVE_CANCEL: (id) => `/admin/orders/${id}/approve-cancel`,
    REJECT_CANCEL: (id) => `/admin/orders/${id}/reject-cancel`,
    CATEGORIES: "/admin/categories",
    CATEGORY: (id) => `/admin/categories/${id}`,
    BANNERS: "/banners",
    TOPUP: "/admin/topup",
    TOPUP_ACTION: (id) => `/admin/topup/${id}`,
    WITHDRAWALS: "/admin/withdrawals",
    WITHDRAWAL_ACTION: (id) => `/admin/withdrawals/${id}`,
    BALANCE_SEARCH: "/admin/balance/search",
    BALANCE_ADJUST: "/admin/balance/adjust",
    BALANCE_TRANSACTIONS: "/admin/balance/transactions",
    SETTINGS: "/admin/settings",
    PAYMENT_METHODS: "/admin/payment-methods",
    PAYMENT_METHOD: (id) => `/admin/payment-methods/${id}`,
  },
};
