use std::sync::Arc;

use axum::{
    Json, Router,
    body::Bytes,
    extract::{
        DefaultBodyLimit, FromRequest, Path, RawQuery, Request, State, rejection::PathRejection,
    },
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    domain::{Create, Item, Patch, parse_id},
    error::ApiError,
    store::{ItemStore, Page},
};

#[derive(Serialize)]
struct ErrorBody {
    error: ErrorDetail,
}

#[derive(Serialize)]
struct ErrorDetail {
    code: &'static str,
    message: &'static str,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::InvalidId => (
                StatusCode::BAD_REQUEST,
                "INVALID_ID",
                "Invalid item identifier",
            ),
            Self::InvalidQuery => (
                StatusCode::BAD_REQUEST,
                "INVALID_QUERY",
                "Invalid pagination query",
            ),
            Self::InvalidRequest => (
                StatusCode::BAD_REQUEST,
                "INVALID_REQUEST",
                "Request validation failed",
            ),
            Self::InvalidJson => (
                StatusCode::BAD_REQUEST,
                "INVALID_JSON",
                "Malformed JSON body",
            ),
            Self::NotFound => (StatusCode::NOT_FOUND, "NOT_FOUND", "Resource not found"),
            Self::BodyTooLarge => (
                StatusCode::PAYLOAD_TOO_LARGE,
                "BODY_TOO_LARGE",
                "Request body exceeds 4096 bytes",
            ),
            Self::UnsupportedMediaType => (
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "UNSUPPORTED_MEDIA_TYPE",
                "Content-Type must be application/json",
            ),
            Self::InternalError => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "INTERNAL_ERROR",
                "Internal server error",
            ),
        };
        (
            status,
            Json(ErrorBody {
                error: ErrorDetail { code, message },
            }),
        )
            .into_response()
    }
}

fn contains_depth(value: &Value, depth: usize) -> bool {
    match value {
        Value::Array(values) => {
            depth < 64 && values.iter().all(|value| contains_depth(value, depth + 1))
        }
        Value::Object(values) => {
            depth < 64
                && values
                    .values()
                    .all(|value| contains_depth(value, depth + 1))
        }
        _ => true,
    }
}

async fn read_json(request: Request) -> Result<Value, ApiError> {
    let media_type = request
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next());
    if !media_type.is_some_and(|name| name.trim().eq_ignore_ascii_case("application/json")) {
        return Err(ApiError::UnsupportedMediaType);
    }
    let bytes = Bytes::from_request(request, &()).await.map_err(|reason| {
        if reason.status() == StatusCode::PAYLOAD_TOO_LARGE {
            ApiError::BodyTooLarge
        } else {
            ApiError::InvalidJson
        }
    })?;
    let value = serde_json::from_slice(&bytes).map_err(|_| ApiError::InvalidJson)?;
    if !contains_depth(&value, 0) {
        return Err(ApiError::InvalidJson);
    }
    Ok(value)
}

fn input<T: DeserializeOwned>(wire: Value) -> Result<T, ApiError> {
    if !wire.is_object() {
        return Err(ApiError::InvalidRequest);
    }
    serde_json::from_value(wire).map_err(|_| ApiError::InvalidRequest)
}

fn id(path: Result<Path<String>, PathRejection>) -> Result<Uuid, ApiError> {
    let Path(raw) = path.map_err(|_| ApiError::InvalidId)?;
    parse_id(&raw)
}

fn pagination(raw: Option<String>) -> Result<(usize, usize), ApiError> {
    let (mut limit, mut offset) = (None, None);
    for (key, value) in form_urlencoded::parse(raw.as_deref().unwrap_or("").as_bytes()) {
        let slot = match key.as_ref() {
            "limit" => &mut limit,
            "offset" => &mut offset,
            _ => return Err(ApiError::InvalidQuery),
        };
        if slot.is_some()
            || value.is_empty()
            || (value.len() > 1 && value.starts_with('0'))
            || !value.bytes().all(|byte| byte.is_ascii_digit())
        {
            return Err(ApiError::InvalidQuery);
        }
        *slot = Some(value.parse::<usize>().map_err(|_| ApiError::InvalidQuery)?);
    }
    let limit = limit.unwrap_or(20);
    let offset = offset.unwrap_or(0);
    if !(1..=100).contains(&limit) || offset > 1_000_000 {
        return Err(ApiError::InvalidQuery);
    }
    Ok((limit, offset))
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
}

async fn health() -> Json<Health> {
    Json(Health { status: "ok" })
}

async fn list(
    State(store): State<ItemStore>,
    RawQuery(query): RawQuery,
) -> Result<Json<Page>, ApiError> {
    let (limit, offset) = pagination(query)?;
    store.list(limit, offset).map(Json)
}

async fn get_item(
    State(store): State<ItemStore>,
    path: Result<Path<String>, PathRejection>,
) -> Result<Json<Arc<Item>>, ApiError> {
    store.get(id(path)?).map(Json)
}

async fn create(State(store): State<ItemStore>, request: Request) -> Result<Response, ApiError> {
    let input: Create = input(read_json(request).await?)?;
    input.validate()?;
    let item = store.create(input)?;
    let location = HeaderValue::from_str(&format!("/items/{}", item.id))
        .map_err(|_| ApiError::InternalError)?;
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(item),
    )
        .into_response())
}

async fn patch(
    State(store): State<ItemStore>,
    path: Result<Path<String>, PathRejection>,
    request: Request,
) -> Result<Json<Arc<Item>>, ApiError> {
    let wire = read_json(request).await?;
    let id = id(path)?;
    let input: Patch = input(wire)?;
    input.validate()?;
    store.patch(id, input).map(Json)
}

async fn delete(
    State(store): State<ItemStore>,
    path: Result<Path<String>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    store.delete(id(path)?)?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn app(store: ItemStore) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/items", get(list).post(create))
        .route("/items/{id}", get(get_item).patch(patch).delete(delete))
        .fallback(|| async { ApiError::NotFound })
        .layer(DefaultBodyLimit::max(4096))
        .with_state(store)
}
