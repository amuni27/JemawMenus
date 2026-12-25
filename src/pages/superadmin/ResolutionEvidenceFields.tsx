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
  const field = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
  const label = 'mt-3 block text-sm font-medium text-gray-900';
  const refundEvidence = o.refund !== 'NONE' && resolution === 'FUNDS_HANDLED_EXTERNALLY' && !e.refundReason;
  const cancellationEvidence = o.cancellation !== 'NONE' && !e.cancellationReason && o.cancellationEvidenceAllowed && resolution === 'FUNDS_HANDLED_EXTERNALLY';
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      {o.refundInProgress && <p className="text-sm font-medium text-amber-900">A refund is still in progress. Resolve it once the refund has finished.</p>}

      {o.refund !== 'NONE' && (
        <fieldset>
          <legend className="text-sm font-semibold text-gray-900">Refund</legend>
          <p className="text-sm text-gray-800">{o.refund === 'HOLD' ? 'This renewal charge is held for review (P-R4).' : 'A refund is owed for this payment.'}</p>
          {refundEvidence && o.refundEvidence === 'STRIPE_REFUND_ID' && (<>
            <label htmlFor="evidence-refund" className={label}>Stripe refund id</label>
            <input id="evidence-refund" value={e.stripeRefundRef} onChange={(x) => set('stripeRefundRef', x.target.value)} className={field} autoComplete="off" />
          </>)}
          {refundEvidence && o.refundEvidence !== 'STRIPE_REFUND_ID' && (<>
            <label htmlFor="evidence-method" className={label}>Refund method</label>
            <select id="evidence-method" value={e.externalRefundMethod} onChange={(x) => set('externalRefundMethod', x.target.value)} className={field}>
              <option value="">Choose…</option>
              <option value="BANK_TRANSFER">Bank transfer</option>
              <option value="OTHER_PROVIDER">The payment provider</option>
            </select>
            <label htmlFor="evidence-reference" className={label}>Refund reference</label>
            <input id="evidence-reference" value={e.externalRefundReference} onChange={(x) => set('externalRefundReference', x.target.value)} className={field} autoComplete="off" />
          </>)}
          {resolution === 'NO_ACTION_REQUIRED' && (o.allowedRefundReasons.length === 0
            ? <p className="mt-2 text-sm font-medium text-red-800">The refund is due: it can only be resolved with the refund evidence.</p>
            : (<>
              <label htmlFor="evidence-refund-reason" className={label}>Why no refund</label>
              <select id="evidence-refund-reason" value={e.refundReason} onChange={(x) => set('refundReason', x.target.value)} className={field}>
                <option value="">Choose…</option>
                {o.allowedRefundReasons.map((r) => <option key={r} value={r}>{REFUND_REASON_LABELS[r] ?? r}</option>)}
              </select>
              {e.refundReason === 'CHARGE_CONFIRMED_VALID' && (<>
                <label htmlFor="evidence-invoice" className={label}>Stripe invoice id</label>
                <input id="evidence-invoice" value={e.stripeInvoiceRef} onChange={(x) => set('stripeInvoiceRef', x.target.value)} className={field} autoComplete="off" />
              </>)}
            </>))}
        </fieldset>
      )}

      {o.cancellation !== 'NONE' && (
        <fieldset>
          <legend className="text-sm font-semibold text-gray-900">Provider subscription</legend>
          <p className="text-sm text-gray-800">
            {CANCELLATION_TEXT[o.cancellation]}{o.cancellation === 'FORBIDDEN' && o.cancellationReasonCode ? ` (${o.cancellationReasonCode}).` : ''}
            {o.cancellation !== 'FORBIDDEN' && o.cancellationReasonCode ? ` Reason: ${o.cancellationReasonCode}.` : ''}
          </p>
          {o.expectedSubscription && <p className="text-sm text-gray-800">Subscription: <span className="font-mono text-xs">{o.expectedSubscription}</span></p>}
          <label htmlFor="evidence-cancellation-reason" className={label}>Why no cancellation</label>
          <select id="evidence-cancellation-reason" value={e.cancellationReason} onChange={(x) => set('cancellationReason', x.target.value)} className={field}>
            <option value="">{o.cancellationEvidenceAllowed ? 'A cancellation was made in Stripe' : 'Choose…'}</option>
            {o.allowedCancellationReasons.map((r) => <option key={r} value={r}>{CANCELLATION_REASON_LABELS[r] ?? r}</option>)}
          </select>
          {(cancellationEvidence || (e.cancellationReason && needsSubscriptionFor(o, e.cancellationReason))) && (<>
            <label htmlFor="evidence-subscription" className={label}>Stripe subscription id</label>
            <input id="evidence-subscription" value={e.stripeSubscriptionRef} onChange={(x) => set('stripeSubscriptionRef', x.target.value)} className={field} autoComplete="off" />
          </>)}
          {cancellationEvidence && (<>
            <label htmlFor="evidence-cancelled-at" className={label}>Cancelled at</label>
            <input id="evidence-cancelled-at" value={e.cancelledAt} onChange={(x) => set('cancelledAt', x.target.value)} className={field} placeholder="2026-11-28T10:15:00Z"
                   autoComplete="off" />
          </>)}
        </fieldset>
      )}

      <p className="text-xs text-gray-700">{o.verificationNote}</p>
    </div>
  );
}
