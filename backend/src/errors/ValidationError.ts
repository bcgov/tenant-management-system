import type { ValidationErrorItem } from 'joi'

export interface ValidationErrorDetails {
  params?: ValidationErrorItem[]
  query?: ValidationErrorItem[]
  body?: ValidationErrorItem[]
}

export class ValidationError extends Error {
  public statusCode: number

  constructor(public details: ValidationErrorDetails) {
    super('Validation Failed')
    this.name = 'ValidationError'
    this.statusCode = 400
    Object.setPrototypeOf(this, ValidationError.prototype)
  }
}
