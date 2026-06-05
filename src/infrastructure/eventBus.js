// Infrastructure layer
// Provides a simple in-memory event bus. Domain events are published here.

const listeners = {};

/**
 * Publishes a domain event asynchronously. Event handlers run off the main call stack.
 * @param {string} eventName
 * @param {object} payload
 */
async function publishEvent(eventName, payload) {
  // simulate asynchronous event handling by using setTimeout
  const handlers = listeners[eventName] || [];
  setTimeout(() => {
    handlers.forEach((handler) => handler(payload));
  }, 0);
  // log event for demonstration
  console.log(`Event published: ${eventName}`, payload);
}

/**
 * Registers a handler for a domain event.
 * @param {string} eventName
 * @param {function} handler
 */
function on(eventName, handler) {
  if (!listeners[eventName]) listeners[eventName] = [];
  listeners[eventName].push(handler);
}

module.exports = { publishEvent, on };