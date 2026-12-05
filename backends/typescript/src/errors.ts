export const errors = {
  INVALID_ID: [400, "Invalid item identifier"],
  INVALID_QUERY: [400, "Invalid pagination query"],
  INVALID_REQUEST: [400, "Request validation failed"],
  INVALID_JSON: [400, "Malformed JSON body"],
  NOT_FOUND: [404, "Resource not found"],
  BODY_TOO_LARGE: [413, "Request body exceeds 4096 bytes"],
  UNSUPPORTED_MEDIA_TYPE: [415, "Content-Type must be application/json"],
  INTERNAL_ERROR: [500, "Internal server error"],
} as const;

export class ApiError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
  }
}
