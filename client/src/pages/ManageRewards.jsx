import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { adminApi as api } from '../services/api';

const REWARD_TYPE_LABELS = {
  PERCENTAGE_DISCOUNT: 'Percentage Discount',
  FIXED_DISCOUNT: 'Fixed ₹ Discount',
  FREE_DURATION: 'Free Gaming Duration',
  FREE_SESSION_PASS: 'Free Session Pass',
};

const EMPTY_FORM = {
  title: '',
  description: '',
  rewardType: 'PERCENTAGE_DISCOUNT',
  pointsRequired: '',
  discountValue: '',
  freeMinutes: '',
  maxDiscountAmount: '',
  expiryDays: '30',
  redemptionLimit: '',
  isActive: true,
};

function formatOfferSummary(r) {
  if (r.rewardType === 'PERCENTAGE_DISCOUNT') {
    const cap = r.maxDiscountAmount ? ` (max ₹${r.maxDiscountAmount})` : '';
    return `${r.discountValue}% off${cap}`;
  }
  if (r.rewardType === 'FIXED_DISCOUNT') {
    return `₹${r.discountValue} off`;
  }
  if (r.rewardType === 'FREE_DURATION') {
    return `${r.freeMinutes} mins free gaming`;
  }
  if (r.rewardType === 'FREE_SESSION_PASS') {
    return `Free pass (up to ${r.freeMinutes} mins)`;
  }
  return '—';
}

export default function ManageRewards() {
  const { currentCafe, currentRole } = useAuth();
  const canEdit = currentRole === 'OWNER' || currentRole === 'MANAGER';

  const [tab, setTab] = useState('CATALOG'); // CATALOG | REDEMPTIONS | AWARDS
  const [catalog, setCatalog] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [awards, setAwards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchAll = useCallback(async () => {
    if (!currentCafe) return;
    setError('');
    try {
      const [catRes, redRes, awdRes] = await Promise.all([
        api.get(`/cafes/${currentCafe._id}/rewards/catalog`),
        api.get(`/cafes/${currentCafe._id}/rewards/redemptions`),
        api.get(`/cafes/${currentCafe._id}/rewards`),
      ]);
      setCatalog(catRes.data.data.rewards || []);
      setRedemptions(redRes.data.data.redemptions || []);
      setAwards(awdRes.data.data.rewards || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [currentCafe]);

  useEffect(() => {
    setLoading(true);
    fetchAll();
  }, [fetchAll]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (r) => {
    setEditingId(r._id);
    setForm({
      title: r.title || '',
      description: r.description || '',
      rewardType: r.rewardType,
      pointsRequired: String(r.pointsRequired ?? ''),
      discountValue: r.discountValue != null ? String(r.discountValue) : '',
      freeMinutes: r.freeMinutes != null ? String(r.freeMinutes) : '',
      maxDiscountAmount: r.maxDiscountAmount != null ? String(r.maxDiscountAmount) : '',
      expiryDays: String(r.expiryDays ?? 30),
      redemptionLimit: r.redemptionLimit != null ? String(r.redemptionLimit) : '',
      isActive: Boolean(r.isActive),
    });
    setFormError('');
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        rewardType: form.rewardType,
        pointsRequired: parseInt(form.pointsRequired, 10),
        discountValue:
          form.rewardType === 'PERCENTAGE_DISCOUNT' || form.rewardType === 'FIXED_DISCOUNT'
            ? Number(form.discountValue)
            : null,
        freeMinutes:
          form.rewardType === 'FREE_DURATION' || form.rewardType === 'FREE_SESSION_PASS'
            ? parseInt(form.freeMinutes, 10)
            : null,
        maxDiscountAmount:
          form.rewardType === 'PERCENTAGE_DISCOUNT' && form.maxDiscountAmount !== ''
            ? Number(form.maxDiscountAmount)
            : null,
        expiryDays: parseInt(form.expiryDays, 10) || 30,
        redemptionLimit: form.redemptionLimit !== '' ? parseInt(form.redemptionLimit, 10) : null,
        isActive: form.isActive,
      };

      if (editingId) {
        await api.put(`/cafes/${currentCafe._id}/rewards/catalog/${editingId}`, payload);
        setSuccessMsg('Reward updated successfully');
      } else {
        await api.post(`/cafes/${currentCafe._id}/rewards/catalog`, payload);
        setSuccessMsg('Reward created successfully');
      }
      setTimeout(() => setSuccessMsg(''), 5000);
      setShowModal(false);
      await fetchAll();
    } catch (err) {
      setFormError(err.message || 'Failed to save reward');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rewardId) => {
    setError('');
    try {
      await api.patch(`/cafes/${currentCafe._id}/rewards/catalog/${rewardId}/toggle`);
      await fetchAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const fmtDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

  if (loading) {
    return (
      <div className="page-section-empty">
        <div className="spinner" />
        Loading rewards…
      </div>
    );
  }

  return (
    <div className="page-section">
      <div className="page-section-header">
        <div>
          <h2 className="page-section-title">Manage Rewards</h2>
          <p className="page-section-subtitle">
            Configure café-specific rewards and track customer coupon redemptions for {currentCafe?.name}.
          </p>
        </div>
        {canEdit && (
          <div className="page-section-actions">
            <button className="btn btn-primary btn-sm" onClick={openCreateModal}>
              + Create Reward
            </button>
          </div>
        )}
      </div>

      {successMsg && (
        <div className="form-success" style={{ marginBottom: 'var(--space-4)' }}>
          {successMsg}
        </div>
      )}
      {error && (
        <div className="form-error" style={{ marginBottom: 'var(--space-4)' }}>
          {error}
        </div>
      )}

      <div className="tab-group" style={{ marginBottom: 'var(--space-5)' }}>
        <button
          className={`tab-btn ${tab === 'CATALOG' ? 'tab-active' : ''}`}
          onClick={() => setTab('CATALOG')}
        >
          Rewards ({catalog.length})
        </button>
        <button
          className={`tab-btn ${tab === 'REDEMPTIONS' ? 'tab-active' : ''}`}
          onClick={() => setTab('REDEMPTIONS')}
        >
          Redemptions ({redemptions.length})
        </button>
        <button
          className={`tab-btn ${tab === 'AWARDS' ? 'tab-active' : ''}`}
          onClick={() => setTab('AWARDS')}
        >
          Points Awarded ({awards.length})
        </button>
      </div>

      {/* ── Rewards Catalog Tab ── */}
      {tab === 'CATALOG' && (
        catalog.length === 0 ? (
          <div className="page-section-empty">
            <div className="page-section-empty-icon">🎁</div>
            <p>No rewards configured for {currentCafe?.name} yet.</p>
            {canEdit && (
              <button className="btn btn-primary" onClick={openCreateModal}>
                Create Your First Reward
              </button>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Reward</th>
                  <th>Type</th>
                  <th>Offer</th>
                  <th>Points</th>
                  <th>Expiry</th>
                  <th>Redeemed</th>
                  <th>Status</th>
                  {canEdit && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {catalog.map((r) => (
                  <tr key={r._id} className={!r.isActive ? 'row-disabled' : ''}>
                    <td>
                      <div className="td-bold">{r.title}</div>
                      {r.description && <div className="td-muted">{r.description}</div>}
                    </td>
                    <td>
                      <span className="badge badge-type">
                        {REWARD_TYPE_LABELS[r.rewardType] || r.rewardType}
                      </span>
                    </td>
                    <td className="td-bold">{formatOfferSummary(r)}</td>
                    <td>
                      <span className="badge badge-accent">{r.pointsRequired} pts</span>
                    </td>
                    <td>{r.expiryDays} days</td>
                    <td>
                      {r.redeemedCount || 0}
                      {r.redemptionLimit != null ? ` / ${r.redemptionLimit}` : ' / ∞'}
                    </td>
                    <td>
                      <span className={`badge ${r.isActive ? 'badge-success' : 'badge-error'}`}>
                        {r.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="td-actions">
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => openEditModal(r)}
                        >
                          Edit
                        </button>
                        <button
                          className={`toggle-btn ${r.isActive ? 'toggle-on' : 'toggle-off'}`}
                          onClick={() => handleToggle(r._id)}
                        >
                          {r.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ── Redemption History Tab ── */}
      {tab === 'REDEMPTIONS' && (
        redemptions.length === 0 ? (
          <div className="page-section-empty">
            <div className="page-section-empty-icon">🎟️</div>
            <p>No customer reward coupons have been redeemed at this café yet.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Reward</th>
                  <th>Coupon Code</th>
                  <th>Points</th>
                  <th>Redeemed</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th>Discount Used</th>
                </tr>
              </thead>
              <tbody>
                {redemptions.map((c) => {
                  const st = c.effectiveStatus || c.status;
                  const badgeClass =
                    st === 'AVAILABLE'
                      ? 'badge-success'
                      : st === 'USED'
                      ? 'badge-info'
                      : 'badge-error';
                  return (
                    <tr key={c._id}>
                      <td>
                        <div className="td-bold">{c.customer?.name || 'Customer'}</div>
                        <div className="td-muted">{c.customer?.phone || '—'}</div>
                      </td>
                      <td>
                        <div className="td-bold">{c.snapshot?.title}</div>
                        <div className="td-muted">{formatOfferSummary(c.snapshot || {})}</div>
                      </td>
                      <td>
                        <code className="rw-code-inline">{c.code}</code>
                      </td>
                      <td>{c.snapshot?.pointsSpent} pts</td>
                      <td>{fmtDate(c.redeemedAt)}</td>
                      <td>{fmtDate(c.expiresAt)}</td>
                      <td>
                        <span className={`badge ${badgeClass}`}>{st}</span>
                      </td>
                      <td className="td-bold">
                        {c.discountAppliedAmount != null
                          ? `₹${Number(c.discountAppliedAmount).toFixed(2)}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ── Points Awarded Tab ── */}
      {tab === 'AWARDS' && (
        awards.length === 0 ? (
          <div className="page-section-empty">
            <div className="page-section-empty-icon">⭐</div>
            <p>No reward points awarded at this café yet.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Points</th>
                  <th>Awarded By</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {awards.map((a) => (
                  <tr key={a._id}>
                    <td>
                      <div className="td-bold">{a.customer?.name || 'Customer'}</div>
                      <div className="td-muted">{a.customer?.phone || a.customer?.email || '—'}</div>
                    </td>
                    <td>
                      <span className="badge badge-accent">+{a.points} pts</span>
                    </td>
                    <td>{a.awardedBy?.name || 'Staff'}</td>
                    <td>{fmtDate(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Create / Edit Reward Modal */}
      {showModal && createPortal(
        <div className="modal-overlay" onClick={() => !saving && setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h3 className="modal-title">{editingId ? 'Edit Reward' : 'Create Reward'}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowModal(false)}
                disabled={saving}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="modal-body">
              <div className="form-group">
                <label className="form-label" htmlFor="rw-title">
                  Reward Title <span style={{ color: 'var(--color-error)' }}>*</span>
                </label>
                <input
                  id="rw-title"
                  type="text"
                  className="form-input"
                  placeholder="e.g. 10% Off Session"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  disabled={saving}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="rw-desc">Description</label>
                <textarea
                  id="rw-desc"
                  className="form-input"
                  rows={2}
                  placeholder="Optional terms or details for players"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  disabled={saving}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="rw-type">Reward Type</label>
                  <select
                    id="rw-type"
                    className="form-input form-select"
                    value={form.rewardType}
                    onChange={(e) => setForm({ ...form, rewardType: e.target.value })}
                    disabled={saving}
                  >
                    <option value="PERCENTAGE_DISCOUNT">Percentage Discount (%)</option>
                    <option value="FIXED_DISCOUNT">Fixed Monetary Discount (₹)</option>
                    <option value="FREE_DURATION">Free Gaming Duration (mins)</option>
                    <option value="FREE_SESSION_PASS">Free Session Pass (max mins)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="rw-pts">
                    Required Points <span style={{ color: 'var(--color-error)' }}>*</span>
                  </label>
                  <input
                    id="rw-pts"
                    type="number"
                    min="1"
                    step="1"
                    className="form-input"
                    placeholder="e.g. 250"
                    value={form.pointsRequired}
                    onChange={(e) => setForm({ ...form, pointsRequired: e.target.value })}
                    disabled={saving}
                    required
                  />
                </div>
              </div>

              {(form.rewardType === 'PERCENTAGE_DISCOUNT' || form.rewardType === 'FIXED_DISCOUNT') ? (
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label" htmlFor="rw-val">
                      {form.rewardType === 'PERCENTAGE_DISCOUNT' ? 'Discount (%)' : 'Discount Amount (₹)'}{' '}
                      <span style={{ color: 'var(--color-error)' }}>*</span>
                    </label>
                    <input
                      id="rw-val"
                      type="number"
                      min="1"
                      max={form.rewardType === 'PERCENTAGE_DISCOUNT' ? '100' : undefined}
                      step="0.01"
                      className="form-input"
                      placeholder={form.rewardType === 'PERCENTAGE_DISCOUNT' ? 'e.g. 10' : 'e.g. 100'}
                      value={form.discountValue}
                      onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                      disabled={saving}
                      required
                    />
                  </div>

                  {form.rewardType === 'PERCENTAGE_DISCOUNT' && (
                    <div className="form-group">
                      <label className="form-label" htmlFor="rw-cap">
                        Max Discount (₹) <span className="form-optional">(Optional)</span>
                      </label>
                      <input
                        id="rw-cap"
                        type="number"
                        min="1"
                        step="1"
                        className="form-input"
                        placeholder="e.g. 150"
                        value={form.maxDiscountAmount}
                        onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })}
                        disabled={saving}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="form-group">
                  <label className="form-label" htmlFor="rw-mins">
                    {form.rewardType === 'FREE_DURATION'
                      ? 'Free Gaming Duration (minutes)'
                      : 'Maximum Pass Duration (minutes)'}{' '}
                    <span style={{ color: 'var(--color-error)' }}>*</span>
                  </label>
                  <input
                    id="rw-mins"
                    type="number"
                    min="1"
                    step="1"
                    className="form-input"
                    placeholder="e.g. 30 or 60"
                    value={form.freeMinutes}
                    onChange={(e) => setForm({ ...form, freeMinutes: e.target.value })}
                    disabled={saving}
                    required
                  />
                </div>
              )}

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="rw-exp">
                    Expiry After Redemption (days)
                  </label>
                  <input
                    id="rw-exp"
                    type="number"
                    min="1"
                    max="365"
                    className="form-input"
                    value={form.expiryDays}
                    onChange={(e) => setForm({ ...form, expiryDays: e.target.value })}
                    disabled={saving}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="rw-limit">
                    Redemption Limit <span className="form-optional">(Optional)</span>
                  </label>
                  <input
                    id="rw-limit"
                    type="number"
                    min="1"
                    step="1"
                    className="form-input"
                    placeholder="Unlimited"
                    value={form.redemptionLimit}
                    onChange={(e) => setForm({ ...form, redemptionLimit: e.target.value })}
                    disabled={saving}
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--font-size-sm)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  disabled={saving}
                />
                Reward is active and visible in the customer Reward Store
              </label>

              {formError && <div className="form-error">{formError}</div>}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowModal(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Reward'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
