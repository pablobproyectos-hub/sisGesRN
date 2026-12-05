const { armarCodigo, normalizarCodigo, limpiarCodigoValor } = require('../src/utils/codigos');

describe('códigos de variante', () => {
  test('arma número con ceros + talle + color', () => {
    expect(armarCodigo(147, 4, 'M', 'N')).toBe('0147-MN');
    expect(armarCodigo(152, 4, '42', 'N')).toBe('0152-42N');
    expect(armarCodigo(9, 4, null, null)).toBe('0009');
  });

  test('la búsqueda tolera sin ceros, sin guion, espacios y minúsculas', () => {
    const esperado = '147MN';
    for (const escrito of ['0147-MN', '147mn', '147 MN', '0147 - mn', '00147MN']) {
      expect(normalizarCodigo(escrito)).toBe(esperado);
    }
    expect(normalizarCodigo('0009')).toBe('9');
  });

  test('códigos de valores: mayúsculas, sin símbolos, hasta 4', () => {
    expect(limpiarCodigoValor(' xl ')).toBe('XL');
    expect(limpiarCodigoValor('n-1/22')).toBe('N122');
  });
});
