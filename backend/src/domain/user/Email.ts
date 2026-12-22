const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

/**
 * Un correo es `local@dominio`, sin espacios ni más arroba, y el dominio lleva un punto que no
 * sea ni su primer ni su último carácter. Se comprueba por partes (y no con una sola regex
 * `[^\s@]+\.[^\s@]+`) para que el costo sea lineal.
 */
function isValidEmail(value: string): boolean {
  if (!EMAIL_SHAPE.test(value)) {
    return false;
  }
  const domain = value.slice(value.indexOf('@') + 1);
  return domain.slice(1, -1).includes('.');
}

export class Email {
  private constructor(private readonly value: string) {}

  static fromString(value: string): Email {
    const normalized = value.trim().toLowerCase();
    if (!isValidEmail(normalized)) {
      throw new Error(`Email inválido: ${value.trim()}`);
    }
    return new Email(normalized);
  }

  toString(): string {
    return this.value;
  }
}
