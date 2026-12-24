export interface RazorpayCheckoutPayload {
  provider: "razorpay";
  keyId: string;
  subscriptionId: string;
  planKey: string;
  planName: string;
  billingCycle: "MONTHLY" | "YEARLY";
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill?: { email?: string | null; name?: string | null };
}

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void };
  }
}

let scriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckout(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Razorpay Checkout requires a browser environment."));
  if (window.Razorpay) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not load Razorpay Checkout. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}

export async function openRazorpaySubscriptionCheckout(
  checkout: RazorpayCheckoutPayload,
  onSuccess: (response: RazorpaySuccessResponse) => Promise<void> | void,
  onDismiss?: () => void,
  preferredMethod?: "upi" | "card",
): Promise<void> {
  await loadRazorpayCheckout();
  if (!window.Razorpay) throw new Error("Razorpay Checkout failed to initialize.");
  const rzp = new window.Razorpay({
    key: checkout.keyId,
    subscription_id: checkout.subscriptionId,
    name: checkout.name,
    description: checkout.description,
    prefill: {
      email: checkout.prefill?.email ?? undefined,
      name: checkout.prefill?.name ?? undefined,
    },
    method: {
      upi: true,
      card: true,
      netbanking: true,
      wallet: true,
    },
    ...(preferredMethod === "upi"
      ? {
          config: {
            display: {
              blocks: {
                upi: { name: "Pay with PhonePe, GPay, Paytm & UPI", instruments: [{ method: "upi" }] },
              },
              sequence: ["block.upi"],
              preferences: { show_default_blocks: true },
            },
          },
        }
      : {}),
    theme: { color: "#1d4596" },
    handler: (response: RazorpaySuccessResponse) => {
      void onSuccess(response);
    },
    modal: {
      ondismiss: () => {
        onDismiss?.();
      },
    },
  });
  rzp.open();
}
