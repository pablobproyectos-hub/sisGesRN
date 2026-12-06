/**
 * Error de aplicación con código HTTP y un código legible por máquina
 * (el frontend y los tests distinguen errores por `codigo`, no por texto).
 */
class AppError extends Error {
  constructor(mensaje, statusCode, codigo = 'ERROR') {
    super(mensaje);
    this.statusCode = statusCode;
    this.codigo = codigo;
  }

  static badRequest(mensaje, codigo = 'DATOS_INVALIDOS') {
    return new AppError(mensaje, 400, codigo);
  }

  static unauthorized(mensaje, codigo = 'NO_AUTENTICADO') {
    return new AppError(mensaje, 401, codigo);
  }

  static forbidden(mensaje, codigo = 'SIN_PERMISO') {
    return new AppError(mensaje, 403, codigo);
  }

  static notFound(mensaje, codigo = 'NO_ENCONTRADO') {
    return new AppError(mensaje, 404, codigo);
  }

  static conflict(mensaje, codigo = 'CONFLICTO') {
    return new AppError(mensaje, 409, codigo);
  }
}

module.exports = AppError;
