// Domain layer
// The domain layer contains pure domain logic and entities. It must not depend on infrastructure.

class Order {
  constructor({ id, customerId, items }) {
    this.id = id;
    this.customerId = customerId;
    this.items = items;
  }

  /**
   * Factory method to create a new Order aggregate. This keeps domain invariants in one place.
   */
  static create({ customerId, items }) {
    if (!customerId) throw new Error('customerId required');
    if (!Array.isArray(items) || items.length === 0) throw new Error('items required');
    return new Order({ id: undefined, customerId, items });
  }
}

module.exports = { Order };