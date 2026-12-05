use std::{
    collections::HashMap,
    sync::{Arc, Mutex, MutexGuard},
};

use serde::Serialize;
use time::{OffsetDateTime, macros::format_description};
use uuid::Uuid;

use crate::{
    domain::{Create, DescriptionPatch, Item, Patch, check_invariant},
    error::ApiError,
};

type Items = HashMap<Uuid, Arc<Item>>;

#[derive(Clone)]
pub struct ItemStore(Arc<Mutex<Items>>);

#[derive(Serialize)]
pub struct Page {
    items: Vec<Arc<Item>>,
    total: usize,
    limit: usize,
    offset: usize,
}

fn timestamp() -> Result<String, ApiError> {
    OffsetDateTime::now_utc()
        .format(format_description!(
            "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
        ))
        .map_err(|_| ApiError::InternalError)
}

impl ItemStore {
    pub fn seeded() -> Result<Self, serde_json::Error> {
        let seed: Vec<Item> = serde_json::from_str(include_str!(
            "../../../packages/contracts/exp-001/seed.json"
        ))?;
        let items = seed
            .into_iter()
            .map(|item| (item.id, Arc::new(item)))
            .collect();
        Ok(Self(Arc::new(Mutex::new(items))))
    }

    fn lock(&self) -> Result<MutexGuard<'_, Items>, ApiError> {
        self.0.lock().map_err(|_| ApiError::InternalError)
    }

    pub fn list(&self, limit: usize, offset: usize) -> Result<Page, ApiError> {
        let state = self.lock()?;
        let mut keys: Vec<_> = state.keys().collect();
        keys.sort_unstable();
        let items = keys
            .into_iter()
            .skip(offset)
            .take(limit)
            .map(|id| Arc::clone(&state[id]))
            .collect();
        Ok(Page {
            items,
            total: state.len(),
            limit,
            offset,
        })
    }

    pub fn get(&self, id: Uuid) -> Result<Arc<Item>, ApiError> {
        self.lock()?.get(&id).cloned().ok_or(ApiError::NotFound)
    }

    pub fn create(&self, input: Create) -> Result<Arc<Item>, ApiError> {
        let mut state = self.lock()?;
        let mut id = Uuid::new_v4();
        while state.contains_key(&id) {
            id = Uuid::new_v4();
        }
        let now = timestamp()?;
        let item = Arc::new(Item {
            id,
            name: input.name,
            description: input.description,
            quantity: input.quantity,
            status: input.status,
            created_at: now.clone(),
            updated_at: now,
        });
        state.insert(id, Arc::clone(&item));
        Ok(item)
    }

    pub fn patch(&self, id: Uuid, patch: Patch) -> Result<Arc<Item>, ApiError> {
        let mut state = self.lock()?;
        let current = state.get_mut(&id).ok_or(ApiError::NotFound)?;
        let status = patch.status.unwrap_or(current.status);
        let quantity = patch.quantity.unwrap_or(current.quantity);
        check_invariant(status, quantity)?;
        let now = timestamp()?;
        let item = Arc::new(Item {
            id,
            name: patch.name.unwrap_or_else(|| current.name.clone()),
            description: match patch.description {
                DescriptionPatch::Missing => current.description.clone(),
                DescriptionPatch::Value(value) => value,
            },
            quantity,
            status,
            created_at: current.created_at.clone(),
            updated_at: if now < current.updated_at {
                current.updated_at.clone()
            } else {
                now
            },
        });
        *current = Arc::clone(&item);
        Ok(item)
    }

    pub fn delete(&self, id: Uuid) -> Result<(), ApiError> {
        self.lock()?
            .remove(&id)
            .map(|_| ())
            .ok_or(ApiError::NotFound)
    }
}
