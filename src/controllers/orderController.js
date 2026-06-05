// Controller layer
// Controllers accept HTTP-like requests and delegate work to use cases.

const { createOrder } = require('../usecases/createOrder');

/**
 * HTTP-like controller for order creation.
 * In a real application this would be invoked by a web framework.
 * It should not contain business logic or access the database directly.
 */
async function createOrderController(req) {
  const { customerId, items } = req.body;
  // Delegate to the use case. Any validation or domain rules should live in the use case.
  const orderId = await createOrder({ customerId, items });
  return { status: 201, body: { orderId } };
}

module.exports = { createOrderController };