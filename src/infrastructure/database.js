// Infrastructure layer
// Provides database persistence. In a real application this would call an actual DB.  
// This layer may depend on the domain types but should not be depended on by the domain.

let inMemoryDb = [];

/**
 * Persists an Order aggregate and returns its generated ID.
 * @param {Order} order
 * @returns {Promise<number>} generated ID
 */
async function saveOrder(order) {
  const id = inMemoryDb.length + 1;
  inMemoryDb.push({ ...order, id });
  // Simulate async DB call
  await new Promise((resolve) => setTimeout(resolve, 10));
  return id;
}

module.exports = { saveOrder };