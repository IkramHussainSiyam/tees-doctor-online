/**
 * Cashflows Gateway API: create a payment job and read it back.
 *
 * Every request carries the configuration ID and a `Hash` header: SHA-512 of
 * the API key followed by the exact request body (just the key for a GET).
 * Docs: https://developer.cashflows.com
 */
import {
  CASHFLOWS_API_KEY,
  CASHFLOWS_API_URL,
  CASHFLOWS_CONFIGURATION_ID,
} from "astro:env/server";

export type CashflowsPayment = {
  reference: string;
  status: string; // Pending, Paid, Cancelled, ...
  amountToCollect: string;
  refunds?: { reference: string; status: string; amountToRefund: string }[];
};

export type CashflowsJob = {
  reference: string;
  paymentStatus: string;
  amountToCollect: string;
  currency: string;
  order: { orderNumber: string };
  payments: CashflowsPayment[];
};

export class CashflowsError extends Error {}

function credentials() {
  if (!CASHFLOWS_CONFIGURATION_ID || !CASHFLOWS_API_KEY) {
    throw new CashflowsError(
      "CASHFLOWS_CONFIGURATION_ID and CASHFLOWS_API_KEY must be set.",
    );
  }
  return {
    configurationId: CASHFLOWS_CONFIGURATION_ID,
    apiKey: CASHFLOWS_API_KEY,
  };
}

async function sha512Hex(text: string) {
  const digest = await crypto.subtle.digest(
    "SHA-512",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function request<T>(
  path: string,
  body?: unknown,
): Promise<{ data: T; links?: Record<string, { url: string }> }> {
  const { configurationId, apiKey } = credentials();
  const payload = body === undefined ? undefined : JSON.stringify(body);

  const response = await fetch(new URL(path, CASHFLOWS_API_URL), {
    method: payload ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ConfigurationId: configurationId,
      Hash: await sha512Hex(apiKey + (payload ?? "")),
    },
    body: payload,
    signal: AbortSignal.timeout(20_000),
  });

  const text = await response.text();
  if (!response.ok) {
    // The body explains what was wrong; it never contains card details.
    throw new CashflowsError(
      `Cashflows ${response.status}: ${text.slice(0, 500)}`,
    );
  }
  return JSON.parse(text);
}

/** Pence to the "12.34" string Cashflows expects. */
export const toAmount = (pence: number) => (pence / 100).toFixed(2);

export async function createPaymentJob(input: {
  amountPence: number;
  orderNumber: string;
  email: string;
  name: string;
  returnUrl: string; // ?outcome=success|failed|cancelled is added
  shipping: {
    firstName: string;
    lastName: string;
    line1: string;
    line2?: string;
    city: string;
    postcode: string;
    phone?: string;
  };
}) {
  const returnUrl = (outcome: string) => {
    const url = new URL(input.returnUrl);
    url.searchParams.set("outcome", outcome);
    return url.href;
  };

  const { data, links } = await request<CashflowsJob>(
    "/api/gateway/payment-jobs",
    {
      amountToCollect: toAmount(input.amountPence),
      currency: "GBP",
      locale: "en_GB",
      customerEmail: input.email,
      customerName: input.name,
      order: {
        orderNumber: input.orderNumber,
        billingIdentity: { emailAddress: input.email },
        shippingAddress: {
          firstName: input.shipping.firstName,
          lastName: input.shipping.lastName,
          addressLine1: input.shipping.line1,
          addressLine2: input.shipping.line2,
          city: input.shipping.city,
          zipCode: input.shipping.postcode,
          countryIso3166Alpha2: "GB",
          phoneNumber1: input.shipping.phone,
        },
      },
      parameters: {
        returnUrlSuccess: returnUrl("success"),
        returnUrlFailed: returnUrl("failed"),
        returnUrlCancelled: returnUrl("cancelled"),
      },
    },
  );

  const checkoutUrl = links?.action?.url;
  if (!checkoutUrl)
    throw new CashflowsError("Cashflows did not return a checkout page.");

  return {
    jobReference: data.reference,
    paymentReference: data.payments[0]?.reference ?? null,
    checkoutUrl,
  };
}

export async function getPaymentJob(jobReference: string) {
  if (!/^\d{6,30}$/.test(jobReference)) {
    throw new CashflowsError("Not a Cashflows payment job reference.");
  }
  const { data } = await request<CashflowsJob>(
    `/api/gateway/payment-jobs/${jobReference}`,
  );
  return data;
}

/**
 * Refund a payment in full or in part. Checked against Cashflows' test
 * environment: their docs say PATCH, but the call is a POST with
 * amountToRefund and currency, and it completes immediately.
 *
 * Safe to repeat: a payment already fully refunded counts as done (Cashflows
 * answers 406 PaymentAlreadyFullyRefunded), so a retry never pays out twice.
 */
export async function refundPayment(input: {
  jobReference: string;
  paymentReference: string;
  amountPence: number;
}) {
  if (
    !/^\d{6,30}$/.test(input.jobReference) ||
    !/^\d{6,30}$/.test(input.paymentReference)
  ) {
    throw new CashflowsError("Not a Cashflows payment reference.");
  }
  try {
    const { data } = await request<{ reference: string; status: string }>(
      `/api/gateway/payment-jobs/${input.jobReference}/payments/${input.paymentReference}/refunds`,
      { amountToRefund: toAmount(input.amountPence), currency: "GBP" },
    );
    if (data.status !== "Completed") {
      throw new CashflowsError(`Refund ${data.reference} is ${data.status}`);
    }
    return { refundReference: data.reference, alreadyRefunded: false };
  } catch (error) {
    if (
      error instanceof CashflowsError &&
      error.message.includes("PaymentAlreadyFullyRefunded")
    ) {
      const job = await getPaymentJob(input.jobReference);
      const payment = job.payments.find(
        (p) => p.reference === input.paymentReference,
      );
      const refund = payment?.refunds?.find((r) => r.status === "Completed");
      return {
        refundReference: refund?.reference ?? null,
        alreadyRefunded: true,
      };
    }
    throw error;
  }
}
