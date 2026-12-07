import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import Payment from '../models/Payment.js';
import Session from '../models/Session.js';
import Station from '../models/Station.js';
import User from '../models/User.js';
import RewardCoupon from '../models/RewardCoupon.js';
import { authenticate } from '../middleware/auth.js';
import { requireCafeRole } from '../middleware/cafeAuth.js';
import { AppError } from '../middleware/errorHandler.js';
import { awardXpForSettledSession } from '../services/xpService.js';
import { validateCouponForPayment } from '../services/rewardService.js';

const router = Router({ mergeParams: true });

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = errors.array().map((e) => e.msg).join(', ');
    throw new AppError(messages, 400);
  }
  next();
};

/**
 * Build a date range filter for a given date string (YYYY-MM-DD).
 * Returns { $gte: startOfDay, $lt: startOfNextDay } in local time.
 */
function buildDateFilter(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const next = new Date(d);
  next.setDate(next.getDate() + 1);
  return { $gte: d, $lt: next };
}

/**
 * Build a date range filter from `from` and `to` strings (YYYY-MM-DD).
 */
function buildRangeFilter(fromStr, toStr) {
  const range = {};
  if (fromStr) {
    const d = new Date(fromStr + 'T00:00:00');
    if (!isNaN(d.getTime())) range.$gte = d;
  }
  if (toStr) {
    const d = new Date(toStr + 'T00:00:00');
    if (!isNaN(d.getTime())) {
      d.setDate(d.getDate() + 1);
      range.$lt = d;
    }
  }
  return Object.keys(range).length > 0 ? range : null;
}

/**
 * Shared function to build payment query filter.
 * Used by both list and export endpoints.
 */
function buildPaymentFilter(cafeId, { status, date, from, to }) {
  const filter = { cafe: cafeId };

  // Status filter
  if (status) {
    filter.status = status;
  }

  // Date filtering — uses paidAt for PAID, createdAt for PENDING/mixed
  const dateField = status === 'PAID' ? 'paidAt' : 'createdAt';

  if (date) {
    const dateRange = buildDateFilter(date);
    if (dateRange) filter[dateField] = dateRange;
  } else if (from || to) {
    const rangeFilter = buildRangeFilter(from, to);
    if (rangeFilter) filter[dateField] = rangeFilter;
  }

  return filter;
}

/**
 * Shared populate config for payment queries.
 */
function populatePayments(query) {
  return query
    .populate('customer', 'name email phone')
    .populate('station', 'name type')
    .populate({
      path: 'session',
      select: 'station startedAt endedAt pricePerHour originalBill discountAmount appliedCouponCode appliedRewardTitle finalAmount settlementType controllersRequested controllerCharge sessionCharge customerName customerPhone',
      populate: { path: 'station', select: 'name type' },
    })
    .sort({ createdAt: -1 });
}

/**
 * Format duration from startedAt/endedAt.
 */
function formatDuration(startedAt, endedAt) {
  if (!startedAt || !endedAt) return '—';
  const ms = new Date(endedAt) - new Date(startedAt);
  const totalMins = Math.floor(ms / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

// GET /api/cafes/:cafeId/payments — list payments (staff+)
// Query params: status (PENDING|PAID), date (YYYY-MM-DD), from (YYYY-MM-DD), to (YYYY-MM-DD)
router.get(
  '/',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    try {
      const { status, date, from, to } = req.query;
      const filter = buildPaymentFilter(req.params.cafeId, {
        status: status || 'PENDING',
        date,
        from,
        to,
      });

      const payments = await populatePayments(Payment.find(filter));

      res.json({
        status: 'success',
        data: { payments },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/cafes/:cafeId/payments/export — download Excel (staff+)
// Query params: status (PAID default), date (YYYY-MM-DD), from (YYYY-MM-DD), to (YYYY-MM-DD)
router.get(
  '/export',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    try {
      const { status, date, from, to } = req.query;
      const filter = buildPaymentFilter(req.params.cafeId, {
        status: status || 'PAID',
        date,
        from,
        to,
      });

      const payments = await populatePayments(Payment.find(filter));

      // Build Excel workbook
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Gaming Hub';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Payment Records');

      // Define columns
      sheet.columns = [
        { header: '#', key: 'sno', width: 5 },
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Customer Name', key: 'customerName', width: 22 },
        { header: 'Customer Phone', key: 'customerPhone', width: 16 },
        { header: 'Station', key: 'station', width: 14 },
        { header: 'Type', key: 'stationType', width: 10 },
        { header: 'Duration', key: 'duration', width: 12 },
        { header: 'Session Charge (₹)', key: 'sessionCharge', width: 18 },
        { header: 'Controllers', key: 'controllerCount', width: 12 },
        { header: 'Controller Charge (₹)', key: 'controllerCharge', width: 20 },
        { header: 'Discount (₹)', key: 'discountAmount', width: 14 },
        { header: 'Applied Reward', key: 'appliedReward', width: 22 },
        { header: 'Total Amount (₹)', key: 'totalAmount', width: 16 },
        { header: 'Status', key: 'paymentStatus', width: 14 },
        { header: 'Paid At', key: 'paidAt', width: 20 },
      ];

      // Style header row
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).alignment = { horizontal: 'center' };

      // Add data rows
      payments.forEach((p, i) => {
        const session = p.session;
        const controllerCount = session?.controllersRequested ?? '—';
        const controllerCharge = session?.controllerCharge ?? (session ? 0 : '—');
        const sessionCharge = p.originalAmount ?? session?.originalBill ?? session?.sessionCharge ?? p.amount;
        const stationName = session?.station?.name || p.station?.name || 'Counter';
        const stationType = session?.station?.type || p.station?.type || 'Direct';
        const duration = session
          ? formatDuration(session?.startedAt, session?.endedAt)
          : (p.notes ? `Manual (${p.notes})` : 'Manual Entry');

        sheet.addRow({
          sno: i + 1,
          date: p.paidAt
            ? new Date(p.paidAt).toLocaleDateString('en-IN')
            : new Date(p.createdAt).toLocaleDateString('en-IN'),
          customerName: p.customer?.name || p.customerName || session?.customerName || '—',
          customerPhone: p.customer?.phone || p.customer?.email || p.customerPhone || session?.customerPhone || '—',
          station: stationName,
          stationType: stationType,
          duration,
          sessionCharge,
          controllerCount,
          controllerCharge,
          discountAmount: p.discountAmount || 0,
          appliedReward: p.appliedRewardTitle || '—',
          totalAmount: p.amount,
          paymentStatus: p.settlementType === 'FREE_REWARD' ? 'FREE_REWARD' : p.status,
          paidAt: p.paidAt
            ? new Date(p.paidAt).toLocaleString('en-IN')
            : '—',
        });
      });

      // Add summary row
      const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0);
      const summaryRow = sheet.addRow({
        sno: '',
        date: '',
        customerName: '',
        customerPhone: '',
        station: '',
        stationType: '',
        duration: 'TOTAL',
        sessionCharge: '',
        controllerCount: '',
        controllerCharge: '',
        discountAmount: '',
        appliedReward: '',
        totalAmount,
        paymentStatus: '',
        paidAt: '',
      });
      summaryRow.font = { bold: true };

      // Generate filename
      const dateLabel = date || (from && to ? `${from}_to_${to}` : new Date().toISOString().split('T')[0]);
      const filename = `payment_records_${dateLabel}.xlsx`;

      // Set response headers for file download
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

      await workbook.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/cafes/:cafeId/payments/:paymentId/validate-coupon — preview coupon discount without consuming it (staff+)
router.post(
  '/:paymentId/validate-coupon',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  [body('couponCode').trim().notEmpty().withMessage('Coupon code is required')],
  validate,
  async (req, res, next) => {
    try {
      const payment = await Payment.findOne({
        _id: req.params.paymentId,
        cafe: req.params.cafeId,
        status: 'PENDING',
      });
      if (!payment) {
        throw new AppError('Pending payment not found', 404);
      }

      const session = payment.session ? await Session.findById(payment.session) : null;
      const result = await validateCouponForPayment({
        code: req.body.couponCode,
        cafeId: req.params.cafeId,
        payment,
        session,
      });

      res.json({
        status: 'success',
        data: {
          coupon: {
            _id: result.coupon._id,
            code: result.coupon.code,
            snapshot: result.coupon.snapshot,
            expiresAt: result.coupon.expiresAt,
          },
          originalBill: result.originalBill,
          discountAmount: result.discountAmount,
          finalPayable: result.finalPayable,
          isFreeSession: result.isFreeSession,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/cafes/:cafeId/payments/:paymentId/markPaid — mark payment as paid / settle free reward session (staff+)
router.post(
  '/:paymentId/markPaid',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    let consumedCoupon = null;
    try {
      const { couponCode, paymentMethod } = req.body || {};
      const now = new Date();

      const pendingPayment = await Payment.findOne({
        _id: req.params.paymentId,
        cafe: req.params.cafeId,
        status: 'PENDING',
      });

      if (!pendingPayment) {
        throw new AppError('Payment not found or already processed', 404);
      }

      const linkedSession = pendingPayment.session
        ? await Session.findById(pendingPayment.session)
        : null;

      let originalBill =
        pendingPayment.originalAmount ??
        linkedSession?.originalBill ??
        linkedSession?.finalAmount ??
        pendingPayment.amount;
      let discountAmount = 0;
      let finalPayable = originalBill;

      // If a coupon code is applied at settlement, validate & consume it atomically
      if (couponCode && String(couponCode).trim()) {
        const validation = await validateCouponForPayment({
          code: couponCode,
          cafeId: req.params.cafeId,
          payment: pendingPayment,
          session: linkedSession,
        });

        originalBill = validation.originalBill;
        discountAmount = validation.discountAmount;
        finalPayable = validation.finalPayable;

        consumedCoupon = await RewardCoupon.findOneAndUpdate(
          {
            _id: validation.coupon._id,
            cafe: req.params.cafeId,
            customer: validation.customerId,
            status: 'AVAILABLE',
            expiresAt: { $gt: now },
          },
          {
            $set: {
              status: 'USED',
              usedAt: now,
              usedSession: linkedSession._id,
              usedPayment: pendingPayment._id,
              discountAppliedAmount: discountAmount,
              redeemedByStaff: req.user._id,
            },
          },
          { new: true }
        );

        if (!consumedCoupon) {
          throw new AppError('Coupon is no longer available, expired, or already used', 409);
        }
      }

      const isFreeReward = !!consumedCoupon && finalPayable === 0;
      const allowedMonetaryMethods = ['CASH', 'UPI', 'CARD', 'OTHER'];
      const chosenMethod = isFreeReward
        ? 'REWARD'
        : allowedMonetaryMethods.includes(paymentMethod)
        ? paymentMethod
        : pendingPayment.paymentMethod || 'CASH';

      // Atomically update payment status to PAID — only if currently PENDING
      const payment = await Payment.findOneAndUpdate(
        {
          _id: req.params.paymentId,
          cafe: req.params.cafeId,
          status: 'PENDING',
        },
        {
          status: 'PAID',
          paidAt: now,
          markedBy: req.user._id,
          amount: finalPayable,
          originalAmount: originalBill,
          discountAmount,
          appliedCoupon: consumedCoupon ? consumedCoupon._id : null,
          appliedCouponCode: consumedCoupon ? consumedCoupon.code : null,
          appliedRewardTitle: consumedCoupon ? consumedCoupon.snapshot.title : null,
          settlementType: isFreeReward ? 'FREE_REWARD' : 'MONETARY',
          paymentMethod: chosenMethod,
        },
        { new: true }
      );

      if (!payment) {
        if (consumedCoupon) {
          await RewardCoupon.findByIdAndUpdate(consumedCoupon._id, {
            $set: {
              status: 'AVAILABLE',
              usedAt: null,
              usedSession: null,
              usedPayment: null,
              discountAppliedAmount: null,
              redeemedByStaff: null,
            },
          });
        }
        throw new AppError('Payment not found or already processed', 404);
      }

      // Update session status from PAYMENT_PENDING to COMPLETED with discount snapshot
      const session = payment.session
        ? await Session.findByIdAndUpdate(
            payment.session,
            {
              status: 'COMPLETED',
              originalBill,
              discountAmount,
              finalAmount: finalPayable,
              appliedCoupon: consumedCoupon ? consumedCoupon._id : null,
              appliedCouponCode: consumedCoupon ? consumedCoupon.code : null,
              appliedRewardTitle: consumedCoupon ? consumedCoupon.snapshot.title : null,
              settlementType: isFreeReward ? 'FREE_REWARD' : 'PAID',
            },
            { new: true }
          )
        : null;

      // Set station back to AVAILABLE
      if (session) {
        await Station.findByIdAndUpdate(session.station, {
          status: 'AVAILABLE',
        });
      }

      // Automatically award global XP if eligible (settled, >=30m, post-cutoff, not duplicated)
      // Fully discounted ₹0 reward sessions remain eligible if duration >= 30m.
      const xpResult = session
        ? await awardXpForSettledSession({ session, payment })
        : { awarded: false, amount: 0 };

      res.json({
        status: 'success',
        data: {
          payment,
          xpAwarded: xpResult.awarded ? xpResult.amount : 0,
        },
      });
    } catch (err) {
      if (consumedCoupon) {
        await RewardCoupon.findByIdAndUpdate(consumedCoupon._id, {
          $set: {
            status: 'AVAILABLE',
            usedAt: null,
            usedSession: null,
            usedPayment: null,
            discountAppliedAmount: null,
            redeemedByStaff: null,
          },
        }).catch(() => {});
      }
      next(err);
    }
  }
);

// POST /api/cafes/:cafeId/payments/manual — staff manually records a payment (staff+)
router.post(
  '/manual',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  [
    body('customerName').trim().notEmpty().withMessage('Customer name is required'),
    body('customerPhone').trim().notEmpty().withMessage('Customer phone is required'),
    body('amount').isFloat({ min: 0.01 }).withMessage('Valid payment amount is required'),
    body('stationId').optional({ nullable: true, checkFalsy: true }).isMongoId().withMessage('Invalid station ID'),
    body('paymentMethod').optional().isIn(['CASH', 'UPI', 'CARD', 'OTHER']).withMessage('Invalid payment method'),
    body('notes').optional().trim(),
  ],
  validate,
  async (req, res, next) => {
    try {
      const { cafeId } = req.params;
      const { customerName, customerPhone, amount, stationId, paymentMethod, notes } = req.body;

      // Optional check if station belongs to this cafe
      let validStationId = null;
      if (stationId) {
        const station = await Station.findOne({ _id: stationId, cafe: cafeId });
        if (station) {
          validStationId = station._id;
        }
      }

      // Check if customer phone matches an existing registered user
      const matchedUser = await User.findOne({ phone: customerPhone.trim() }).select('_id');

      const parsedAmount = Math.round(parseFloat(amount) * 100) / 100;

      const payment = await Payment.create({
        cafe: cafeId,
        session: null,
        station: validStationId,
        customer: matchedUser?._id || null,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        amount: parsedAmount,
        paymentMethod: paymentMethod || 'CASH',
        notes: notes?.trim() || null,
        status: 'PAID',
        paidAt: new Date(),
        markedBy: req.user._id,
      });

      const populatedPayment = await populatePayments(Payment.findById(payment._id));

      res.status(201).json({
        status: 'success',
        data: { payment: populatedPayment },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/cafes/:cafeId/payments/stats — payment stats for dashboard (staff+)
router.get(
  '/stats',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    try {
      const cafeId = req.params.cafeId;

      const pendingCount = await Payment.countDocuments({
        cafe: cafeId,
        status: 'PENDING',
      });

      const pendingTotal = await Payment.aggregate([
        { $match: { cafe: new mongoose.Types.ObjectId(cafeId), status: 'PENDING' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]);

      // Today's revenue (paid today)
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const todayRevenue = await Payment.aggregate([
        {
          $match: {
            cafe: new mongoose.Types.ObjectId(cafeId),
            status: 'PAID',
            paidAt: { $gte: todayStart },
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]);

      const todayPaidCount = await Payment.countDocuments({
        cafe: cafeId,
        status: 'PAID',
        paidAt: { $gte: todayStart },
      });

      res.json({
        status: 'success',
        data: {
          pendingCount,
          pendingTotal: pendingTotal[0]?.total || 0,
          todayRevenue: todayRevenue[0]?.total || 0,
          todayPaidCount,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
