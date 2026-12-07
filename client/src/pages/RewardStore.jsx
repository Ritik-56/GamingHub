import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { customerApi } from '../services/api';

function formatRewardOffer(r) {
  if (!r) return '';
  if (r.rewardType === 'PERCENTAGE_DISCOUNT') {
    const cap = r.maxDiscountAmount ? ` • Max ₹${r.maxDiscountAmount}` : '';
    return `${r.discountValue}% off session bill${cap}`;
  }
  if (r.rewardType === 'FIXED_DISCOUNT') {
    return `₹${r.discountValue} flat discount`;
  }
  if (r.rewardType === 'FREE_DURATION') {
    return `${r.freeMinutes} mins free gaming`;
  }
  if (r.rewardType === 'FREE_SESSION_PASS') {
    return `Free session pass (up to ${r.freeMinutes} mins)`;
  }
  return '';
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `rdm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function RewardStore() {
  const navigate = useNavigate();
  const { isCustomerAuthenticated, loading: authLoading, logout } = useAuth();

  const [tab, setTab] = useState('STORE'); // STORE | COUPONS
  const [selectedCafeId, setSelectedCafeId] = useState('');
  const [storeData, setStoreData] = useState(null);
  const [coupons, setCoupons] = useState([]);
  const [couponFilter, setCouponFilter] = useState('ALL'); // ALL | AVAILABLE | USED | EXPIRED
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState('');

  // Confirmation modal state
  const [confirmReward, setConfirmReward] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState('');
  const [justRedeemedCoupon, setJustRedeemedCoupon] = useState(null);

  const fetchStoreAndCoupons = useCallback(async (cafeId) => {
    setError('');
    try {
      const qs = cafeId ? `?cafeId=${encodeURIComponent(cafeId)}` : '';
      const [storeRes, couponsRes] = await Promise.all([
        customerApi.get(`/rewards/store${qs}`),
        customerApi.get('/rewards/coupons'),
      ]);
      const data = storeRes.data.data;
      setStoreData(data);
      if (!cafeId && data.selectedCafeId) {
        setSelectedCafeId(data.selectedCafeId);
      }
      setCoupons(couponsRes.data.data.coupons || []);
    } catch (err) {
      setError(err.message || 'Failed to load Reward Store');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isCustomerAuthenticated) {
      navigate('/login?mode=customer', { replace: true });
      return;
    }
    fetchStoreAndCoupons(selectedCafeId);
  }, [authLoading, isCustomerAuthenticated, navigate, selectedCafeId, fetchStoreAndCoupons]);

  const openConfirmModal = (reward) => {
    setConfirmReward(reward);
    setIdempotencyKey(makeIdempotencyKey());
    setRedeemError('');
  };

  const handleConfirmRedeem = async () => {
    if (!confirmReward || redeeming) return;
    setRedeeming(true);
    setRedeemError('');
    try {
      const res = await customerApi.post('/rewards/redeem', {
        rewardId: confirmReward._id,
        cafeId: confirmReward.cafe._id,
        idempotencyKey,
      });
      const newCoupon = res.data.data.coupon;
      setConfirmReward(null);
      setJustRedeemedCoupon(newCoupon);
      setTab('COUPONS');
      await fetchStoreAndCoupons(selectedCafeId);
    } catch (err) {
      setRedeemError(err.message || 'Redemption failed');
    } finally {
      setRedeeming(false);
    }
  };

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 2000);
    } catch {
      setCopiedCode(code);
    }
  };

  if (authLoading || (loading && !storeData)) {
    return (
      <div className="lb-loader">
        <div className="spinner" />
      </div>
    );
  }

  const totalPoints = storeData?.totalPointsAcrossCafes ?? 0;
  const balances = storeData?.balances || [];
  const cafes = storeData?.cafes || [];
  const rewards = storeData?.rewards || [];
  const currentCafeBalance =
    balances.find((b) => b.cafe?._id === selectedCafeId)?.balance ?? 0;
  const selectedCafeObj = cafes.find((c) => c._id === selectedCafeId) || null;

  const filteredCoupons = coupons.filter((c) => {
    const st = c.effectiveStatus || c.status;
    return couponFilter === 'ALL' || st === couponFilter;
  });

  return (
    <div className="lb-page">
      {/* ── Topbar ── */}
      <header className="customer-topbar">
        <div className="customer-topbar-left">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/')}>
            🎮 Gaming Hub
          </button>
        </div>
        <div className="customer-topbar-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/me')}>
            My Dashboard
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/leaderboard')}>
            🏆 Leaderboard
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              logout('customer');
              navigate('/');
            }}
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="lb-container">
        {error && <div className="form-error">{error}</div>}

        {justRedeemedCoupon && (
          <div className="form-success" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <span>
              🎟️ Redeemed <strong>{justRedeemedCoupon.snapshot?.title}</strong>! Coupon code:{' '}
              <strong>{justRedeemedCoupon.code}</strong>
            </span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setJustRedeemedCoupon(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ── Header + Total Balance ── */}
        <section className="lb-header">
          <div className="lb-header-title-row">
            <div className="lb-trophy-wrap" aria-hidden="true">🎁</div>
            <div>
              <span className="lb-eyebrow">Café-Specific Points</span>
              <h1 className="lb-title">Reward Store</h1>
            </div>
          </div>

          <div className="lb-qualified-pill">
            <span className="lb-qualified-count">{totalPoints.toLocaleString()}</span>
            <span className="lb-qualified-label">Total Points Across Cafés</span>
          </div>
        </section>

        {/* ── Café-Specific Wallet Cards ── */}
        <section>
          <div className="rw-section-label">Your Café Wallets</div>
          {balances.length === 0 ? (
            <div className="rw-wallet-empty">
              No café reward points yet. Play sessions at any Gaming Hub café to earn café-specific points!
            </div>
          ) : (
            <div className="rw-wallet-grid">
              {balances.map((b) => {
                const isSelected = b.cafe?._id === selectedCafeId;
                return (
                  <button
                    key={b._id}
                    type="button"
                    onClick={() => {
                      setSelectedCafeId(b.cafe._id);
                      setTab('STORE');
                    }}
                    className={`rw-wallet-card ${isSelected ? 'rw-wallet-card--active' : ''}`}
                  >
                    <div className="rw-wallet-cafe">{b.cafe?.name || 'Café'}</div>
                    <div className="rw-wallet-pts">{(b.balance || 0).toLocaleString()} pts</div>
                    <div className="rw-wallet-sub">Redeemable only at this café</div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* ── Store / My Rewards Tabs ── */}
        <div className="tab-group">
          <button
            className={`tab-btn ${tab === 'STORE' ? 'tab-active' : ''}`}
            onClick={() => setTab('STORE')}
          >
            Reward Store
          </button>
          <button
            className={`tab-btn ${tab === 'COUPONS' ? 'tab-active' : ''}`}
            onClick={() => setTab('COUPONS')}
          >
            My Rewards ({coupons.length})
          </button>
        </div>

        {/* ── Tab 1: Reward Store ── */}
        {tab === 'STORE' && (
          <section className="rw-store-section">
            {cafes.length > 0 && (
              <div className="rw-filter-bar">
                <div className="form-group" style={{ flex: '1 1 240px', maxWidth: '360px' }}>
                  <label className="form-label" htmlFor="store-cafe-select">
                    Select Café
                  </label>
                  <select
                    id="store-cafe-select"
                    className="form-input form-select"
                    value={selectedCafeId}
                    onChange={(e) => setSelectedCafeId(e.target.value)}
                  >
                    {cafes.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} ({c.balance} pts)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCafeObj && (
                  <div className="rw-selected-balance">
                    <span className="rw-bill-label">Available at {selectedCafeObj.name}</span>
                    <span className="rw-selected-pts">{currentCafeBalance.toLocaleString()} pts</span>
                  </div>
                )}
              </div>
            )}

            {rewards.length === 0 ? (
              <div className="lb-empty">
                <div className="lb-empty-icon">🎁</div>
                <h2>No Rewards Available</h2>
                <p>
                  {selectedCafeObj
                    ? `${selectedCafeObj.name} has not published any active rewards yet.`
                    : 'No cafés have published active rewards yet.'}
                </p>
              </div>
            ) : (
              <div className="rw-rewards-grid">
                {rewards.map((r) => {
                  const insufficient = !r.canAfford;
                  const disabled = insufficient || r.limitReached;
                  return (
                    <div key={r._id} className="rw-reward-card">
                      <div className="rw-reward-top">
                        <span className="badge badge-accent">{r.pointsRequired} pts</span>
                        <span className="badge badge-type">Valid {r.expiryDays}d</span>
                      </div>

                      <h3 className="rw-reward-title">{r.title}</h3>
                      <div className="rw-reward-offer">{formatRewardOffer(r)}</div>

                      {r.description && (
                        <p className="rw-reward-desc">{r.description}</p>
                      )}

                      <div className="rw-reward-meta">
                        <span>Café: {r.cafe?.name}</span>
                        {r.redemptionLimit != null && (
                          <span>
                            {Math.max(0, r.redemptionLimit - (r.redeemedCount || 0))} left
                          </span>
                        )}
                      </div>

                      <div className="rw-reward-footer">
                        {r.limitReached ? (
                          <button className="btn btn-secondary btn-block" disabled>
                            Limit Reached
                          </button>
                        ) : insufficient ? (
                          <button className="btn btn-secondary btn-block" disabled>
                            Need {(r.pointsRequired - r.cafeBalance).toLocaleString()} more pts
                          </button>
                        ) : (
                          <button
                            className="btn btn-primary btn-block"
                            onClick={() => openConfirmModal(r)}
                          >
                            Redeem for {r.pointsRequired} pts
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ── Tab 2: My Rewards (Coupons) ── */}
        {tab === 'COUPONS' && (
          <section className="rw-coupons-section">
            <div className="rw-coupon-filters">
              {['ALL', 'AVAILABLE', 'USED', 'EXPIRED'].map((st) => (
                <button
                  key={st}
                  className={`chip ${couponFilter === st ? 'active' : ''}`}
                  onClick={() => setCouponFilter(st)}
                >
                  {st === 'ALL'
                    ? 'All'
                    : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            {filteredCoupons.length === 0 ? (
              <div className="lb-empty">
                <div className="lb-empty-icon">🎟️</div>
                <h2>No Coupons Found</h2>
                <p>Redeem points from a café's Reward Store to generate single-use discount coupons.</p>
                <button className="btn btn-primary" onClick={() => setTab('STORE')}>
                  Browse Reward Store
                </button>
              </div>
            ) : (
              <div className="rw-coupons-grid">
                {filteredCoupons.map((c) => {
                  const st = c.effectiveStatus || c.status;
                  const statusBadge =
                    st === 'AVAILABLE'
                      ? 'badge-success'
                      : st === 'USED'
                      ? 'badge-info'
                      : 'badge-error';
                  return (
                    <div
                      key={c._id}
                      className={`rw-coupon-card ${st !== 'AVAILABLE' ? 'rw-coupon-card--dim' : ''}`}
                    >
                      <div className="rw-coupon-card-top">
                        <div>
                          <div className="rw-coupon-cafe">{c.cafe?.name || 'Café'}</div>
                          <h3 className="rw-coupon-title">{c.snapshot?.title}</h3>
                        </div>
                        <span className={`badge ${statusBadge}`}>
                          {st.charAt(0) + st.slice(1).toLowerCase()}
                        </span>
                      </div>

                      <div className="rw-coupon-offer">{formatRewardOffer(c.snapshot)}</div>

                      <div className="rw-coupon-code-box">
                        <code className="rw-coupon-code">{c.code}</code>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleCopyCode(c.code)}
                        >
                          {copiedCode === c.code ? 'Copied!' : 'Copy Code'}
                        </button>
                      </div>

                      <div className="rw-coupon-dates">
                        <span>Redeemed: {fmtDate(c.redeemedAt)}</span>
                        <span>
                          {st === 'USED'
                            ? `Used: ${fmtDate(c.usedAt)}`
                            : `Expires: ${fmtDate(c.expiresAt)}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Redemption Confirmation Modal */}
      {confirmReward && createPortal(
        <div className="modal-overlay" onClick={() => !redeeming && setConfirmReward(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3 className="modal-title">Confirm Redemption</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmReward(null)}
                disabled={redeeming}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="modal-body">
              <div className="rw-bill-breakdown">
                <div className="rw-bill-row">
                  <span>Café</span>
                  <strong>{confirmReward.cafe?.name}</strong>
                </div>
                <div className="rw-bill-row">
                  <span>Reward</span>
                  <strong>{confirmReward.title}</strong>
                </div>
                <div className="rw-bill-row">
                  <span>Benefit</span>
                  <span>{formatRewardOffer(confirmReward)}</span>
                </div>
                <div className="rw-bill-row">
                  <span>Current Café Balance</span>
                  <span>{confirmReward.cafeBalance} pts</span>
                </div>
                <div className="rw-bill-row rw-bill-row--discount">
                  <span>Points to Deduct</span>
                  <span>-{confirmReward.pointsRequired} pts</span>
                </div>
                <div className="rw-bill-row rw-bill-row--total">
                  <span>Balance After Redemption</span>
                  <span className="rw-bill-total-amt">
                    {confirmReward.cafeBalance - confirmReward.pointsRequired} pts
                  </span>
                </div>
              </div>

              <p className="td-muted">
                This coupon can only be used at <strong>{confirmReward.cafe?.name}</strong> and expires in{' '}
                {confirmReward.expiryDays} days.
              </p>

              {redeemError && <div className="form-error">{redeemError}</div>}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmReward(null)}
                  disabled={redeeming}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmRedeem}
                  disabled={redeeming}
                >
                  {redeeming ? 'Redeeming...' : 'Confirm & Get Coupon'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
