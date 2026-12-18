export class DomainError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export function mapDomainError(error: unknown) {
  if (error instanceof DomainError) {
    return { error: error.message, code: error.code };
  }

  return null;
}
