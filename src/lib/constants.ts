export const PERMISSIONS = {
  catalog: "Products, categories and stock",
  orders: "Orders, returns and deliveries",
  payments: "Payments, payouts and store credit",
  customers: "Customer profiles and notes",
  sellers: "Seller applications and accounts",
  marketing: "Offers, discount codes, banners, email and SMS",
  content: "Pages and guides",
  support: "Inbox, questions and reviews",
  reports: "Sales reports and exports",
  settings: "Shop details, delivery prices and checkout rules",
} as const
export type Permission = keyof typeof PERMISSIONS

export type Role = "CUSTOMER" | "SELLER" | "RIDER" | "STAFF" | "ADMIN"

/** Parcel stages in the order they happen. An order's status is its slowest parcel. */
export const STAGES = ["PENDING", "CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"] as const
export type ShipmentStatus = (typeof STAGES)[number] | "CANCELLED" | "RETURNED"

export const STATUS_LABEL: Record<string, string> = {
  PENDING: "New",
  CONFIRMED: "Confirmed",
  PACKED: "Packed",
  SHIPPED: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  RETURNED: "Returned to shop",
}

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  UNPAID: "Unpaid",
  REVIEW: "Checking payment",
  PAID: "Paid",
  PARTLY_REFUNDED: "Partly refunded",
  REFUNDED: "Refunded",
}

export const PAYMENT_METHODS: Record<string, { label: string; hint: string }> = {
  COD: { label: "Cash on delivery", hint: "Pay the delivery person when your parcel arrives." },
  BKASH: { label: "bKash", hint: "You will confirm the payment on the bKash page." },
  SSLCOMMERZ: { label: "Card, Nagad, Rocket or bank", hint: "Paid through SSLCommerz." },
  MANUAL: { label: "Send money", hint: "Send the amount yourself, then enter the transaction ID." },
  WALLET: { label: "Store credit", hint: "Paid in full from your store credit." },
  TEST: { label: "Test payment", hint: "For trying out checkout. Nobody is charged." },
  CASH: { label: "Cash", hint: "" },
  CARD: { label: "Card", hint: "" },
}

export const RETURN_REASONS = ["Arrived damaged", "Does not work", "Wrong item sent", "Not as described", "Changed my mind"]

export const DISTRICTS = [
  "Bagerhat", "Bandarban", "Barguna", "Barishal", "Bhola", "Bogura", "Brahmanbaria", "Chandpur", "Chapainawabganj",
  "Chattogram", "Chuadanga", "Cox's Bazar", "Cumilla", "Dhaka", "Dinajpur", "Faridpur", "Feni", "Gaibandha", "Gazipur",
  "Gopalganj", "Habiganj", "Jamalpur", "Jashore", "Jhalokathi", "Jhenaidah", "Joypurhat", "Khagrachhari", "Khulna",
  "Kishoreganj", "Kurigram", "Kushtia", "Lakshmipur", "Lalmonirhat", "Madaripur", "Magura", "Manikganj", "Meherpur",
  "Moulvibazar", "Munshiganj", "Mymensingh", "Naogaon", "Narail", "Narayanganj", "Narsingdi", "Natore", "Netrokona",
  "Nilphamari", "Noakhali", "Pabna", "Panchagarh", "Patuakhali", "Pirojpur", "Rajbari", "Rajshahi", "Rangamati",
  "Rangpur", "Satkhira", "Shariatpur", "Sherpur", "Sirajganj", "Sunamganj", "Sylhet", "Tangail", "Thakurgaon",
] as const
