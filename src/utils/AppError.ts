export interface FieldError {
  field: string;
  message: string;
}

/** An error whose message is safe to show to the website visitor. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code: string = 'APP_ERROR',
    public readonly fieldErrors?: FieldError[],
  ) {
    super(message);
    this.name = 'AppError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
