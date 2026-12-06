/** Envuelve un handler async para que cualquier error llegue a next(). */
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
