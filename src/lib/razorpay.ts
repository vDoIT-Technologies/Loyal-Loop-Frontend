/** Razorpay Checkout. The browser only collects the payment: the signed webhook decides whether it counts. */
const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

interface CheckoutOptions {
  key: string;
  description: string;
  order_id?: string;
  subscription_id?: string;
  amount?: number;
  currency?: "INR";
}
type RazorpayCtor = new (options: Record<string, unknown>) => { open: () => void };
const ctor = () => (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;

let loading: Promise<void> | null = null;
function loadScript() {
  if (ctor()) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT_URL;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; s.remove(); reject(new Error("Could not load Razorpay")); };
    document.body.appendChild(s);
  });
  return loading;
}

/** Resolves once the customer has paid; rejects if they close the window. */
export async function openCheckout(options: CheckoutOptions) {
  await loadScript();
  await new Promise<void>((resolve, reject) => {
    const Razorpay = ctor();
    if (!Razorpay) return reject(new Error("Could not load Razorpay"));
    new Razorpay({
      ...options,
      name: "LoyalLoop",
      handler: () => resolve(),
      modal: { ondismiss: () => reject(new Error("Payment cancelled")) },
    }).open();
  });
}
