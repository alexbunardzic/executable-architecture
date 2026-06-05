// Use case layer
// Use cases orchestrate domain logic and infrastructure. They emit domain events and control state changes.

const { Order } = require('../domain/order');
const { saveOrder } = require('../infrastructure/database');
const { publishEvent } = require('../infrastructure/eventBus');

/**
 * Creates an order. This function encapsulates all steps of the use case:
 *  - creating the domain entity
 *  - persisting it via the repository
 *  - publishing a domain event
 *
 * The use case must be asynchronous to avoid blocking and must publish a domain event.
 */
async function createOrder({ customerId, items }) {
  // Create the domain aggregate
  const order = Order.create({ customerId, items });
  // Persist the new aggregate via infrastructure
  const id = await saveOrder(order);
  // Publish a domain event asynchronously
  await publishEvent('OrderCreated', { orderId: id, customerId, items });
  return id;
}

module.exports = { createOrder };