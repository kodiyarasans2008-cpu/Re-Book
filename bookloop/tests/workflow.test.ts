import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.ts';

// 1x1 valid PNG pixel for testing secure upload validation
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function runTests() {
  const { app, db } = createApp({ dbPath: ':memory:', seedDemo: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function req(
    method: string,
    path: string,
    body?: unknown,
    token?: string
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  try {
    console.log('1. Testing initial Admin setup and lock...');
    const st1 = await req('GET', '/api/auth/status');
    assert.equal(st1.status, 200);
    assert.equal(st1.data.needsAdminSetup, true);

    const adminSetup = await req('POST', '/api/auth/admin-setup', {
      username: 'main_admin',
      email: 'admin@test.local',
      fullName: 'Main Admin',
      phone: '9998887776',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(adminSetup.status, 201);
    const adminToken = adminSetup.data.token;
    assert.ok(adminToken);

    const secondSetup = await req('POST', '/api/auth/admin-setup', {
      username: 'rogue_admin',
      email: 'rogue@test.local',
      fullName: 'Rogue',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(secondSetup.status, 409);

    console.log('2. Testing Buyer, Seller, and Delivery registration + validation...');
    const weakPw = await req('POST', '/api/auth/register', {
      role: 'buyer',
      username: 'b1',
      email: 'b1@test.local',
      fullName: 'Buyer One',
      phone: '9876543210',
      password: 'short',
      confirmPassword: 'short',
    });
    assert.equal(weakPw.status, 400);

    const buyerReg = await req('POST', '/api/auth/register', {
      role: 'buyer',
      username: 'buyer_one',
      email: 'buyer1@test.local',
      fullName: 'Buyer One',
      phone: '9876543210',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(buyerReg.status, 201);
    const buyerToken = buyerReg.data.token;

    const dupBuyer = await req('POST', '/api/auth/register', {
      role: 'buyer',
      username: 'buyer_one',
      email: 'other@test.local',
      fullName: 'Dup',
      phone: '9876543210',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(dupBuyer.status, 409);

    const sellerReg = await req('POST', '/api/auth/register', {
      role: 'seller',
      username: 'seller_one',
      email: 'seller1@test.local',
      fullName: 'Seller One',
      phone: '9876500001',
      address: '12 College Road',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600006',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(sellerReg.status, 201);
    const sellerToken = sellerReg.data.token;

    // Delivery person signs up -> must wait for Admin approval
    const dpReg = await req('POST', '/api/auth/register', {
      role: 'delivery',
      username: 'courier_one',
      email: 'courier1@test.local',
      fullName: 'Courier One',
      phone: '9876500002',
      vehicleType: 'Two-Wheeler',
      licenseNumber: 'TN-01-DL-1234',
      serviceArea: 'Central Chennai',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(dpReg.status, 201);
    assert.equal(dpReg.data.pendingApproval, true);

    const dpBlockedLogin = await req('POST', '/api/auth/login', {
      identifier: 'courier_one',
      password: 'Password123',
    });
    assert.equal(dpBlockedLogin.status, 403);
    assert.equal(dpBlockedLogin.data.code, 'PENDING_ADMIN_APPROVAL');

    console.log('3. Testing Admin approval of Delivery Partner and RBAC...');
    const usersRes = await req('GET', '/api/admin/users', undefined, adminToken);
    const dpUser = usersRes.data.users.find((u: any) => u.username === 'courier_one');
    assert.ok(dpUser);

    const approveDp = await req(
      'POST',
      `/api/admin/users/${dpUser.id}/delivery-approval`,
      { decision: 'approve' },
      adminToken
    );
    assert.equal(approveDp.status, 200);

    const dpLogin = await req('POST', '/api/auth/login', {
      identifier: 'courier_one',
      password: 'Password123',
    });
    assert.equal(dpLogin.status, 200);
    const dpToken = dpLogin.data.token;

    // Role isolation test
    const forbiddenAdmin = await req('GET', '/api/admin/analytics', undefined, buyerToken);
    assert.equal(forbiddenAdmin.status, 403);
    const forbiddenSeller = await req('GET', '/api/seller/books', undefined, buyerToken);
    assert.equal(forbiddenSeller.status, 403);

    console.log('4. Testing Seller book upload, rejection, resubmission, and Admin approval...');
    const catRes = await req('GET', '/api/categories');
    const firstCatId = catRes.data.categories[0].id;

    const bookCreate = await req(
      'POST',
      '/api/seller/books',
      {
        title: 'Clean Code Handbook',
        author: 'Robert Martin',
        subject: 'Software Engineering',
        edition: '2nd',
        categoryId: firstCatId,
        originalPrice: 600,
        sellingPrice: 250,
        condition: 'Good',
        description: 'Great condition paperback',
        images: [SAMPLE_PNG_DATA_URL],
      },
      sellerToken
    );
    assert.equal(bookCreate.status, 201);
    const bookId = bookCreate.data.id;

    // Pending book must NOT appear in public marketplace
    const publicBefore = await req('GET', '/api/books');
    assert.equal(publicBefore.data.books.length, 0);

    // Admin rejects, seller edits, admin approves
    const rejectBook = await req(
      'POST',
      `/api/admin/books/${bookId}/review`,
      { decision: 'reject', reason: 'Add edition year' },
      adminToken
    );
    assert.equal(rejectBook.status, 200);

    const editBook = await req(
      'PUT',
      `/api/seller/books/${bookId}`,
      {
        title: 'Clean Code Handbook',
        author: 'Robert Martin',
        subject: 'Software Engineering',
        edition: '2nd (2022)',
        categoryId: firstCatId,
        originalPrice: 600,
        sellingPrice: 250,
        condition: 'Good',
        description: 'Great condition paperback',
      },
      sellerToken
    );
    assert.equal(editBook.status, 200);

    const approveBook = await req(
      'POST',
      `/api/admin/books/${bookId}/review`,
      { decision: 'approve' },
      adminToken
    );
    assert.equal(approveBook.status, 200);

    const publicAfter = await req('GET', '/api/books');
    assert.equal(publicAfter.data.books.length, 1);

    console.log('5. Testing Wishlist, Cart, Order Placement & Duplicate-Order Prevention...');
    await req('POST', `/api/buyer/wishlist/${bookId}`, {}, buyerToken);
    const addCart = await req('POST', '/api/buyer/cart', { bookId }, buyerToken);
    assert.equal(addCart.status, 201);

    const placeOrder = await req(
      'POST',
      '/api/buyer/orders',
      {
        recipientName: 'Buyer One',
        mobile: '9876543210',
        deliveryAddress: '45 Anna Salai',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600002',
        paymentMethod: 'upi_on_delivery',
      },
      buyerToken
    );
    assert.equal(placeOrder.status, 201);
    assert.equal(placeOrder.data.totalAmount, 280); // 250 + 30 delivery
    const orderId = placeOrder.data.orderId;

    // Second buyer cannot add reserved book to cart
    const buyer2Reg = await req('POST', '/api/auth/register', {
      role: 'buyer',
      username: 'buyer_two',
      email: 'buyer2@test.local',
      fullName: 'Buyer Two',
      phone: '9876543219',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    const dupOrderTry = await req(
      'POST',
      '/api/buyer/cart',
      { bookId },
      buyer2Reg.data.token
    );
    assert.equal(dupOrderTry.status, 409);

    console.log('6. Testing Admin assignment -> Delivery tracking -> UPI QR -> Payment -> Settlement -> Review...');
    const assignRes = await req(
      'POST',
      `/api/admin/orders/${orderId}/assign-delivery`,
      { deliveryPersonId: dpUser.id },
      adminToken
    );
    assert.equal(assignRes.status, 200);

    await req('POST', `/api/delivery/orders/${orderId}/status`, { status: 'Accepted' }, dpToken);
    await req('POST', `/api/delivery/orders/${orderId}/status`, { status: 'Pickup Completed' }, dpToken);
    await req('POST', `/api/delivery/orders/${orderId}/status`, { status: 'Out for Delivery' }, dpToken);

    const qrRes = await req('GET', `/api/delivery/orders/${orderId}/upi-qr`, undefined, dpToken);
    assert.equal(qrRes.status, 200);
    assert.ok(String(qrRes.data.qrDataUrl).startsWith('data:image/png;base64,'));

    // Unverified UPI payment must be rejected
    const unverifiedPay = await req(
      'POST',
      `/api/delivery/orders/${orderId}/collect-and-deliver`,
      {
        paymentMethod: 'upi_on_delivery',
        transactionRef: 'UTR123456',
        upiVerified: false,
      },
      dpToken
    );
    assert.equal(unverifiedPay.status, 400);

    const verifiedPay = await req(
      'POST',
      `/api/delivery/orders/${orderId}/collect-and-deliver`,
      {
        paymentMethod: 'upi_on_delivery',
        transactionRef: 'UTR4455667788',
        upiVerified: true,
        notes: 'Verified in BookLoop UPI console',
      },
      dpToken
    );
    assert.equal(verifiedPay.status, 200);

    // Check seller settlement created (Pending Settlement)
    const earnRes = await req('GET', '/api/seller/earnings', undefined, sellerToken);
    assert.equal(earnRes.data.settlements.length, 1);
    assert.equal(earnRes.data.settlements[0].settlement_status, 'Pending Settlement');
    assert.equal(earnRes.data.settlements[0].net_payable, 237.5); // 250 - 5% (12.5)

    // Admin settles payout
    const settleRes = await req(
      'POST',
      `/api/admin/settlements/${earnRes.data.settlements[0].id}/settle`,
      { settlementRef: 'IMPS-887766' },
      adminToken
    );
    assert.equal(settleRes.status, 200);

    // Buyer submits review & duplicate review is blocked
    const buyerOrders = await req('GET', '/api/buyer/orders', undefined, buyerToken);
    const orderItemId = buyerOrders.data.orders[0].items[0].id;
    const rev1 = await req(
      'POST',
      '/api/buyer/reviews',
      { orderItemId, bookRating: 5, sellerRating: 5, comment: 'Crisp copy!' },
      buyerToken
    );
    assert.equal(rev1.status, 201);

    const rev2 = await req(
      'POST',
      '/api/buyer/reviews',
      { orderItemId, bookRating: 4, sellerRating: 4, comment: 'Duplicate' },
      buyerToken
    );
    assert.equal(rev2.status, 409);

    console.log('ALL BOOKLOOP END-TO-END WORKFLOW TESTS PASSED!');
  } finally {
    server.close();
    db.close();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
