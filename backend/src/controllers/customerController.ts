import { Request, Response } from 'express';
import { getDatabaseProvider } from '../db/index.js';
import { config } from '../config/index.js';
import { connectToDatabase } from '../db/mongodb.js';
import { CustomerModel } from '../db/models/Customer.js';
import { OrderModel } from '../db/models/Order.js';
import { verifyCustomerSessionToken, CUSTOMER_COOKIE_NAME } from '../auth/index.js';

export async function getCustomers(req: Request, res: Response) {
  try {
    const db = await getDatabaseProvider();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));
    const skip = (page - 1) * limit;

    let customers: any[] = [];
    let allOrders: any[] = [];
    let totalCustomers = 0;

    if (!config.useMockDb) {
      await connectToDatabase();
      const [count, custDocs] = await Promise.all([
        CustomerModel.countDocuments(),
        CustomerModel.find()
          .select('-passwordHash -wishlist')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
      ]);

      totalCustomers = count;
      customers = custDocs.map((d: any) => ({
        ...d,
        id: d._id ? d._id.toString() : d.id,
      }));

      if (customers.length > 0) {
        const custIds: string[] = [];
        const custEmails: string[] = [];
        const orderRefs: string[] = [];
        for (const c of customers) {
          if (c.id) custIds.push(String(c.id));
          if (c.email) custEmails.push(String(c.email).toLowerCase().trim());
          if (Array.isArray(c.orders)) {
            for (const ref of c.orders) {
              if (ref) orderRefs.push(String(ref));
            }
          }
        }

        const orConditions: any[] = [];
        if (custIds.length > 0) orConditions.push({ customerId: { $in: custIds } });
        if (custEmails.length > 0) orConditions.push({ customerEmail: { $in: custEmails } });
        if (orderRefs.length > 0) orConditions.push({ orderNumber: { $in: orderRefs } });

        if (orConditions.length > 0) {
          const orderDocs = await OrderModel.find({ $or: orConditions })
            .select(
              'orderNumber customerId customerEmail shippingAddress.email shippingAddress.phone status paymentStatus paymentMode paymentMethod amountPaid amountRefunded total isDemo createdAt'
            )
            .lean();
          allOrders = orderDocs.map((d: any) => ({
            ...d,
            id: d._id ? d._id.toString() : d.id,
          }));
        }
      }
    } else {
      const [mockCustomers, mockOrders] = await Promise.all([
        db.getCustomers(),
        db.getOrders(),
      ]);
      totalCustomers = mockCustomers.length;
      customers = mockCustomers.slice(skip, skip + limit);
      allOrders = mockOrders;
    }

    // Build O(O) lookup maps so customer enrichment runs in O(C + O) instead of O(C * O)
    const ordersByCustId = new Map<string, any[]>();
    const ordersByEmail = new Map<string, any[]>();
    const ordersByKey = new Map<string, any>();

    const pushMap = (map: Map<string, any[]>, key: string, order: any) => {
      if (!key) return;
      const arr = map.get(key);
      if (arr) arr.push(order);
      else map.set(key, [order]);
    };

    for (const o of allOrders as any[]) {
      const orderCustId = o.customerId ? String(o.customerId) : '';
      const shippingEmail = o.shippingAddress?.email ? String(o.shippingAddress.email).toLowerCase().trim() : '';
      const orderEmail = o.customerEmail ? String(o.customerEmail).toLowerCase().trim() : '';
      const orderNumber = o.orderNumber ? String(o.orderNumber) : '';
      const orderId = o.id || (o._id ? o._id.toString() : '');

      if (orderCustId) pushMap(ordersByCustId, orderCustId, o);
      if (shippingEmail) pushMap(ordersByEmail, shippingEmail, o);
      if (orderEmail && orderEmail !== shippingEmail) pushMap(ordersByEmail, orderEmail, o);
      if (orderNumber) ordersByKey.set(orderNumber, o);
      if (orderId) ordersByKey.set(orderId, o);
    }

    const enrichedCustomers = customers.map((customer: any) => {
      const custId = customer.id || (customer._id ? customer._id.toString() : '');
      const custEmail = (customer.email || '').toLowerCase().trim();

      const seenOrderKeys = new Set<string>();
      const customerOrders: any[] = [];
      const addUniqueOrder = (o: any) => {
        const key = o.id || (o._id ? o._id.toString() : '') || o.orderNumber;
        if (!key || seenOrderKeys.has(key)) return;
        seenOrderKeys.add(key);
        customerOrders.push(o);
      };

      if (Array.isArray(customer.orders)) {
        for (const ref of customer.orders) {
          const matched = ordersByKey.get(String(ref));
          if (matched) addUniqueOrder(matched);
        }
      }
      if (custId) {
        for (const o of ordersByCustId.get(custId) || []) addUniqueOrder(o);
      }
      if (custEmail) {
        for (const o of ordersByEmail.get(custEmail) || []) addUniqueOrder(o);
      }

      // Resolved contact phone from customer profile or order shipping address
      const resolvedPhone =
        customer.phone ||
        customer.addresses?.find((a: any) => a.phone)?.phone ||
        customerOrders.find((o: any) => o.shippingAddress?.phone)?.shippingAddress.phone ||
        '';

      // Distinguish Live Mode vs Test Mode orders
      const isTestOrder = (o: any) => Boolean(
        o.isDemo ||
        o.paymentMode === 'test' ||
        (o.paymentMethod && o.paymentMethod.includes('Test')) ||
        (o.orderNumber && String(o.orderNumber).startsWith('DEMO-')) ||
        (o.orderNumber && String(o.orderNumber).startsWith('TEST-'))
      );

      // Helper to compute net captured payment (paid amount minus refunds/reversals)
      const computeNetPaid = (o: any): number => {
        if (o.status === 'Cancelled' && (!o.amountPaid || o.paymentStatus === 'Failed')) return 0;
        if (o.status === 'Failed' || o.paymentStatus === 'Failed') return 0;

        const paid = Number(
          o.amountPaid > 0
            ? o.amountPaid
            : (o.paymentStatus === 'Paid' || ['Confirmed', 'Processing', 'Shipped', 'Delivered'].includes(o.status)
                ? (o.total || o.totalAmount || 0)
                : 0)
        );
        const refunded = Number(
          o.amountRefunded || (o.paymentStatus === 'Refunded' ? paid : 0)
        );
        return Math.max(0, paid - refunded);
      };

      // Live production orders (captured, non-cancelled, genuine)
      const liveOrders = customerOrders.filter(
        (o: any) =>
          !isTestOrder(o) &&
          o.status !== 'Failed' &&
          (o.paymentStatus === 'Paid' || ['Confirmed', 'Processing', 'Shipped', 'Delivered'].includes(o.status))
      );
      const liveSpent = liveOrders.reduce((sum: number, o: any) => sum + computeNetPaid(o), 0);

      // Razorpay Test Mode orders (captured test mode transactions)
      const testOrders = customerOrders.filter(
        (o: any) =>
          isTestOrder(o) &&
          o.status !== 'Failed' &&
          (o.paymentStatus === 'Paid' || ['Confirmed', 'Processing', 'Shipped', 'Delivered'].includes(o.status))
      );
      const testSpent = testOrders.reduce((sum: number, o: any) => sum + computeNetPaid(o), 0);

      const orderIds = customerOrders.map((o: any) => o.orderNumber || o.id || (o._id ? o._id.toString() : ''));

      return {
        ...customer,
        phone: resolvedPhone,
        orders: orderIds,
        orderCount: customerOrders.length,
        liveOrderCount: liveOrders.length,
        testOrderCount: testOrders.length,
        totalSpent: Math.round(liveSpent), // Live production spend strictly (never counts test payments as real revenue)
        liveSpent: Math.round(liveSpent),
        testSpent: Math.round(testSpent), // Test mode spending volume clearly separated
      };
    });

    const summary = {
      totalCustomers,
      totalOrders: enrichedCustomers.reduce((sum: number, c: any) => sum + (c.orderCount || 0), 0),
      liveRevenue: Math.round(enrichedCustomers.reduce((sum: number, c: any) => sum + (c.liveSpent || 0), 0)),
      testVolume: Math.round(enrichedCustomers.reduce((sum: number, c: any) => sum + (c.testSpent || 0), 0)),
    };

    return res.json({
      customers: enrichedCustomers,
      summary,
      pagination: {
        page,
        limit,
        total: totalCustomers,
        totalPages: Math.max(1, Math.ceil(totalCustomers / limit)),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch customers' });
  }
}

export async function updateCustomerProfile(req: Request, res: Response) {
  try {
    let token = req.cookies?.[CUSTOMER_COOKIE_NAME];
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const session = verifyCustomerSessionToken(token);
    if (!session) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    const { name, phone, addresses, designation, avatar } = req.body;
    const db = await getDatabaseProvider();
    const updated = await db.createOrUpdateCustomer({
      email: session.email,
      ...(name ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(addresses !== undefined ? { addresses } : {}),
      ...(designation !== undefined ? { designation } : {}),
      ...(avatar !== undefined ? { avatar } : {}),
    });

    return res.json({ success: true, user: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to update profile' });
  }
}
