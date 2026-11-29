#[derive(Debug)]
pub enum ApiError {
    InvalidId,
    InvalidQuery,
    InvalidRequest,
    InvalidJson,
    NotFound,
    BodyTooLarge,
    UnsupportedMediaType,
    InternalError,
}
