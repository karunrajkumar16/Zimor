import { Request, Response } from 'express';
import { getDatabaseProvider } from '../db/index.js';
import { config } from '../config/index.js';
import { connectToDatabase } from '../db/mongodb.js';
import { InventoryMovementModel } from '../db/models/InventoryMovement.js';
import { OrderModel } from '../db/models/Order.js';
import { ProductModel } from '../db/models/Product.js';
import { CustomerModel } from '../db/models/Customer.js';
import { DEFAULT_PUBLIC_PRODUCT_IMAGE } from '../utils/mediaUrl.js';

interface BagAnalyticsItem {
  id: string;
  name: string;
  slug: string;
  price: number;
  category: string;
  image: string;
  stock: number;
  units: number;
  revenue: number;
  asp: number;
  marketShare: number;
  rating: number;
  stockHealth: 'Optimal' | 'Low' | 'Critical';
  timeSeries: {
    daily: { label: string; date: string; units: number; revenue: number }[];
    weekly: { label: string; date: string; units: number; revenue: number }[];
    monthly: { label: string; date: string; units: number; revenue: number }[];
    yearly: { label: string; date: string; units: number; revenue: number }[];
  };
}

function getRangeStartDate(range: string, now: Date): Date | null {
  const start = new Date(now);
  switch (range) {
    case '7d':
      start.setDate(start.getDate() - 7);
      return start;
    case '30d':
      start.setDate(start.getDate() - 30);
      return start;
    case '90d':
      start.setDate(start.getDate() - 90);
      return start;
    case '12m':
      start.setFullYear(start.getFullYear() - 1);
      return start;
    default:
      return null;
  }
}

export async function getStats(req: Request, res: Response) {
  try {
    const rangeQuery = (req.query.range as string) || '30d'; // 7d, 30d, 90d, 12m, all
    const periodQuery = (req.query.period as string) || 'monthly'; // daily, weekly, monthly, yearly
    const now = new Date();
    const rangeStart = getRangeStartDate(rangeQuery, now);

    let products: any[] = [];
    let orders: any[] = [];
    let totalCustomers = 0;

    if (!config.useMockDb) {
      await connectToDatabase();
      const orderFilter: Record<string, unknown> = { isDemo: { $ne: true } };
      if (rangeStart) {
        orderFilter.createdAt = { $gte: rangeStart };
      }

      const [prodDocs, orderDocs, custCount] = await Promise.all([
        ProductModel.find({})
          .select('_id name slug price category categoryLabel stock images averageRating')
          .lean(),
        OrderModel.find(orderFilter)
          .select(
            'orderNumber total amountPaid amountRefunded status paymentStatus paymentMode paymentMethod isDemo createdAt date shippingAddress.fullName customerEmail items.slug items.productId items.quantity items.price items.name'
          )
          .sort({ createdAt: -1 })
          .lean(),
        CustomerModel.countDocuments(),
      ]);

      products = prodDocs.map((p: any) => ({ ...p, id: p._id?.toString() || p.id }));
      orders = orderDocs.map((o: any) => ({ ...o, id: o._id?.toString() || o.id }));
      totalCustomers = custCount;
    } else {
      const db = await getDatabaseProvider();
      const [mockProducts, mockOrders, mockCustomers] = await Promise.all([
        db.getProducts(),
        db.getOrders(),
        db.getCustomers(),
      ]);
      products = mockProducts;
      orders = rangeStart
        ? mockOrders.filter((o: any) => {
            const od = o.createdAt ? new Date(o.createdAt) : new Date(o.date);
            return !isNaN(od.getTime()) && od >= rangeStart;
          })
        : mockOrders;
      totalCustomers = mockCustomers.length;
    }

    const totalProducts = products.length;
    const lowStockProducts = products.filter((p: any) => (p.stock ?? 0) <= 5).length;

    // Build dynamic rolling time-bucket descriptors once (no hardcoded years or nested O(N) filters)
    const dailyBuckets = Array.from({ length: 14 }).map((_, idx) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (13 - idx));
      return {
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        date: d.toISOString().split('T')[0],
        revenue: 0,
        previousRevenue: 0,
        orders: 0,
        units: 0,
      };
    });
    const dailyIndexByIso = new Map<string, number>();
    dailyBuckets.forEach((b, idx) => dailyIndexByIso.set(b.date, idx));

    const weeklyBuckets = Array.from({ length: 8 }).map((_, idx) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (7 - idx) * 7);
      return {
        label: `Wk ${idx + 1}`,
        date: d.toISOString().split('T')[0],
        revenue: 0,
        previousRevenue: 0,
        orders: 0,
        units: 0,
      };
    });

    const monthlyBuckets = Array.from({ length: 6 }).map((_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return {
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        date: ym,
        revenue: 0,
        previousRevenue: 0,
        orders: 0,
        units: 0,
      };
    });
    const monthlyIndexByYm = new Map<string, number>();
    monthlyBuckets.forEach((b, idx) => monthlyIndexByYm.set(b.date, idx));

    const currentYear = now.getFullYear();
    const yearValues = [currentYear - 2, currentYear - 1, currentYear];
    const yearlyBuckets = yearValues.map((yr) => ({
      label: yr === currentYear ? `${yr} (YTD)` : String(yr),
      date: String(yr),
      revenue: 0,
      previousRevenue: 0,
      orders: 0,
      units: 0,
    }));
    const yearlyIndexByYear = new Map<number, number>();
    yearValues.forEach((yr, idx) => yearlyIndexByYear.set(yr, idx));

    // Product lookup maps and per-bag accumulators
    const productByIdOrSlug = new Map<string, number>();
    const bagAccumulators = products.map((p: any, idx: number) => {
      const pid = p.id || (p as any)._id?.toString() || p.slug;
      if (p.slug) productByIdOrSlug.set(String(p.slug), idx);
      if (pid) productByIdOrSlug.set(String(pid), idx);
      return {
        liveUnits: 0,
        liveRevenue: 0,
        dailyUnits: new Array<number>(14).fill(0),
        dailyRevenue: new Array<number>(14).fill(0),
        weeklyUnits: new Array<number>(8).fill(0),
        weeklyRevenue: new Array<number>(8).fill(0),
        monthlyUnits: new Array<number>(6).fill(0),
        monthlyRevenue: new Array<number>(6).fill(0),
        quarterlyUnits: [0, 0, 0, 0],
        quarterlyRevenue: [0, 0, 0, 0],
        yearlyUnits: [0, 0, 0],
        yearlyRevenue: [0, 0, 0],
      };
    });

    // Single O(O) pass over fetched orders
    const productionOrders: any[] = [];
    let totalRevenue = 0;
    let pendingOrders = 0;
    let completedOrders = 0;
    let testOrdersCount = 0;
    let testRevenue = 0;

    for (const o of orders as any[]) {
      if (o.isDemo) continue;

      const isTest = o.paymentMode === 'test' || Boolean(o.paymentMethod?.includes('Test'));
      if (isTest) {
        testOrdersCount += 1;
        if (o.paymentStatus === 'Paid') {
          testRevenue += Number(o.total || 0);
        }
        continue;
      }

      const isValidProduction =
        o.status !== 'Cancelled' &&
        o.status !== 'Failed' &&
        o.paymentStatus !== 'Failed' &&
        (o.paymentStatus === 'Paid' ||
          (o.paymentMethod?.includes('Cash on Delivery') && o.status === 'Delivered'));

      if (!isValidProduction) continue;

      productionOrders.push(o);

      const paid = Number(o.amountPaid || o.total || 0);
      const refunded = Number(o.amountRefunded || 0);
      const netRev = Math.max(0, paid - refunded);
      totalRevenue += netRev;

      if (['Order Received', 'Processing', 'Confirmed', 'Pending'].includes(o.status)) {
        pendingOrders += 1;
      }
      if (o.status === 'Delivered') {
        completedOrders += 1;
      }

      const itemsList = Array.isArray(o.items) ? o.items : [];
      const orderUnits =
        itemsList.reduce((acc: number, it: any) => acc + (Number(it.quantity) || 1), 0) || 1;
      const orderRev = Number(o.total || 0);

      const od = o.createdAt ? new Date(o.createdAt) : new Date(o.date);
      const validDate = !isNaN(od.getTime());

      let daySlot: number | undefined;
      let weekSlot: number | undefined;
      let monthSlot: number | undefined;
      let yearSlot: number | undefined;
      let quarterSlot: number | undefined;

      if (validDate) {
        const isoDate = od.toISOString().split('T')[0];
        daySlot = dailyIndexByIso.get(isoDate);
        if (daySlot !== undefined) {
          dailyBuckets[daySlot].revenue += orderRev;
          dailyBuckets[daySlot].orders += 1;
          dailyBuckets[daySlot].units += orderUnits;
        }

        const diffWeeks = Math.floor((now.getTime() - od.getTime()) / (7 * 24 * 60 * 60 * 1000));
        if (diffWeeks >= 0 && diffWeeks < 8) {
          weekSlot = 7 - diffWeeks;
          weeklyBuckets[weekSlot].revenue += orderRev;
          weeklyBuckets[weekSlot].orders += 1;
          weeklyBuckets[weekSlot].units += orderUnits;
        }

        const ym = `${od.getFullYear()}-${String(od.getMonth() + 1).padStart(2, '0')}`;
        monthSlot = monthlyIndexByYm.get(ym);
        if (monthSlot !== undefined) {
          monthlyBuckets[monthSlot].revenue += orderRev;
          monthlyBuckets[monthSlot].orders += 1;
          monthlyBuckets[monthSlot].units += orderUnits;
        }

        yearSlot = yearlyIndexByYear.get(od.getFullYear());
        if (yearSlot !== undefined) {
          yearlyBuckets[yearSlot].revenue += netRev;
          yearlyBuckets[yearSlot].orders += 1;
          yearlyBuckets[yearSlot].units += orderUnits;
        }

        if (od.getFullYear() === currentYear) {
          quarterSlot = Math.floor(od.getMonth() / 3);
        }
      }

      for (const item of itemsList) {
        const bagIdx =
          productByIdOrSlug.get(String(item.slug || '')) ??
          productByIdOrSlug.get(String(item.productId || ''));
        if (bagIdx === undefined) continue;

        const acc = bagAccumulators[bagIdx];
        const qty = Number(item.quantity) || 1;
        const unitPrice = Number(item.price || products[bagIdx].price || 2999);
        const itemRev = unitPrice * qty;

        acc.liveUnits += qty;
        acc.liveRevenue += itemRev;
        if (daySlot !== undefined) {
          acc.dailyUnits[daySlot] += qty;
          acc.dailyRevenue[daySlot] += itemRev;
        }
        if (weekSlot !== undefined) {
          acc.weeklyUnits[weekSlot] += qty;
          acc.weeklyRevenue[weekSlot] += itemRev;
        }
        if (monthSlot !== undefined) {
          acc.monthlyUnits[monthSlot] += qty;
          acc.monthlyRevenue[monthSlot] += itemRev;
        }
        if (quarterSlot !== undefined) {
          acc.quarterlyUnits[quarterSlot] += qty;
          acc.quarterlyRevenue[quarterSlot] += itemRev;
        }
        if (yearSlot !== undefined) {
          acc.yearlyUnits[yearSlot] += qty;
          acc.yearlyRevenue[yearSlot] += itemRev;
        }
      }
    }

    const totalOrders = productionOrders.length;
    const averageOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
    const conversionRate =
      totalCustomers > 0 && totalOrders > 0
        ? Number(((totalOrders / totalCustomers) * 100).toFixed(2))
        : 0;

    const previousRevenue = 0;
    const previousOrders = 0;
    const previousAOV = 0;
    const previousCustomers = 0;
    const previousConversion = 0;

    const revenueGrowth = totalRevenue > 0 ? '+100.0%' : '0.0%';
    const orderGrowth = totalOrders > 0 ? '+100.0%' : '0.0%';
    const aovGrowth = averageOrderValue > 0 ? '+100.0%' : '0.0%';
    const customerGrowth = totalCustomers > 0 ? '+100.0%' : '0.0%';
    const conversionGrowth = conversionRate > 0 ? '+100.0%' : '0.0%';

    const dailySeries = dailyBuckets;
    const weeklySeries = weeklyBuckets;
    const monthlySeries = monthlyBuckets;
    const yearlySeries = yearlyBuckets;

    const totalBagRevenue = bagAccumulators.reduce((s, acc) => s + acc.liveRevenue, 0);

    const bagAnalytics: BagAnalyticsItem[] = products.map((p: any, idx: number) => {
      const acc = bagAccumulators[idx];
      const slug = p.slug;
      const price = p.price || 2999;
      const image = p.images?.[0]?.url || DEFAULT_PUBLIC_PRODUCT_IMAGE;
      const stock = p.stock ?? 0;
      const asp = acc.liveUnits > 0 ? Math.round(acc.liveRevenue / acc.liveUnits) : price;
      const stockHealth: 'Optimal' | 'Low' | 'Critical' =
        stock <= 3 ? 'Critical' : stock <= 7 ? 'Low' : 'Optimal';

      return {
        id: p.id || (p as any)._id?.toString() || slug,
        name: p.name,
        slug,
        price,
        category: p.categoryLabel || p.category || 'Luxury Handbag',
        image,
        stock,
        units: acc.liveUnits,
        revenue: acc.liveRevenue,
        asp,
        marketShare:
          totalBagRevenue > 0
            ? Number(((acc.liveRevenue / totalBagRevenue) * 100).toFixed(1))
            : 0,
        rating: p.averageRating || 5.0,
        stockHealth,
        timeSeries: {
          daily: dailySeries.map((d, dIdx) => ({
            label: d.label,
            date: d.date,
            units: acc.dailyUnits[dIdx],
            revenue: acc.dailyRevenue[dIdx],
          })),
          weekly: weeklySeries.map((w, wIdx) => ({
            label: w.label,
            date: w.date,
            units: acc.weeklyUnits[wIdx],
            revenue: acc.weeklyRevenue[wIdx],
          })),
          monthly: monthlySeries.map((m, mIdx) => ({
            label: m.label,
            date: m.date,
            units: acc.monthlyUnits[mIdx],
            revenue: acc.monthlyRevenue[mIdx],
          })),
          yearly: yearlySeries.map((y, yIdx) => ({
            label: y.label,
            date: y.date,
            units: acc.yearlyUnits[yIdx],
            revenue: acc.yearlyRevenue[yIdx],
          })),
        },
      };
    });

    bagAnalytics.sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));

    const bagAccBySlug = new Map<string, (typeof bagAccumulators)[number]>();
    products.forEach((p: any, idx: number) => {
      if (p.slug) bagAccBySlug.set(p.slug, bagAccumulators[idx]);
    });

    const comparativeAnalysis = bagAnalytics.map((b) => {
      const acc = bagAccBySlug.get(b.slug);
      const qData = [0, 1, 2, 3].map((qIdx) => {
        const u = acc ? acc.quarterlyUnits[qIdx] : 0;
        const r = acc ? acc.quarterlyRevenue[qIdx] : 0;
        return {
          label: `Q${qIdx + 1}`,
          date: `${currentYear}-Q${qIdx + 1}`,
          units: u,
          revenue: r,
          asp: u > 0 ? Math.round(r / u) : b.price,
        };
      });

      return {
        id: b.id,
        name: b.name,
        slug: b.slug,
        category: b.category,
        image: b.image,
        price: b.price,
        units: b.units,
        revenue: b.revenue,
        asp: b.asp,
        stock: b.stock,
        stockHealth: b.stockHealth,
        marketShare: b.marketShare,
        periods: {
          weekly: b.timeSeries.weekly.slice(-4).map((w, idx) => ({
            label: `W${idx + 1}`,
            date: w.date,
            units: w.units,
            revenue: w.revenue,
            asp: b.asp,
          })),
          monthly: b.timeSeries.monthly.slice(-4).map((m) => ({
            label: m.label,
            date: m.date,
            units: m.units,
            revenue: m.revenue,
            asp: b.asp,
          })),
          quarterly: qData,
          yearly: b.timeSeries.yearly.map((y) => ({
            label: y.label,
            date: y.date,
            units: y.units,
            revenue: y.revenue,
            asp: b.asp,
          })),
        },
      };
    });

    return res.json({
      success: true,
      stats: {
        metrics: {
          totalRevenue,
          totalOrders,
          averageOrderValue,
          totalCustomers,
          conversionRate,
          previousPeriod: {
            revenue: previousRevenue,
            orders: previousOrders,
            averageOrderValue: previousAOV,
            customers: previousCustomers,
            conversionRate: previousConversion,
          },
          revenueGrowth,
          orderGrowth,
          aovGrowth,
          customerGrowth,
          conversionGrowth,
          pendingOrders,
          completedOrders,
          totalProducts,
          lowStockProducts,
        },
        timeSeries: {
          daily: dailySeries,
          weekly: weeklySeries,
          monthly: monthlySeries,
          yearly: yearlySeries,
        },
        bagAnalytics,
        comparativeAnalysis,
        activeFilters: {
          range: rangeQuery,
          period: periodQuery,
        },
        providers: {
          database: config.useMockDb ? 'json' : 'mongodb',
          media: config.useMockMedia ? 'local' : 'cloudinary',
          payment: config.useMockPayment ? 'mock' : 'razorpay',
        },
        testModeMetrics: {
          totalOrders: testOrdersCount,
          totalRevenue: testRevenue,
        },
        recentOrders: productionOrders.slice(0, 8),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to fetch admin stats' });
  }
}

export async function getInventoryMovementsHandler(req: Request, res: Response) {
  try {
    await connectToDatabase();
    const limitParam = Math.min(500, Math.max(1, Number(req.query.limit) || 250));
    const movements = await InventoryMovementModel.find()
      .sort({ timestamp: -1 })
      .limit(limitParam)
      .lean();
    return res.json({
      movements: movements.map((m: any) => ({
        ...m,
        id: m._id?.toString() || m.id,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch inventory movements' });
  }
}
