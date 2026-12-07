import { useState } from 'react';
import { createPortal } from 'react-dom';
import { adminApi as api } from '../services/api';

function formatRewardBenefit(snapshot) {
  if (!snapshot) return '';
  if (snapshot.rewardType === 'PERCENTAGE_DISCOUNT') {
    const cap = snapshot.maxDiscountAmount ? ` (up to ₹${snapshot.maxDiscountAmount})` : '';
    return `${snapshot.discountValue}% discount${cap}`;
  }
  if (snapshot.rewardType === 'FIXED_DISCOUNT') {
    return `₹${snapshot.discountValue} flat discount`;
  }
  if (snapshot.rewardType === 'FREE_DURATION') {
    return `${snapshot.freeMinutes} mins free gaming`;
  }
  if (snapshot.rewardType === 'FREE_SESSION_PASS') {
    return `Free session pass (up to ${snapshot.freeMinutes} mins)`;
  }
  return snapshot.title;
}

export default function SettleBillingModal({
  cafeId,
  payment,
  onClose,
  onSettled,
  allowDefer = false,
}) {
  const [couponCode, setCouponCode] = useState('');
  const [validating, setValidating] = useState(false);
  const [validated, setValidated] = useState(null); // { coupon, originalBill, discountAmount, finalPayable, isFreeSession }
  const [couponError, setCouponError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  if (!payment) return null;

  const originalBill =
    validated?.originalBill ??
    payment.originalAmount ??
    payment.session?.originalBill ??
    payment.amount ??
    0;
  const discountAmount = validated?.discountAmount ?? 0;
  const finalPayable = validated?.finalPayable ?? originalBill;
  const isFreeSession = !!validated && finalPayable === 0;
  const hasSession = !!(payment.session?._id || payment.session);

  const handleValidate = async () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) {
      setCouponError('Enter a coupon code to validate');
      return;
    }
    setValidating(true);
    setCouponError('');
    try {
      const res = await api.post(`/cafes/${cafeId}/payments/${payment._id}/validate-coupon`, {
        couponCode: code,
      });
      setValidated(res.data.data);
    } catch (err) {
      setValidated(null);
      setCouponError(err.message || 'Invalid coupon');
    } finally {
      setValidating(false);
    }
  };

  const handleRemoveCoupon = () => {
    setValidated(null);
    setCouponCode('');
    setCouponError('');
  };

  const handleSettle = async () => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await api.post(`/cafes/${cafeId}/payments/${payment._id}/markPaid`, {
        couponCode: validated?.coupon?.code || undefined,
        paymentMethod: isFreeSession ? 'REWARD' : paymentMethod,
      });
      onSettled(res.data.data);
    } catch (err) {
      setSubmitError(err.message || 'Failed to settle session');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" onClick={() => !submitting && onClose()}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
        <div className="modal-header">
          <h3 className="modal-title">Settle Session Bill</h3>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="rw-bill-customer">
            <div>
              <span className="rw-bill-label">Customer</span>
              <div className="td-bold">
                {payment.customer?.name || payment.customerName || 'Walk-in'}
              </div>
            </div>
            {(payment.session?.station?.name || payment.station?.name) && (
              <div style={{ textAlign: 'right' }}>
                <span className="rw-bill-label">Station</span>
                <div className="td-bold">
                  {payment.session?.station?.name || payment.station?.name}
                </div>
              </div>
            )}
          </div>

          {/* Apply Reward Coupon (for session bills) */}
          {hasSession && (
            <div className="rw-coupon-box">
              <label className="form-label" htmlFor="settle-coupon-input">
                Apply Reward Coupon <span className="form-optional">(Optional)</span>
              </label>

              {!validated ? (
                <div className="rw-coupon-input-row">
                  <input
                    id="settle-coupon-input"
                    type="text"
                    className="form-input"
                    placeholder="e.g. GH-A1B2C3D4"
                    value={couponCode}
                    onChange={(e) => {
                      setCouponCode(e.target.value.toUpperCase());
                      if (couponError) setCouponError('');
                    }}
                    disabled={validating || submitting}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleValidate}
                    disabled={validating || submitting || !couponCode.trim()}
                  >
                    {validating ? 'Checking...' : 'Validate'}
                  </button>
                </div>
              ) : (
                <div className="rw-applied-coupon">
                  <div>
                    <div className="rw-applied-title">
                      🎟️ {validated.coupon.snapshot.title}{' '}
                      <span className="badge badge-success">Valid</span>
                    </div>
                    <div className="rw-applied-meta">
                      Code: <strong>{validated.coupon.code}</strong> •{' '}
                      {formatRewardBenefit(validated.coupon.snapshot)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleRemoveCoupon}
                    disabled={submitting}
                  >
                    Remove
                  </button>
                </div>
              )}

              {couponError && (
                <div className="form-error" style={{ marginTop: 'var(--space-2)' }}>
                  {couponError}
                </div>
              )}
            </div>
          )}

          {/* Bill Breakdown */}
          <div className="rw-bill-breakdown">
            <div className="rw-bill-row">
              <span>Original Session Bill</span>
              <span>₹{Number(originalBill).toFixed(2)}</span>
            </div>
            {validated && (
              <>
                <div className="rw-bill-row rw-bill-row--discount">
                  <span>Applied Reward ({validated.coupon.snapshot.title})</span>
                  <span>-₹{Number(discountAmount).toFixed(2)}</span>
                </div>
              </>
            )}
            <div className="rw-bill-row rw-bill-row--total">
              <span>Final Payable Amount</span>
              <span className="rw-bill-total-amt">₹{Number(finalPayable).toFixed(2)}</span>
            </div>
          </div>

          {/* Payment Method (only when monetary payment > 0) */}
          {!isFreeSession && (
            <div className="form-group">
              <label className="form-label" htmlFor="settle-pay-method">
                Payment Method
              </label>
              <select
                id="settle-pay-method"
                className="form-input form-select"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                disabled={submitting}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          )}

          {submitError && <div className="form-error">{submitError}</div>}

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={submitting}
            >
              {allowDefer ? 'Settle Later' : 'Cancel'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSettle}
              disabled={submitting}
            >
              {submitting
                ? 'Settling...'
                : isFreeSession
                ? 'Complete Free Session'
                : 'Confirm & Mark Paid'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
