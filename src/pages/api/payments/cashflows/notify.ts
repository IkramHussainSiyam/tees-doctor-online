/**
 * POST /api/payments/cashflows/notify
 *
 * Cashflows calls this when a payment changes status, so a payment is
 * recorded even if the patient closes the tab before coming back. Set it in
 * the Cashflows portal: Configuration -> API Data -> Notification URL.
 *
 * Body: {"notifyType":"PaymentStatusChange","paymentJobReference":"...","paymentReference":"..."}
 *
 * The notification isn't signed, so it's only used as a prompt: the status
 * is read from Cashflows' API before anything is saved. Cashflows keeps
 * retrying (for up to a month) until it gets a 200 that repeats both
 * references.
 */
import { settlePayment } from "$/lib/payments/settle";
import type { APIRoute } from "astro";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  let body: { paymentJobReference?: unknown; paymentReference?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const paymentJobReference = String(body.paymentJobReference ?? "");
  const paymentReference = String(body.paymentReference ?? "");
  if (!/^\d{6,30}$/.test(paymentJobReference)) {
    return new Response("Missing paymentJobReference", { status: 400 });
  }

  try {
    const { state } = await settlePayment(paymentJobReference);
    if (state === "unknown") {
      // Not a payment this site started: acknowledge so it isn't resent.
      console.warn("[cashflows.notify] unknown payment job", paymentJobReference);
    }
  } catch (error) {
    // Our side failed (database or Cashflows API down): answer 500 so
    // Cashflows sends it again later.
    console.error("[cashflows.notify]", paymentJobReference, error);
    return new Response("Try again later", { status: 500 });
  }

  return Response.json({ paymentJobReference, paymentReference });
};
