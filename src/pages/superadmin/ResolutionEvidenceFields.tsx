import type { BillingExceptionObligations } from '../../api/adminApi';
import { CANCELLATION_REASON_LABELS, needsSubscriptionFor, REFUND_REASON_LABELS, type EvidenceState } from './resolutionEvidence';

// AGF D-4 (register §107, §109, §111): the resolve dialog's evidence fields for each open obligation (rules in resolutionEvidence.ts).

const CANCELLATION_TEXT: Record<string, string> = {
  REVIEW: 'Investigate whether cancelling is safe and needed. This does not authorise cancelling.',
  FORBIDDEN: 'Do not cancel: a safety check failed',
  NOT_FOUND: 'No subscription was found to cancel.',
  UNCLASSIFIED: 'This hand-back was recorded before structured hand-backs: review it manually.',
};

export default function ResolutionEvidenceFields({ o, resolution, e, set }: {
  o: BillingExceptionObligations; resolution: string; e: EvidenceState; set: (k: keyof EvidenceState, v: string) => void;
}) {
  const refundEvidence = o.refund !== 'NONE' && resolution === 'FUNDS_HANDLED_EXTERNALLY' && !e.refundReason;
  const cancellationEvidence = o.cancellation !== 'NONE' && !e.cancellationReason && o.cancellationEvidenceAllowed && resolution === 'FUNDS_HANDLED_EXTERNALLY';
  return (
    <div className="sa-warn-box sa-evidence">
      {o.refundInProgress && <p className="sa-strong">A refund is still in progress. Resolve it once the refund has finished.</p>}

      {o.refund !== 'NONE' && (
        <fieldset>
          <legend>Refund</legend>
          <p>{o.refund === 'HOLD' ? 'This renewal charge is held for review (P-R4).' : 'A refund is owed for this payment.'}</p>
          {refundEvidence && o.refundEvidence === 'STRIPE_REFUND_ID' && (<>
            <label htmlFor="evidence-refund">Stripe refund id</label>
            <input id="evidence-refund" value={e.stripeRefundRef} onChange={(x) => set('stripeRefundRef', x.target.value)} autoComplete="off" />
          </>)}
          {refundEvidence && o.refundEvidence !== 'STRIPE_REFUND_ID' && (<>
            <label htmlFor="evidence-method">Refund method</label>
            <select id="evidence-method" value={e.externalRefundMethod} onChange={(x) => set('externalRefundMethod', x.target.value)}>
              <option value="">Choose…</option>
              <option value="BANK_TRANSFER">Bank transfer</option>
              <option value="OTHER_PROVIDER">The payment provider</option>
            </select>
            <label htmlFor="evidence-reference">Refund reference</label>
            <input id="evidence-reference" value={e.externalRefundReference} onChange={(x) => set('externalRefundReference', x.target.value)} autoComplete="off" />
          </>)}
          {resolution === 'NO_ACTION_REQUIRED' && (o.allowedRefundReasons.length === 0
            ? <p className="sa-strong">The refund is due: it can only be resolved with the refund evidence.</p>
            : (<>
              <label htmlFor="evidence-refund-reason">Why no refund</label>
              <select id="evidence-refund-reason" value={e.refundReason} onChange={(x) => set('refundReason', x.target.value)}>
                <option value="">Choose…</option>
                {o.allowedRefundReasons.map((r) => <option key={r} value={r}>{REFUND_REASON_LABELS[r] ?? r}</option>)}
              </select>
              {e.refundReason === 'CHARGE_CONFIRMED_VALID' && (<>
                <label htmlFor="evidence-invoice">Stripe invoice id</label>
                <input id="evidence-invoice" value={e.stripeInvoiceRef} onChange={(x) => set('stripeInvoiceRef', x.target.value)} autoComplete="off" />
              </>)}
            </>))}
        </fieldset>
      )}

      {o.cancellation !== 'NONE' && (
        <fieldset>
          <legend>Provider subscription</legend>
          <p>
            {CANCELLATION_TEXT[o.cancellation]}{o.cancellation === 'FORBIDDEN' && o.cancellationReasonCode ? ` (${o.cancellationReasonCode}).` : ''}
            {o.cancellation !== 'FORBIDDEN' && o.cancellationReasonCode ? ` Reason: ${o.cancellationReasonCode}.` : ''}
          </p>
          {o.expectedSubscription && <p>Subscription: <code>{o.expectedSubscription}</code></p>}
          <label htmlFor="evidence-cancellation-reason">Why no cancellation</label>
          <select id="evidence-cancellation-reason" value={e.cancellationReason} onChange={(x) => set('cancellationReason', x.target.value)}>
            <option value="">{o.cancellationEvidenceAllowed ? 'A cancellation was made in Stripe' : 'Choose…'}</option>
            {o.allowedCancellationReasons.map((r) => <option key={r} value={r}>{CANCELLATION_REASON_LABELS[r] ?? r}</option>)}
          </select>
          {(cancellationEvidence || (e.cancellationReason && needsSubscriptionFor(o, e.cancellationReason))) && (<>
            <label htmlFor="evidence-subscription">Stripe subscription id</label>
            <input id="evidence-subscription" value={e.stripeSubscriptionRef} onChange={(x) => set('stripeSubscriptionRef', x.target.value)} autoComplete="off" />
          </>)}
          {cancellationEvidence && (<>
            <label htmlFor="evidence-cancelled-at">Cancelled at</label>
            <input id="evidence-cancelled-at" value={e.cancelledAt} onChange={(x) => set('cancelledAt', x.target.value)} placeholder="2026-11-28T10:15:00Z"
                   autoComplete="off" />
          </>)}
        </fieldset>
      )}

      <p className="sa-xs">{o.verificationNote}</p>
    </div>
  );
}
